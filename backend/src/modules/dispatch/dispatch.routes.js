import { Router } from 'express'
import { query, withTransaction } from '../../db.js'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { conflict, notFound } from '../../middleware/errors.js'
import { audit } from '../../utils/audit.js'
import { formatMoney, markOrderNotificationsRead, notify, notifyOrderStatus, notifyStaff } from '../../utils/notify.js'
import { addPlaceToList, notifyPlaceListed } from '../../utils/places.js'
import { checkMoney, reasonText, toId } from '../../utils/validate.js'
import { cancelOrder } from '../orders/cancel.service.js'
import { checkNotWaitingForCustomer, reportUnavailable, resolveUnavailable } from '../orders/items.service.js'
import { getStaffOrder, getStaffOrders, orderTypeSql } from '../orders/orders.service.js'
import { closeCheckout } from '../payments/payments.service.js'
import { getRidersOverview } from '../rider/rider.service.js'
import { addUndoHistory, reopenDelivery } from '../rider/undo.service.js'
import { ASSIGNABLE, assignWaitingOrders, autoAssignOrder, createAssignment, endActiveAssignments } from './autoAssign.js'
import { itemLabel, lineOptionsSql } from '../../utils/menuOptions.js'

// Operator orders and riders (module 4): live orders, order details, moving an order forward,
// rejecting it, the riders overview and assigning a rider. Mounted at /api/staff.
// Operators and the admin only. The staff member doing the change always comes from the login token.
// Responses keep the same shape as the mock functions in frontend/src/mock/mock.js.

const router = Router()
router.use(requireAuth, requireRole('operator')) // the admin passes too

// Operator steps before the rider takes over (the mock's STAFF_NEXT_STATUS).
// For a to-buy order staff only confirm it: preparing and ready belong to the rider, who buys the food.
const STAFF_NEXT_STATUS = { pending: 'confirmed', confirmed: 'preparing', preparing: 'ready_for_pickup' }
// Staff may reject an order until the rider picks it up.
const REJECTABLE = ['pending', 'confirmed', 'preparing', 'ready_for_pickup']

// Loads an order and locks it until the transaction ends, so two operators clicking at the same
// time are handled one after the other (the second one sees the first one's change).
async function lockOrder(db, orderId) {
  const { rows } = await db.query('SELECT * FROM customer_orders WHERE order_id = $1 FOR UPDATE', [orderId])
  if (!rows[0]) throw notFound('not_found', 'Order not found')
  return rows[0]
}

async function addHistory(db, orderId, status, changedBy, remarks = null) {
  await db.query('INSERT INTO order_status_history (order_id, status, changed_by, remarks) VALUES ($1, $2, $3, $4)', [
    orderId,
    status,
    changedBy,
    remarks,
  ])
}

async function orderType(db, orderId) {
  const { rows } = await db.query(`SELECT ${orderTypeSql('o')} AS type FROM customer_orders o WHERE o.order_id = $1`, [orderId])
  return rows[0].type
}

// To-pickup stores of the order that were not sent the order by Messenger yet (primary store first).
async function unsentStores(db, orderId) {
  const { rows } = await db.query(
    `SELECT r.name FROM order_restaurants orr JOIN restaurants r ON r.restaurant_id = orr.restaurant_id
      WHERE orr.order_id = $1 AND orr.fulfillment_type = 'to_pickup' AND orr.sent_to_store_at IS NULL
      ORDER BY orr.is_primary DESC, orr.restaurant_id`,
    [orderId],
  )
  return rows.map((r) => r.name)
}

// GET /api/staff/orders -> every order, newest first (getLiveOrders)
router.get('/orders', async (req, res) => {
  res.json(await getStaffOrders())
})

// GET /api/staff/orders/:id -> one order with customer, delivery and assignments (getOrderForStaff)
router.get('/orders/:id', async (req, res) => {
  const order = await getStaffOrder(toId(req.params.id, 'order id'))
  if (!order) throw notFound('not_found', 'Order not found')
  await markOrderNotificationsRead(req.user.user_id, order.order.order_id)
  res.json(order)
})

