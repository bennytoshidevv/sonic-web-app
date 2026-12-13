// Refunds page (refunds.service.js): staff pay back a refund through PayMongo's refund API or by hand; the customer
// sees it on the order. A fake PayMongo server answers instead of the real one (config.paymongoApiUrl).
import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import http from 'node:http'
import { config } from '../src/config.js'
import { createApp } from '../src/app.js'
import { call, loginAs, pool, setup } from './helpers.js'

const SECRET = 'whsk_refund_test'
const sessions = new Map()
const refunds = new Map() // PayMongo's refunds, by ref_ id
let nextRefund = { status: 'pending' } // what the fake answers to the next POST /v1/refunds
let refundRequests = []
let fake
let hook // a second copy of the API, to post signed webhook bodies to
let counter = 0
let me
let operator
let addressId

before(async () => {
  fake = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      const body = raw ? JSON.parse(raw).data.attributes : null
      const send = (json) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: json }))
      if (req.url === '/v1/checkout_sessions') {
        const session = { id: `cs_r${process.pid}_${++counter}`, attributes: { ...body, status: 'active', payments: [], checkout_url: 'https://checkout.test' } }
        sessions.set(session.id, session)
        return send(session)
      }
      if (req.url === '/v1/refunds') {
        refundRequests.push(body)
        if (nextRefund.errors) return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ errors: nextRefund.errors }))
        const refund = { id: `ref_${process.pid}_${++counter}`, attributes: { ...body, ...nextRefund } }
        refunds.set(refund.id, refund)
        return send(refund)
      }
      const [, kind, id] = req.url.match(/\/v1\/(checkout_sessions|refunds)\/([^/]+)/)
      send((kind === 'refunds' ? refunds : sessions).get(id))
    })
  })
  await new Promise((r) => fake.listen(0, r))
  hook = createApp().listen(0)
})

after(() => {
  fake.close()
  fake.closeAllConnections()
  hook.close()
  hook.closeAllConnections()
})

beforeEach(() => {
  refundRequests = []
  nextRefund = { status: 'pending' }
  Object.assign(config, {
    paymongoSecretKey: 'sk_test_refunds', paymongoWebhookSecret: SECRET,
    paymongoApiUrl: `http://localhost:${fake.address().port}`, onlinePaymentMethods: ['gcash', 'qr_ph'],
  })
})

setup(async () => {
  const { body } = await call('POST', '/auth/register', {
    full_name: 'Refund Tester', email: `refund${Date.now()}@test.ph`, contact_number: '09171234020', password: 'password123',
  })
  me = body.token
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Home', barangay_id: 5 }, me)).body.address_id
  operator = await loginAs('operator@sonic.ph')
})

// A paid online order that the customer cancels: a pending refund of the whole amount (₱95 + ₱250 fee = ₱345)
async function paidAndCancelled(method = 'gcash') {
  const placed = await call('POST', '/orders', { address_id: addressId, payment_method: method, lines: [{ item_id: 1, quantity: 1 }] }, me)
  const orderId = placed.body.order.order_id
  await call('POST', `/payments/orders/${orderId}/checkout`, {}, me)
  const { rows } = await pool.query('SELECT * FROM payments WHERE order_id = $1', [orderId])
  const session = sessions.get(rows[0].provider_reference_id)
  session.attributes.payments = [{ id: `pay_${counter}`, attributes: { amount: Math.round(rows[0].amount * 100), currency: 'PHP', status: 'paid' } }]
  assert.equal((await call('POST', `/payments/orders/${orderId}/check`, {}, me)).body.payment_status, 'paid')
  assert.equal((await call('POST', `/orders/${orderId}/cancel`, { reason: 'Changed my mind' }, me)).status, 200)
  const refund = (await call('GET', '/staff/refunds', null, operator)).body.refunds.find((r) => r.order_id === orderId)
  return { orderId, refund, payId: session.attributes.payments[0].id }
}
const staff = (path, body) => call('POST', `/staff/refunds${path}`, body, operator)
const refundOf = async (orderId) => (await call('GET', `/orders/${orderId}`, null, me)).body.refunds
const lastMessage = async (token) => {
  const { body } = await call('GET', '/notifications', null, token)
  return (body.notifications ?? body)[0].message
}
const sign = (raw) => `t=1700000000,te=${createHmac('sha256', SECRET).update(`1700000000.${raw}`).digest('hex')},li=`
async function webhook(type, providerRefund) {
  const raw = JSON.stringify({ data: { id: `evt_r${process.pid}_${++counter}`, type: 'event', attributes: { type, livemode: false, data: providerRefund } } })
  const res = await fetch(`http://localhost:${hook.address().port}/api/payments/webhook`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'paymongo-signature': sign(raw) }, body: raw,
  })
  return res.status
}

