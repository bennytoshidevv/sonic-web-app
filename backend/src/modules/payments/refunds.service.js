import { query, withTransaction } from '../../db.js'
import { HttpError, badRequest, conflict, notFound } from '../../middleware/errors.js'
import { audit } from '../../utils/audit.js'
import { formatMoney, notify, notifyStaff } from '../../utils/notify.js'
import { createRefund, isPaymongoReady, paidPaymentOf, retrieveRefund, retrieveSession } from './paymongo.js'

// Refunds page (decision Dec 14, 2026). A refund row is made when a paid online order is cancelled or rejected, when it
// is paid after it was cancelled, or when an item the store didn't have makes the total lower (items.service.js).
// Staff pay it back in one of two ways:
//   1. "Refund via PayMongo": PayMongo's refund API sends it back to the same GCash / QR Ph account. PayMongo may finish
//      it later: its webhook (payment.refund.updated) or "Check status" brings the result. QR Ph refunds come with a
//      transfer_link the customer opens to claim the money (PayMongo: valid 3 days); the customer sees it on the order.
//   2. "Mark refunded by hand": staff sent it themselves (e.g. a GCash transfer) and type the reference number.
// The customer sees the refund and its status on their order page and is notified when it is done.

const METHOD_NAMES = { gcash: 'GCash', maya: 'Maya', qr_ph: 'QR Ph', card: 'card' }

// One refund with what the page shows: order, customer, payment method
const REFUND_SQL = `
  SELECT r.*, p.payment_method, p.order_id, p.provider_reference_id IS NOT NULL AS paid_online,
         o.order_number, o.order_status, o.customer_id, u.full_name AS customer_name, u.contact_number AS customer_contact,
         pu.full_name AS processed_by_name
    FROM refunds r
    JOIN payments p ON p.payment_id = r.payment_id
    JOIN customer_orders o ON o.order_id = p.order_id
    JOIN users u ON u.user_id = o.customer_id
    LEFT JOIN users pu ON pu.user_id = r.processed_by`

// Every refund still to pay back (oldest first), then those done in the last 14 days (newest first)
export async function listRefunds() {
  const { rows } = await query(
    `${REFUND_SQL}
      WHERE r.refund_status = 'pending' OR r.processed_at > now() - interval '14 days'
      ORDER BY r.refund_status = 'pending' DESC,
               CASE WHEN r.refund_status = 'pending' THEN r.created_at END ASC,
               r.processed_at DESC`,
  )
  return rows
}

async function lockRefund(db, refundId) {
  const { rows } = await db.query('SELECT * FROM refunds WHERE refund_id = $1 FOR UPDATE', [refundId])
  if (!rows[0]) throw notFound('not_found', 'Refund not found')
  return rows[0]
}

const readRefund = async (db, refundId) => (await db.query(`${REFUND_SQL} WHERE r.refund_id = $1`, [refundId])).rows[0]

// Done: completed, the customer is told, and it is written to audit_logs (money that left Sonic)
async function complete(db, refund, { userId, method, referenceNumber = null }) {
  await db.query(
    `UPDATE refunds SET refund_status = 'completed', refund_method = $2, reference_number = COALESCE($3, reference_number),
            processed_by = COALESCE($4, processed_by), processed_at = now()
      WHERE refund_id = $1`,
    [refund.refund_id, method, referenceNumber, userId],
  )
  const full = await readRefund(db, refund.refund_id)
  await notify(db, {
    user_id: full.customer_id,
    order_id: full.order_id,
    type: 'payment',
    message:
      method === 'paymongo'
        ? `${full.order_number}: Your refund of ${formatMoney(full.amount)} was sent back to your ${METHOD_NAMES[full.payment_method]}.`
        : `${full.order_number}: Your refund of ${formatMoney(full.amount)} was sent${referenceNumber ? ` (reference ${referenceNumber})` : ''}.`,
  })
  await audit(db, {
    user_id: userId ?? full.processed_by,
    action: 'refund_completed',
    target_entity: 'refunds',
    target_id: refund.refund_id,
    new_value: { amount: Number(full.amount), method, reference_number: full.reference_number, order_number: full.order_number },
  })
}

// Saves what PayMongo says about a refund: succeeded → completed; failed → staff are told (they may refund by hand).
// QR Ph: a new transfer_link is sent to the customer. userId is null when it comes from the webhook.
async function applyProviderRefund(db, refund, providerRefund, userId) {
  const status = providerRefund.attributes?.status ?? null
  const link = providerRefund.attributes?.transfer_link ?? null
  await db.query('UPDATE refunds SET provider_status = $2, transfer_link = COALESCE($3, transfer_link) WHERE refund_id = $1', [refund.refund_id, status, link])
  if (refund.refund_status !== 'pending') return
  if (status === 'succeeded') return complete(db, refund, { userId, method: 'paymongo' })
  const full = await readRefund(db, refund.refund_id)
  if (status === 'failed') {
    await notifyStaff(db, {
      order_id: full.order_id,
      type: 'payment',
      message: `${full.order_number}: PayMongo could not refund ${formatMoney(full.amount)}. Try again, or refund it by hand on the Refunds page.`,
      excludeUserId: userId,
    })
  } else if (link && link !== refund.transfer_link) {
    await notify(db, {
      user_id: full.customer_id,
      order_id: full.order_id,
      type: 'payment',
      message: `${full.order_number}: Your refund of ${formatMoney(full.amount)} is ready. Open your order and tap "Claim your refund" within 3 days.`,
    })
  }
}