async function checkOnlinePaid(db, orderId) {
  const { rows } = await db.query('SELECT payment_method, payment_status FROM payments WHERE order_id = $1 ORDER BY payment_id DESC LIMIT 1', [orderId])
  if (rows[0] && rows[0].payment_method !== 'cod' && rows[0].payment_status !== 'paid') {
    throw conflict('payment_required', 'Waiting for online payment')
  }
}

// POST /api/staff/orders/:id/advance -> { order } (advanceOrderByStaff)
// pending → confirmed → preparing → ready_for_pickup. Later steps belong to the rider.
// An online order can't be confirmed until it is paid, so food never goes out unpaid. COD is paid on delivery.
// To buy:    staff only confirm (409 not_allowed after that). Confirming auto-assigns a free rider in the same
//            transaction (autoAssign.js); if nobody is free the order waits for the next free rider.
// To pickup: preparing only after every to-pickup store was sent the order (409 not_sent_to_store).
// A barangay not on the list (unlisted_area): Confirm needs the fee first (409 fee_required). Confirming makes that fee
// final and adds the place to the list with it (utils/places.js), so the next orders there get it straight away.
router.post('/orders/:id/advance', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const order = await withTransaction(async (db) => {
    const current = await lockOrder(db, orderId)
    const next = STAFF_NEXT_STATUS[current.order_status]
    if (!next) throw conflict('not_allowed', `An order that is ${current.order_status} can't be moved by staff`)
    const type = await orderType(db, orderId)
    if (type === 'to_buy' && next !== 'confirmed') {
      throw conflict('not_allowed', 'The rider buys a to-buy order at the store, so only the rider moves it forward')
    }
    if (current.order_status === 'pending') await checkOnlinePaid(db, orderId)
    await checkNotWaitingForCustomer(db, orderId) // an item isn't available: the customer chooses first
    if (current.order_status === 'pending' && current.unlisted_area && !current.fee_set_at) {
      throw conflict('fee_required', 'Set the delivery fee first: the customer typed a barangay that is not on the price list')
    }
    if (next === 'preparing') {
      const unsent = await unsentStores(db, orderId)
      if (unsent.length) throw conflict('not_sent_to_store', `Send the order to ${unsent.join(' and ')} first`)
    }
    const { rows } = await db.query('UPDATE customer_orders SET order_status = $2 WHERE order_id = $1 RETURNING *', [orderId, next])
    await addHistory(db, orderId, next, req.user.user_id)
    if (next === 'confirmed' && current.unlisted_area) {
      const { barangay, waiting } = await addPlaceToList(db, req.user.user_id, {
        typedBarangay: current.dropoff_barangay, typedCity: current.dropoff_city,
        name: current.dropoff_barangay, city: current.dropoff_city, fee: current.base_delivery_fee,
      })
      await notifyPlaceListed(db, barangay, waiting, current.customer_id) // this customer was already told the fee
    }
    await notifyOrderStatus(db, rows[0], next)
    if (next === 'confirmed' && type === 'to_buy') {
      await autoAssignOrder(db, orderId, { assignedBy: req.user.user_id, notifyIfWaiting: true, excludeStaffId: req.user.user_id })
    }
    if (next === 'confirmed' && type === 'to_pickup') {
      // Event 22: the other staff know the order still has to go to the store by Messenger.
      const unsent = await unsentStores(db, orderId)
      await notifyStaff(db, { order_id: orderId, type: 'store', message: `Send ${rows[0].order_number} to ${unsent.join(' and ')} on Messenger.`, excludeUserId: req.user.user_id })
    }
    return rows[0]
  })
  res.json({ order })
})

