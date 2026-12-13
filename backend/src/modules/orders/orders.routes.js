import { Router } from 'express'
import { query, withTransaction } from '../../db.js'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { badRequest, conflict, notFound } from '../../middleware/errors.js'
import { markOrderNotificationsRead, notify, notifyStaff } from '../../utils/notify.js'
import { checkReceiver, optionalText, reasonText, toId } from '../../utils/validate.js'
import { closeCheckout } from '../payments/payments.service.js'
import { availablePaymentMethods } from '../payments/paymongo.js'
import { CANCEL_WINDOW_MINUTES, cancelDeadline } from '../../utils/calc.js'
import { cancelOrder } from './cancel.service.js'
import { BEFORE_PICKUP, hasUnavailableItem, resolveUnavailable } from './items.service.js'
import { PAYMENT_METHODS, getCustomerOrders, getOrderDetails, placeOrder, readLines } from './orders.service.js'

// Customer orders and reviews (module 3). Mounted at /api.
// A customer only ever sees their own orders: the customer id comes from the login token, and
// someone else's order answers 404 (as if it did not exist), so order ids can't be probed.
// Responses keep the same shape as the mock functions in frontend/src/mock/mock.js.

const router = Router()
const customerOnly = [requireAuth, requireRole('customer')]

// Loads one of my orders (the row only), locked for the rest of the transaction so two
// requests can't change it at the same time. 404 when it isn't mine.
async function lockOwnOrder(db, orderId, customerId) {
  const { rows } = await db.query('SELECT * FROM customer_orders WHERE order_id = $1 AND customer_id = $2 FOR UPDATE', [
    orderId,
    customerId,
  ])
  if (!rows[0]) throw notFound('not_found', 'Order not found')
  return rows[0]
}

// POST /api/orders  { address_id, lines: [{ item_id, quantity }], payment_method, order_notes, receiver_name, receiver_contact }
//   -> { order } (placeOrder). receiver_*: someone else receives the order (both or none; none = the customer).
// The browser sends only ids and quantities: prices, fees and the total are computed here from the
// database, so a changed price in the browser can't change what the customer pays.
router.post('/orders', ...customerOnly, async (req, res) => {
  const paymentMethod = req.body?.payment_method ?? 'cod'
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw badRequest('invalid_payment_method', 'Choose a payment method')
  // An online method that isn't switched on (no PayMongo keys, or not in ONLINE_PAYMENT_METHODS) would leave an order
  // that can never be paid: refuse it before the order exists.
  if (!availablePaymentMethods().includes(paymentMethod)) {
    throw conflict('payment_method_unavailable', 'This payment method is not available right now. Please choose another one.')
  }
  const order = await placeOrder({
    customerId: req.user.user_id,
    addressId: toId(req.body?.address_id, 'address'),
    lines: readLines(req.body?.lines),
    paymentMethod,
    orderNotes: optionalText(req.body?.order_notes, 'Order notes', 300),
    receiver: checkReceiver(req.body),
  })
  res.status(201).json({ order })
})

// GET /api/orders -> my orders, newest first, each { order, stores, history, payment, rider, reviews } (getCustomerOrders)
router.get('/orders', ...customerOnly, async (req, res) => {
  res.json(await getCustomerOrders(req.user.user_id))
})

// GET /api/orders/:id -> { order, stores, history, payment, rider } (getOrderDetails)
router.get('/orders/:id', ...customerOnly, async (req, res) => {
  const details = await getOrderDetails(toId(req.params.id, 'order id'), req.user.user_id)
  if (!details) throw notFound('not_found', 'Order not found')
  await markOrderNotificationsRead(req.user.user_id, details.order.order_id)
  res.json(details)
})

// POST /api/orders/:id/cancel  { reason } -> { order } (cancelOrder)
// Customers may cancel while the order is still pending (before the operator confirms it) and only within 10 minutes of
// placing it (decision Dec 14, 2026: after that only Sonic can cancel, so there is no refund for a late change of mind):
// 409 cancel_time_over. Exception, at any time until pickup: the store didn't have an item and the order waits for
// their answer ("Cancel the whole order", items.service.js).
// cancel.service.js does the rest: the rider is freed and a paid online payment gets a pending refund for staff to
// process (same rule as when staff reject a paid order).
router.post('/orders/:id/cancel', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const order = await withTransaction(async (db) => {
    const current = await lockOwnOrder(db, orderId, req.user.user_id)
    const waitingForMe = BEFORE_PICKUP.includes(current.order_status) && (await hasUnavailableItem(db, orderId))
    if (current.order_status !== 'pending' && !waitingForMe) throw conflict('not_cancellable', 'Only pending orders can be cancelled')
    if (!waitingForMe && Date.now() >= cancelDeadline(current.placed_at).getTime()) {
      throw conflict('cancel_time_over', `Orders can be cancelled only within ${CANCEL_WINDOW_MINUTES} minutes of placing them`)
    }
    // Checked after "can it be cancelled?", so a confirmed order says so first. 400 reason_required / invalid_reason.
    const reason = reasonText(req.body?.reason)
    return cancelOrder(db, current, { reason, byUserId: req.user.user_id, byCustomer: true })
  })
  closeCheckout(orderId) // not awaited: the customer shouldn't wait for PayMongo (it never throws)
  res.json({ order })
})