describe('the Refunds page', () => {
  test('lists the pending refund with order, customer and method; customers and riders can not open it', async () => {
    const { refund } = await paidAndCancelled()
    assert.equal(refund.refund_status, 'pending')
    assert.equal(Number(refund.amount), 345)
    assert.equal(refund.payment_method, 'gcash')
    assert.equal(refund.customer_name, 'Refund Tester')
    assert.equal(refund.reason, 'Order cancelled by the customer')
    assert.equal((await call('GET', '/staff/refunds', null, me)).status, 403)
    assert.equal((await call('GET', '/staff/refunds', null, await loginAs('rider@sonic.ph'))).status, 403)
    assert.equal((await call('GET', '/staff/refunds', null, await loginAs('admin@sonic.ph'))).status, 200)
  })
})

describe('refund via PayMongo', () => {
  test('sends the payment and centavos; not twice; "Check status" completes it; the customer is told', async () => {
    const { orderId, refund, payId } = await paidAndCancelled()
    const sent = await staff(`/${refund.refund_id}/paymongo`)
    assert.equal(sent.status, 200)
    assert.deepEqual(refundRequests.map((r) => [r.payment_id, r.amount, r.reason]), [[payId, 34500, 'requested_by_customer']])
    assert.equal(sent.body.refund.refund_status, 'pending') // PayMongo is still working on it
    assert.equal(sent.body.refund.refund_method, 'paymongo')
    assert.equal(sent.body.refund.provider_status, 'pending')
    assert.equal((await staff(`/${refund.refund_id}/paymongo`)).body.error, 'already_sent')
    assert.equal((await staff(`/${refund.refund_id}/manual`, { reference_number: '123' })).body.error, 'already_sent')
    assert.deepEqual((await refundOf(orderId)).map((r) => [r.refund_status, r.provider_status]), [['pending', 'pending']])

    refunds.get(sent.body.refund.provider_refund_id).attributes.status = 'succeeded'
    const checked = await staff(`/${refund.refund_id}/check`)
    assert.equal(checked.body.refund.refund_status, 'completed')
    assert.ok(checked.body.refund.processed_at)
    assert.match(await lastMessage(me), /Your refund of ₱345\.00 was sent back to your GCash\./)
    const { rows } = await pool.query("SELECT new_value FROM audit_logs WHERE action = 'refund_completed' AND target_id = $1", [refund.refund_id])
    assert.equal(rows[0].new_value.method, 'paymongo')
    assert.equal((await staff(`/${refund.refund_id}/paymongo`)).body.error, 'not_pending')
  })

  test('QR Ph: the claim link is saved, shown on the order and sent to the customer', async () => {
    nextRefund = { status: 'processing', transfer_link: 'https://claim.test/abc' }
    const { orderId, refund } = await paidAndCancelled('qr_ph')
    await staff(`/${refund.refund_id}/paymongo`)
    const [shown] = await refundOf(orderId)
    assert.equal(shown.transfer_link, 'https://claim.test/abc')
    assert.equal(shown.refund_status, 'pending')
    assert.match(await lastMessage(me), /is ready\. Open your order and tap "Claim your refund" within 3 days/)
  })

  test('the webhook finishes it (payment.refund.updated); a failed one can be retried or done by hand', async () => {
    const first = await paidAndCancelled()
    const sent = (await staff(`/${first.refund.refund_id}/paymongo`)).body.refund
    const providerRefund = refunds.get(sent.provider_refund_id)
    assert.equal(await webhook('payment.refund.updated', { ...providerRefund, attributes: { ...providerRefund.attributes, status: 'succeeded' } }), 200)
    assert.equal((await refundOf(first.orderId))[0].refund_status, 'completed')

    const second = await paidAndCancelled()
    const again = (await staff(`/${second.refund.refund_id}/paymongo`)).body.refund
    const failing = refunds.get(again.provider_refund_id)
    assert.equal(await webhook('payment.refund.updated', { ...failing, attributes: { ...failing.attributes, status: 'failed' } }), 200)
    assert.match(await lastMessage(operator), /PayMongo could not refund ₱345\.00\. Try again, or refund it by hand/)
    const byHand = await staff(`/${second.refund.refund_id}/manual`, { reference_number: 'GC-0001' })
    assert.equal(byHand.body.refund.refund_status, 'completed')
    assert.equal(byHand.body.refund.refund_method, 'manual')
  })

  test('when PayMongo refuses, staff see why (paymongo_refused) and the refund stays pending', async () => {
    const { orderId, refund } = await paidAndCancelled('qr_ph')
    nextRefund = { errors: [{ code: 'available_balance_insufficient', detail: 'Refund amount is greater than the available payout amount.' }] }
    const res = await staff(`/${refund.refund_id}/paymongo`)
    assert.equal(res.status, 502)
    assert.equal(res.body.error, 'paymongo_refused')
    assert.match(res.body.message, /balance is too low/)
    assert.equal(res.body.provider_code, 'available_balance_insufficient')
    assert.equal(res.body.provider_message, 'Refund amount is greater than the available payout amount.')
    // PayMongo's own words and the field it objected to come back too
    nextRefund = { errors: [{ code: 'parameter_invalid', detail: 'reason is not valid.', source: { pointer: 'reason', attribute: 'reason' } }] }
    const invalid = (await staff(`/${refund.refund_id}/paymongo`)).body
    assert.deepEqual([invalid.provider_code, invalid.provider_message, invalid.provider_field], ['parameter_invalid', 'reason is not valid.', 'reason'])
    nextRefund = { errors: [{ code: 'something_new', detail: 'QR Ph refunds are paused.' }] }
    const other = (await staff(`/${refund.refund_id}/paymongo`)).body
    assert.equal(other.message, 'PayMongo refused the refund. Refund it by hand.')
    assert.equal(other.provider_message, 'QR Ph refunds are paused.')
    assert.deepEqual((await refundOf(orderId)).map((r) => [r.refund_status, r.refund_method]), [['pending', null]])
    nextRefund = { status: 'processing', transfer_link: 'https://claim.test/retry' }
    assert.equal((await staff(`/${refund.refund_id}/paymongo`)).status, 200) // can try again
  })

  test('not through PayMongo when it is not set up, or the payment never went through PayMongo', async () => {
    const { refund } = await paidAndCancelled()
    config.paymongoSecretKey = ''
    assert.equal((await staff(`/${refund.refund_id}/paymongo`)).body.error, 'payments_unavailable')
    config.paymongoSecretKey = 'sk_test_refunds'
    // A refund on a payment without a PayMongo page (e.g. marked paid by hand)
    const { rows } = await pool.query(
      `INSERT INTO refunds (payment_id, amount, reason)
       SELECT payment_id, 10, 'Test' FROM payments WHERE provider_reference_id IS NULL AND payment_method = 'cod' LIMIT 1 RETURNING refund_id`,
    )
    assert.equal((await staff(`/${rows[0].refund_id}/paymongo`)).body.error, 'not_online')
    assert.equal((await staff(`/${rows[0].refund_id}/check`)).body.error, 'not_sent')
    await staff(`/${rows[0].refund_id}/manual`, { reference_number: 'cleanup' })
  })
})