// POST /api/staff/orders/:id/delivery-fee  { delivery_fee } -> { order } (setDeliveryFee)
// For an order to a barangay that is not on the price list (unlisted_area): staff set its delivery fee while the
// order is still pending (it can be changed again until confirmed). The COD payment amount follows the new total,
// and the customer is told the fee and the new total (they may still cancel while it is pending).
// If Sonic doesn't deliver there, staff reject the order instead (reason: out of coverage).
router.post('/orders/:id/delivery-fee', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const fee = checkMoney(req.body?.delivery_fee, 'Delivery fee')
  const order = await withTransaction(async (db) => {
    const current = await lockOrder(db, orderId)
    if (!current.unlisted_area) throw conflict('not_allowed', 'This barangay is on the price list: its fee comes from Settings')
    if (current.order_status !== 'pending') throw conflict('not_allowed', 'The fee can only be set before the order is confirmed')

    const { rows } = await db.query(
      'UPDATE customer_orders SET base_delivery_fee = $2, fee_set_at = now() WHERE order_id = $1 RETURNING *',
      [orderId, fee],
    )
    const { rows: totals } = await db.query(
      `SELECT (SELECT COALESCE(sum(unit_price * quantity), 0) FROM order_items WHERE order_id = $1)
             + (SELECT COALESCE(sum(extra_store_fee), 0) FROM order_restaurants WHERE order_id = $1) + $2 AS total`,
      [orderId, fee],
    )
    const total = Number(totals[0].total)
    await db.query(
      `UPDATE payments SET amount = $2
        WHERE payment_id = (SELECT payment_id FROM payments WHERE order_id = $1 ORDER BY payment_id DESC LIMIT 1)`,
      [orderId, total],
    )
    await audit(db, {
      user_id: req.user.user_id,
      action: 'set_delivery_fee',
      target_entity: 'customer_orders',
      target_id: orderId,
      old_value: { base_delivery_fee: current.base_delivery_fee, fee_set_at: current.fee_set_at },
      new_value: { base_delivery_fee: fee },
    })
    await notify(db, {
      user_id: current.customer_id,
      order_id: orderId,
      type: 'order_status',
      message: `${current.order_number}: Delivery fee to ${current.dropoff_barangay}: ${formatMoney(fee)}. New total ${formatMoney(total)}.`,
    })
    return rows[0]
  })
  res.json({ order })
})

// POST /api/staff/orders/:id/items/:orderItemId/unavailable -> { ok } (markItemUnavailable)
// The store said (on Messenger or to the rider) that an item is not available. The order waits for the customer's
// choice, who is notified (items.service.js). Before pickup only (409 not_allowed); 409 already_reported,
// payment_required (unpaid online order); 404 when the item is not in this order.
router.post('/orders/:id/items/:orderItemId/unavailable', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const orderItemId = toId(req.params.orderItemId, 'item id')
  await withTransaction(async (db) => {
    const order = await lockOrder(db, orderId)
    await reportUnavailable(db, { order, orderItemId, userId: req.user.user_id })
  })
  res.json({ ok: true })
})

// POST /api/staff/orders/:id/items/:orderItemId/resolve  { action, replacement? } -> { ok, total, refund } (resolveItemByStaff)
// Staff decide for the customer, after calling them: 'remove', 'replace' (replacement { item_id, quantity }) or
// 'available' (the store has it after all). Same rules and errors as the customer's choice (items.service.js).
router.post('/orders/:id/items/:orderItemId/resolve', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const orderItemId = toId(req.params.orderItemId, 'item id')
  const result = await withTransaction(async (db) => {
    const order = await lockOrder(db, orderId)
    return resolveUnavailable(db, { order, orderItemId, action: req.body?.action, replacement: req.body?.replacement, userId: req.user.user_id, by: 'staff' })
  })
  res.json({ ok: true, ...result })
})

// The staff steps that can be undone, and the status they go back to.
// Confirmed is not in it: confirming may already have auto-assigned a rider (to buy) or sent the order to the store.
const STAFF_UNDO_STATUS = { preparing: 'confirmed', ready_for_pickup: 'preparing', delivered: 'on_the_way' }

// POST /api/staff/orders/:id/undo -> { order } (undoOrderByStaff)
// Steps an order back after a misclick: preparing → confirmed, ready_for_pickup → preparing, and the rider's
// delivered → on_the_way (e.g. the customer reported "not received"). Delivered: only until the customer confirms
// receipt and while the rider's shift is open (undo.service.js, reopenDelivery).
router.post('/orders/:id/undo', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const order = await withTransaction(async (db) => {
    const current = await lockOrder(db, orderId)
    const undone = current.order_status
    const previous = STAFF_UNDO_STATUS[undone]
    if (!previous) throw conflict('nothing_to_undo', `An order that is ${undone} can't be stepped back`)
    const riderId = undone === 'delivered' ? await reopenDelivery(db, current) : null

    const { rows } = await db.query('UPDATE customer_orders SET order_status = $2 WHERE order_id = $1 RETURNING *', [orderId, previous])
    await addUndoHistory(db, orderId, previous, undone, req.user.user_id)
    await notifyOrderStatus(db, rows[0], previous)
    if (riderId) {
      await notify(db, {
        user_id: riderId,
        order_id: orderId,
        type: 'order_status',
        message: `${current.order_number}: staff undid "Delivered". It is your delivery again (on the way).`,
      })
      await notifyStaff(db, {
        order_id: orderId,
        type: 'order_status',
        message: `${current.order_number}: "Delivered" was undone. The order is on the way again.`,
        excludeUserId: req.user.user_id,
      })
    }
    return rows[0]
  })
  res.json({ order })
})