// ---------- An item the store didn't have ----------

// POST /api/orders/:id/items/:orderItemId/resolve  { action, replacement? } -> { ok, total, refund } (resolveUnavailableItem)
// The customer's answer when the store didn't have an item (items.service.js): action 'remove' (continue without it)
// or 'replace' with replacement { item_id, quantity } from the same store. "Cancel the whole order" is POST .../cancel.
// Errors: 409 not_unavailable, last_item (cancel instead), over_paid_amount (paid online, too expensive), not_allowed;
// 400 invalid_action, invalid_item, invalid_quantity; 404 for someone else's order or item.
router.post('/orders/:id/items/:orderItemId/resolve', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const orderItemId = toId(req.params.orderItemId, 'item id')
  const action = req.body?.action
  if (!['remove', 'replace'].includes(action)) throw badRequest('invalid_action', 'Choose remove or replace')
  const result = await withTransaction(async (db) => {
    const order = await lockOwnOrder(db, orderId, req.user.user_id)
    return resolveUnavailable(db, { order, orderItemId, action, replacement: req.body?.replacement, userId: req.user.user_id, by: 'customer' })
  })
  res.json({ ok: true, ...result })
})

// ---------- Received or not ----------

// The rider who delivered the order (the latest completed assignment), to tell them what the customer said.
async function deliveringRider(db, orderId) {
  const { rows } = await db.query(
    `SELECT a.rider_id FROM delivery_assignments a JOIN deliveries d ON d.delivery_id = a.delivery_id
      WHERE d.order_id = $1 AND a.end_reason = 'completed' ORDER BY a.assignment_id DESC LIMIT 1`,
    [orderId],
  )
  return rows[0]?.rider_id ?? null
}

// POST /api/orders/:id/received -> { order } (confirmOrderReceived)
// "Yes, I got it": saves received_at. From then on the rider and staff can no longer undo "Delivered".
// Pressing it twice is harmless (the first time is kept).
router.post('/orders/:id/received', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const order = await withTransaction(async (db) => {
    const current = await lockOwnOrder(db, orderId, req.user.user_id)
    if (current.order_status !== 'delivered') throw conflict('not_delivered', 'Your rider has not marked this order delivered yet')
    if (current.received_at) return current
    const { rows } = await db.query('UPDATE customer_orders SET received_at = now() WHERE order_id = $1 RETURNING *', [orderId])
    const riderId = await deliveringRider(db, orderId)
    if (riderId) {
      await notify(db, { user_id: riderId, order_id: orderId, type: 'order_status', message: `${current.order_number}: The customer confirmed they received it.` })
    }
    return rows[0]
  })
  res.json({ order })
})

// POST /api/orders/:id/not-received -> { ok } (reportNotReceived)
// "Not yet": the rider marked it delivered but the customer has nothing. Nothing changes in the order; the rider
// and staff are told, and the one who tapped "Delivered" by mistake undoes it (rider app or Order details).
router.post('/orders/:id/not-received', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  await withTransaction(async (db) => {
    const current = await lockOwnOrder(db, orderId, req.user.user_id)
    if (current.order_status !== 'delivered') throw conflict('not_delivered', 'Your rider has not marked this order delivered yet')
    if (current.received_at) throw conflict('already_received', 'You already confirmed you received this order')
    const message = `${current.order_number}: The customer says they have NOT received it yet. If "Delivered" was a mistake, undo it.`
    const riderId = await deliveringRider(db, orderId)
    if (riderId) await notify(db, { user_id: riderId, order_id: orderId, type: 'order_status', message })
    await notifyStaff(db, { order_id: orderId, type: 'order_status', message })
  })
  res.json({ ok: true })
})

// ---------- Reviews ----------

// GET /api/orders/:id/reviews -> { restaurantReviews, riderReview } (getOrderReviews)
router.get('/orders/:id/reviews', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const own = await query('SELECT 1 FROM customer_orders WHERE order_id = $1 AND customer_id = $2', [orderId, req.user.user_id])
  if (!own.rows[0]) throw notFound('not_found', 'Order not found')
  const [restaurantReviews, riderReview] = await Promise.all([
    query('SELECT * FROM restaurant_reviews WHERE order_id = $1 ORDER BY review_id', [orderId]),
    query('SELECT * FROM rider_reviews WHERE order_id = $1', [orderId]),
  ])
  res.json({ restaurantReviews: restaurantReviews.rows, riderReview: riderReview.rows[0] || null })
})