// 1. "Refund via PayMongo": only for a refund still pending, of an online payment PayMongo knows. A refund already sent
// to PayMongo is not sent twice (409 already_sent), unless PayMongo said it failed.
// PayMongo said no to a refund: tell staff WHY on the Refunds page (502 paymongo_refused), in plain words for the
// usual reasons, otherwise PayMongo's own text. These are PayMongo's codes (docs: "Refund errors"). Customers never see it.
const REFUSED = {
  available_balance_insufficient: 'Your PayMongo balance is too low for this refund. Refund it by hand, or try again when the balance is enough.',
  allowed_date_exceeded: 'PayMongo no longer allows a refund for this payment (QR Ph: 30 days, GCash: 180 days). Refund it by hand.',
  resource_processing_state: 'PayMongo is still processing an earlier refund of this payment. Wait, then press "Check status".',
  resource_pending_state: 'PayMongo is still processing an earlier refund of this payment. Wait, then press "Check status".',
  parameter_invalid: 'PayMongo does not allow refunds for this kind of payment. Refund it by hand.',
  payment_not_refundable: 'PayMongo does not allow refunds for this payment. Refund it by hand.',
  livemode_mismatched: 'This payment was made in the other PayMongo mode (test / live) than the current key. Refund it by hand.',
}
// The answer also carries PayMongo's own words (provider_message, provider_code, provider_field: which field it
// objected to), shown on the Refunds page under our explanation, so nobody has to dig in the server log.
function refusedBy(err) {
  if (!err.providerErrors?.length) return err // PayMongo could not be reached at all
  const [first] = err.providerErrors
  const refused = new HttpError(502, 'paymongo_refused', REFUSED[first.code] ?? 'PayMongo refused the refund. Refund it by hand.')
  refused.extra = {
    provider_code: first.code ?? null,
    provider_message: err.providerErrors.map((e) => e.detail ?? e.code).filter(Boolean).join(' ') || null,
    provider_field: first.source?.attribute ?? null,
  }
  return refused
}

export async function refundViaPaymongo(refundId, userId) {
  if (!isPaymongoReady()) throw conflict('payments_unavailable', 'PayMongo is not set up: refund it by hand')
  return withTransaction(async (db) => {
    const refund = await lockRefund(db, refundId)
    if (refund.refund_status !== 'pending') throw conflict('not_pending', 'This refund is already done')
    if (refund.provider_refund_id && refund.provider_status !== 'failed') throw conflict('already_sent', 'This refund was already sent to PayMongo: check its status')
    const { rows } = await db.query('SELECT p.*, o.order_number FROM payments p JOIN customer_orders o USING (order_id) WHERE p.payment_id = $1', [refund.payment_id])
    const payment = rows[0]
    if (payment.payment_method === 'cod' || !payment.provider_reference_id) throw conflict('not_online', 'This payment was not made through PayMongo: refund it by hand')
    // PayMongo refunds a payment (pay_...), which sits inside the checkout session we saved
    const paid = paidPaymentOf(await retrieveSession(payment.provider_reference_id))
    if (!paid) throw conflict('not_online', 'PayMongo has no paid payment for this order: refund it by hand')
    const providerRefund = await createRefund({
      paymentId: paid.id,
      amount: Number(refund.amount),
      notes: `${payment.order_number}: ${refund.reason}`.slice(0, 255),
    }).catch((err) => {
      throw refusedBy(err)
    })
    await db.query("UPDATE refunds SET refund_method = 'paymongo', provider_refund_id = $2, processed_by = $3 WHERE refund_id = $1", [
      refund.refund_id,
      providerRefund.id,
      userId,
    ])
    await applyProviderRefund(db, { ...refund, provider_refund_id: providerRefund.id }, providerRefund, userId)
    return readRefund(db, refund.refund_id)
  })
}

// "Check status": asks PayMongo about a refund that was sent (the webhook may be late or missing)
export async function checkRefund(refundId, userId) {
  return withTransaction(async (db) => {
    const refund = await lockRefund(db, refundId)
    if (!refund.provider_refund_id) throw conflict('not_sent', 'This refund was not sent to PayMongo')
    if (refund.refund_status === 'pending') await applyProviderRefund(db, refund, await retrieveRefund(refund.provider_refund_id), userId)
    return readRefund(db, refund.refund_id)
  })
}

// 2. "Mark refunded by hand": staff sent the money themselves. reference_number (e.g. GCash ref no.) is required, so
// the customer and the admin can trace it. Not for a refund PayMongo is still working on (409 already_sent).
export async function markRefundedByHand(refundId, userId, referenceNumber) {
  const reference = typeof referenceNumber === 'string' ? referenceNumber.trim() : ''
  if (!reference || reference.length > 100) throw badRequest('reference_required', 'Type the reference number of the transfer (up to 100 characters)')
  return withTransaction(async (db) => {
    const refund = await lockRefund(db, refundId)
    if (refund.refund_status !== 'pending') throw conflict('not_pending', 'This refund is already done')
    if (refund.provider_refund_id && refund.provider_status !== 'failed') throw conflict('already_sent', 'PayMongo is refunding this: check its status first')
    await complete(db, refund, { userId, method: 'manual', referenceNumber: reference })
    return readRefund(db, refund.refund_id)
  })
}

// Webhook "payment.refund.updated": PayMongo finished (or failed) a refund. Returns the payment_id it belongs to, or
// null for a refund we don't know (e.g. made in the PayMongo dashboard).
export async function processRefundEvent(db, providerRefund) {
  const { rows } = await db.query('SELECT * FROM refunds WHERE provider_refund_id = $1 FOR UPDATE', [providerRefund?.id ?? null])
  if (!rows[0]) return null
  await applyProviderRefund(db, rows[0], providerRefund, null)
  return rows[0].payment_id
}