// POST /api/staff/orders/:id/reject  { reason } -> { order } (rejectOrderByStaff)
// Cancels the order before pickup. The reason is required because the customer sees it.
// The rider's assignment ends (rider freed), and a paid online payment gets a pending refund (team decision).
router.post('/orders/:id/reject', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const order = await withTransaction(async (db) => {
    const current = await lockOrder(db, orderId)
    if (!REJECTABLE.includes(current.order_status)) throw conflict('not_allowed', 'Orders can only be rejected before pickup')
    const reason = reasonText(req.body?.reason) // 400 reason_required / invalid_reason
    return cancelOrder(db, current, { reason, byUserId: req.user.user_id, byCustomer: false })
  })
  closeCheckout(orderId) // not awaited: staff shouldn't wait for PayMongo (it never throws)
  res.json({ order })
})

// POST /api/staff/orders/:id/assign  { rider_id } -> { ok } (assignRider)
// Assigns or reassigns a rider by hand, for to-buy and to-pickup orders alike. The order must be confirmed
// and not picked up yet; the rider must be an active rider on an open shift and available. The rider then
// accepts or rejects in the rider app.
router.post('/orders/:id/assign', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const riderId = toId(req.body?.rider_id, 'rider')
  await withTransaction(async (db) => {
    const order = await lockOrder(db, orderId)
    if (!ASSIGNABLE.includes(order.order_status)) throw conflict('not_assignable', 'This order cannot get a rider now')

    // Lock the rider too, so two operators can't both grab the same rider for different orders unnoticed.
    const { rows: riders } = await db.query(
      `SELECT p.availability_status
         FROM users u JOIN rider_profiles p ON p.user_id = u.user_id
        WHERE u.user_id = $1 AND u.role = 'rider' AND u.account_status = 'active'
          AND EXISTS (SELECT 1 FROM rider_shifts s WHERE s.rider_id = u.user_id AND s.status = 'open')
          FOR UPDATE OF p`,
      [riderId],
    )
    if (riders[0]?.availability_status !== 'available') throw conflict('rider_unavailable', 'This rider is not available')

    await createAssignment(db, {
      order,
      riderId,
      assignedBy: req.user.user_id,
      message: `New delivery: ${order.order_number} to ${order.dropoff_barangay}. Please accept or reject it.`,
    })
  })
  res.json({ ok: true })
})

// ---------- Send to store (to-pickup orders) ----------
// Messenger is not connected through Meta's API: its Send API only lets a Page reply within 24 hours after
// the store messaged the Page first, needs a Page access token and app review, and many stores use personal
// accounts. So the system writes the message, the operator pastes it into the store's Messenger chat, and
// records that it was sent.

// The text for one store: only that store's items. No customer phone or address (the store doesn't need them).
function storeMessage(order, store) {
  return [
    `Hi ${store.name}! New order from Super Sonic Delivery`,
    `Order: ${order.order_number}`,
    ...store.items.map((i) => `- ${i.quantity} x ${itemLabel(i.item_name, i.options)}`), // with the picked choices
    ...(order.order_notes ? [`Notes: ${order.order_notes}`] : []),
    `Rider: ${order.rider_name || 'to follow'}`,
    "Please reply when it's ready for pickup. Thank you!",
  ].join('\n')
}