// One rating from the form: { rating: 1-5, comment }. Anything else gives the mock's 'invalid' error.
function readRating(entry) {
  if (!Number.isInteger(entry?.rating) || entry.rating < 1 || entry.rating > 5) {
    throw badRequest('invalid', 'Ratings must be whole stars from 1 to 5')
  }
  return { rating: entry.rating, comment: optionalText(entry.comment, 'Comment', 500) }
}

// Event 12: staff hear only about low ratings (2 stars or less), so they are not flooded by every review.
const LOW_RATING = 2
async function notifyLowRatings(db, order, storeRatings, riderRating) {
  for (const r of storeRatings.filter((s) => s.rating <= LOW_RATING)) {
    const { rows } = await db.query('SELECT name FROM restaurants WHERE restaurant_id = $1', [r.restaurant_id])
    await notifyStaff(db, { order_id: order.order_id, type: 'review', message: `New ${r.rating}★ review for ${rows[0].name} on ${order.order_number}` })
  }
  if (riderRating && riderRating.rating <= LOW_RATING) {
    // The rider who delivered it (the completed assignment)
    const { rows } = await db.query(
      `SELECT u.full_name FROM deliveries d
         JOIN delivery_assignments a ON a.delivery_id = d.delivery_id AND a.end_reason = 'completed'
         JOIN users u ON u.user_id = a.rider_id
        WHERE d.order_id = $1`,
      [order.order_id],
    )
    const who = rows[0] ? ` for ${rows[0].full_name}` : ''
    await notifyStaff(db, { order_id: order.order_id, type: 'review', message: `New ${riderRating.rating}★ rider review${who} on ${order.order_number}` })
  }
}

// POST /api/orders/:id/reviews  { restaurantRatings: [{ restaurant_id, rating, comment }], riderRating } -> { ok } (submitOrderReviews)
// Only for my own delivered orders, and only once (one review per store per order + one rider review).
router.post('/orders/:id/reviews', ...customerOnly, async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const restaurantRatings = req.body?.restaurantRatings
  if (!Array.isArray(restaurantRatings)) throw badRequest('invalid', 'restaurantRatings must be a list')
  const storeRatings = restaurantRatings.map((r) => ({ restaurant_id: toId(r?.restaurant_id, 'restaurant'), ...readRating(r) }))
  const riderRating = req.body?.riderRating ? readRating(req.body.riderRating) : null

  await withTransaction(async (db) => {
    const order = await lockOwnOrder(db, orderId, req.user.user_id)
    if (order.order_status !== 'delivered') throw conflict('not_delivered', 'You can rate an order after it is delivered')
    const { rows: existing } = await db.query(
      `SELECT 1 FROM restaurant_reviews WHERE order_id = $1 UNION ALL SELECT 1 FROM rider_reviews WHERE order_id = $1`,
      [orderId],
    )
    if (existing.length) throw conflict('already_rated', 'This order was already rated')

    // Each rated store must be one of the order's stores, rated once.
    const { rows: stores } = await db.query('SELECT restaurant_id FROM order_restaurants WHERE order_id = $1', [orderId])
    const storeIds = new Set(stores.map((s) => s.restaurant_id))
    const ratedIds = storeRatings.map((r) => r.restaurant_id)
    if (ratedIds.some((id) => !storeIds.has(id)) || new Set(ratedIds).size !== ratedIds.length) {
      throw badRequest('invalid', 'Rate each store of this order once')
    }

    for (const r of storeRatings) {
      await db.query('INSERT INTO restaurant_reviews (order_id, restaurant_id, rating, comment) VALUES ($1, $2, $3, $4)', [
        orderId,
        r.restaurant_id,
        r.rating,
        r.comment,
      ])
    }
    if (riderRating) {
      await db.query('INSERT INTO rider_reviews (order_id, rating, comment) VALUES ($1, $2, $3)', [
        orderId,
        riderRating.rating,
        riderRating.comment,
      ])
    }
    // Rating the food means the customer got it: it counts as "received" (Delivered can no longer be undone).
    await db.query('UPDATE customer_orders SET received_at = COALESCE(received_at, now()) WHERE order_id = $1', [orderId])
    await notifyLowRatings(db, order, storeRatings, riderRating)
  })
  res.status(201).json({ ok: true })
})

// GET /api/riders/:id/reviews -> all reviews of one rider (getRiderReviews)
// Found through the deliveries the rider completed. Used to show a rider's average rating,
// so any logged-in user may read it (the reviews hold no customer names).
router.get('/riders/:id/reviews', requireAuth, async (req, res) => {
  const { rows } = await query(
    `SELECT rv.*
       FROM rider_reviews rv
       JOIN deliveries d ON d.order_id = rv.order_id
       JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
      WHERE a.rider_id = $1 AND a.end_reason = 'completed'
      ORDER BY rv.review_id`,
    [toId(req.params.id, 'rider id')],
  )
  res.json(rows)
})

export default router