describe('refunded by hand', () => {
  test('needs a reference number; completes, notifies the customer and shows on the order', async () => {
    const { orderId, refund } = await paidAndCancelled()
    for (const reference_number of [undefined, '', '   ', 'x'.repeat(101)]) {
      const res = await staff(`/${refund.refund_id}/manual`, { reference_number })
      assert.equal(res.status, 400)
      assert.equal(res.body.error, 'reference_required')
    }
    const res = await staff(`/${refund.refund_id}/manual`, { reference_number: ' 9012 3456 ' })
    assert.equal(res.body.refund.reference_number, '9012 3456')
    assert.match(await lastMessage(me), /Your refund of ₱345\.00 was sent \(reference 9012 3456\)\./)
    assert.deepEqual((await refundOf(orderId)).map((r) => [r.refund_status, r.refund_method, r.reference_number]), [['completed', 'manual', '9012 3456']])
    assert.equal((await staff(`/${refund.refund_id}/manual`, { reference_number: '1' })).body.error, 'not_pending')
    assert.equal((await staff('/999999/manual', { reference_number: '1' })).status, 404)
  })

  test('the reminder opens the Refunds page', async () => {
    await paidAndCancelled()
    const { body } = await call('GET', '/notifications/summary', null, operator)
    assert.equal(body.reminders.find((r) => r.key === 'pending_refunds').link, '/operator/refunds')
  })
})