// GET /api/staff/orders/:id/store-messages (getStoreMessages)
//   -> [{ restaurant_id, name, messenger_link, message, sent_to_store_at, sent_by_name }], one per to-pickup store
router.get('/orders/:id/store-messages', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const { rows: orders } = await query(
    `SELECT o.order_number, o.order_notes,
            (SELECT u.full_name FROM deliveries d
               JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
               JOIN users u ON u.user_id = a.rider_id
              WHERE d.order_id = o.order_id AND a.ended_at IS NULL) AS rider_name
       FROM customer_orders o WHERE o.order_id = $1`,
    [orderId],
  )
  if (!orders[0]) throw notFound('not_found', 'Order not found')
  const { rows: stores } = await query(
    `SELECT orr.restaurant_id, r.name, r.messenger_link, orr.sent_to_store_at, su.full_name AS sent_by_name,
            COALESCE((SELECT json_agg(json_build_object('quantity', oi.quantity, 'item_name', oi.item_name,
                                                        'options', ${lineOptionsSql('oi')}) ORDER BY oi.order_item_id)
                        FROM order_items oi
                        JOIN menu_items mi ON mi.item_id = oi.item_id
                        JOIN menu_categories mc ON mc.menu_category_id = mi.menu_category_id
                       WHERE oi.order_id = orr.order_id AND mc.restaurant_id = orr.restaurant_id), '[]') AS items
       FROM order_restaurants orr
       JOIN restaurants r ON r.restaurant_id = orr.restaurant_id
       LEFT JOIN users su ON su.user_id = orr.sent_to_store_by
      WHERE orr.order_id = $1 AND orr.fulfillment_type = 'to_pickup'
      ORDER BY orr.is_primary DESC, orr.restaurant_id`,
    [orderId],
  )
  res.json(
    stores.map((st) => ({
      restaurant_id: st.restaurant_id,
      name: st.name,
      messenger_link: st.messenger_link,
      message: storeMessage(orders[0], st),
      sent_to_store_at: st.sent_to_store_at,
      sent_by_name: st.sent_by_name,
    })),
  )
})

// POST /api/staff/orders/:id/stores/:restaurantId/sent -> { ok } (markSentToStore)
// Records that the operator sent the order to this to-pickup store by Messenger (who and when), with a history
// remark and an audit row. Only for a confirmed order that is not picked up or cancelled (409 not_allowed), and
// only for a to-pickup store of the order (404 not_found / 409 not_allowed). Sending twice keeps the first time.
router.post('/orders/:id/stores/:restaurantId/sent', async (req, res) => {
  const orderId = toId(req.params.id, 'order id')
  const restaurantId = toId(req.params.restaurantId, 'restaurant id')
  await withTransaction(async (db) => {
    const order = await lockOrder(db, orderId)
    const { rows } = await db.query(
      `SELECT orr.*, r.name FROM order_restaurants orr JOIN restaurants r ON r.restaurant_id = orr.restaurant_id
        WHERE orr.order_id = $1 AND orr.restaurant_id = $2
          FOR UPDATE OF orr`,
      [orderId, restaurantId],
    )
    const store = rows[0]
    if (!store) throw notFound('not_found', 'This store is not part of the order')
    if (store.fulfillment_type !== 'to_pickup') throw conflict('not_allowed', `${store.name} is a to-buy store: the rider orders there`)
    if (!ASSIGNABLE.includes(order.order_status)) throw conflict('not_allowed', 'Send the order to the store after confirming it, before pickup')
    if (store.sent_to_store_at) return // already sent: keep the first time

    const { rows: updated } = await db.query(
      `UPDATE order_restaurants SET sent_to_store_at = now(), sent_to_store_by = $3
        WHERE order_id = $1 AND restaurant_id = $2 RETURNING sent_to_store_at`,
      [orderId, restaurantId, req.user.user_id],
    )
    await addHistory(db, orderId, order.order_status, req.user.user_id, `Sent to ${store.name} via Messenger`)
    await audit(db, {
      user_id: req.user.user_id,
      action: 'send_to_store',
      target_entity: 'customer_orders',
      target_id: orderId,
      new_value: { restaurant_id: restaurantId, sent_to_store_at: updated[0].sent_to_store_at },
    })
  })
  res.json({ ok: true })
})

// GET /api/staff/riders -> riders with what dispatch needs (getRidersOverview):
//   { user, profile, openShift, deliveriesThisShift, pettyCash, jobs, reviews }
router.get('/riders', async (req, res) => {
  res.json(await getRidersOverview())
})

export default router
