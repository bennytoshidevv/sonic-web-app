import { badRequest, conflict, notFound } from '../../middleware/errors.js'
import { formatMoney, notify, notifyStaff } from '../../utils/notify.js'
import { itemLabel, lineOptionsSql } from '../../utils/menuOptions.js'

// "Item not available" (decision Dec 10, 2026). A store may say, after the customer ordered, that an item is not
// available: the operator hears it on Messenger (to pickup), the rider sees it at the store (to buy).
//   1. Staff or the order's rider REPORT it: order_items.unavailable_at. The order waits: staff can't move it forward and
//      the rider can't pick it up (409 waiting_for_customer) until it is decided.
//   2. The customer CHOOSES (or staff on their behalf, after calling them; a reminder shows after 5 minutes):
//      continue without it (removed), another item of the same store (replaced), or cancel the whole order
//      (orders.routes.js, cancel.service.js). Staff or the rider may also say it is AVAILABLE after all.
// The order's items themselves change (so totals, the store message, rider pay and reports stay right) and each step is
// kept in order_item_changes. The payment follows the new total: COD gets the new amount, a paid online order gets a
// pending refund of the difference (a replacement may not cost more than what was paid: 409 over_paid_amount).

// Until the rider picks the order up
export const BEFORE_PICKUP = ['pending', 'confirmed', 'preparing', 'ready_for_pickup']
const MAX_QUANTITY = 99

// True when the order has an item waiting for the customer's answer
export async function hasUnavailableItem(db, orderId) {
  const { rows } = await db.query('SELECT 1 FROM order_items WHERE order_id = $1 AND unavailable_at IS NOT NULL LIMIT 1', [orderId])
  return rows.length > 0
}

// Stops an order from moving on while an item waits for the customer (staff advance, rider pickup)
export async function checkNotWaitingForCustomer(db, orderId) {
  if (await hasUnavailableItem(db, orderId)) {
    throw conflict('waiting_for_customer', "An item isn't available: wait for the customer to choose (or choose for them after calling)")
  }
}

// One item of the order with its store, locked until the transaction ends (404 when it is not in this order).
// item_name gets the picked choices ("Milk Tea (Wintermelon, Iced)"), so messages and the history say which line it is.
async function lockItem(db, orderId, orderItemId) {
  const { rows } = await db.query(
    `SELECT oi.*, mc.restaurant_id, r.name AS store_name, ${lineOptionsSql('oi')} AS options
       FROM order_items oi
       JOIN menu_items mi ON mi.item_id = oi.item_id
       JOIN menu_categories mc ON mc.menu_category_id = mi.menu_category_id
       JOIN restaurants r ON r.restaurant_id = mc.restaurant_id
      WHERE oi.order_id = $1 AND oi.order_item_id = $2
        FOR UPDATE OF oi`,
    [orderId, orderItemId],
  )
  if (!rows[0]) throw notFound('not_found', 'This item is not in the order')
  return { ...rows[0], item_name: itemLabel(rows[0].item_name, rows[0].options).slice(0, 150) }
}

// The latest payment and what is left of it after refunds
async function latestPayment(db, orderId) {
  const { rows } = await db.query(
    `SELECT p.*, p.amount - COALESCE((SELECT sum(r.amount) FROM refunds r WHERE r.payment_id = p.payment_id), 0) AS kept
       FROM payments p WHERE p.order_id = $1 ORDER BY p.payment_id DESC LIMIT 1`,
    [orderId],
  )
  return rows[0]
}

// Items subtotal + delivery fee + extra-store fees, as the order stands now (same formula as calc.js orderTotal)
async function currentTotal(db, orderId) {
  const { rows } = await db.query(
    `SELECT (SELECT COALESCE(sum(unit_price * quantity), 0) FROM order_items WHERE order_id = $1)
          + (SELECT COALESCE(sum(extra_store_fee), 0) FROM order_restaurants WHERE order_id = $1)
          + (SELECT base_delivery_fee FROM customer_orders WHERE order_id = $1) AS total`,
    [orderId],
  )
  return Number(rows[0].total)
}

// A store with no items left leaves the order. If it was the main store, the next store becomes the main one and
// its extra-store fee goes (only stores after the first one pay it).
async function dropEmptyStores(db, orderId) {
  await db.query(
    `DELETE FROM order_restaurants orr
      WHERE orr.order_id = $1
        AND NOT EXISTS (SELECT 1 FROM order_items oi
                          JOIN menu_items mi ON mi.item_id = oi.item_id
                          JOIN menu_categories mc ON mc.menu_category_id = mi.menu_category_id
                         WHERE oi.order_id = orr.order_id AND mc.restaurant_id = orr.restaurant_id)`,
    [orderId],
  )
  await db.query(
    `UPDATE order_restaurants SET is_primary = true, extra_store_fee = 0
      WHERE order_id = $1 AND NOT EXISTS (SELECT 1 FROM order_restaurants p WHERE p.order_id = $1 AND p.is_primary)
        AND restaurant_id = (SELECT min(restaurant_id) FROM order_restaurants WHERE order_id = $1)`,
    [orderId],
  )
}

// The payment follows the new total. COD (still to collect): the new amount. Paid online: a pending refund of the
// difference. Returns the refund amount (0 when none).
async function followNewTotal(db, order, total, reason) {
  const payment = await latestPayment(db, order.order_id)
  if (!payment) return 0
  if (payment.payment_status === 'paid') {
    const refund = Math.round((Number(payment.kept) - total) * 100) / 100
    if (refund > 0) await db.query('INSERT INTO refunds (payment_id, amount, reason) VALUES ($1, $2, $3)', [payment.payment_id, refund, reason])
    return Math.max(refund, 0)
  }
  await db.query('UPDATE payments SET amount = $2 WHERE payment_id = $1', [payment.payment_id, total])
  return 0
}

// The accepted rider of the order right now (null when none)
async function currentRider(db, orderId) {
  const { rows } = await db.query(
    `SELECT a.rider_id FROM deliveries d JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
      WHERE d.order_id = $1 AND a.ended_at IS NULL AND a.response_status = 'accepted'`,
    [orderId],
  )
  return rows[0]?.rider_id ?? null
}

async function logChange(db, { orderId, action, item, replacement = null, userId }) {
  await db.query(
    `INSERT INTO order_item_changes (order_id, action, item_name, quantity, unit_price, new_item_name, new_quantity, new_unit_price, changed_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [orderId, action, item.item_name, item.quantity, item.unit_price, replacement?.name ?? null, replacement?.quantity ?? null, replacement?.price ?? null, userId],
  )
}

// Tells the people working on the order, never the one who did it
async function tellOrderTeam(db, order, message, actorId) {
  await notifyStaff(db, { order_id: order.order_id, type: 'order_status', message, excludeUserId: actorId })
  const riderId = await currentRider(db, order.order_id)
  if (riderId && riderId !== actorId) await notify(db, { user_id: riderId, order_id: order.order_id, type: 'order_status', message })
}

// 1. Staff or the order's rider report that the store doesn't have an item. `order` is the locked customer_orders row.
export async function reportUnavailable(db, { order, orderItemId, userId }) {
  if (!BEFORE_PICKUP.includes(order.order_status)) throw conflict('not_allowed', 'Items can be changed only before pickup')
  const payment = await latestPayment(db, order.order_id)
  if (payment && payment.payment_method !== 'cod' && payment.payment_status !== 'paid') {
    throw conflict('payment_required', 'Wait for the online payment first')
  }
  const item = await lockItem(db, order.order_id, orderItemId)
  if (item.unavailable_at) throw conflict('already_reported', 'This item is already marked not available')

  await db.query('UPDATE order_items SET unavailable_at = now(), unavailable_by = $2 WHERE order_item_id = $1', [item.order_item_id, userId])
  await logChange(db, { orderId: order.order_id, action: 'unavailable', item, userId })
  await notify(db, {
    user_id: order.customer_id,
    order_id: order.order_id,
    type: 'order_status',
    message: `${order.order_number}: ${item.store_name} doesn't have ${item.item_name} ×${item.quantity} right now. Open your order to choose: continue without it, pick something else, or cancel.`,
  })
  await tellOrderTeam(db, order, `${order.order_number}: ${item.item_name} ×${item.quantity} isn't available at ${item.store_name}. Waiting for the customer to choose.`, userId)
}

// Checks the replacement: another active, available item of the same store, not one that is missing in this order
async function readReplacement(db, item, replacement) {
  const itemId = Number(replacement?.item_id)
  const quantity = Number(replacement?.quantity ?? item.quantity)
  if (!Number.isInteger(itemId) || itemId <= 0) throw badRequest('invalid_item', 'Choose the replacement item')
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw badRequest('invalid_quantity', `Quantity must be 1 to ${MAX_QUANTITY}`)
  if (itemId === item.item_id) throw badRequest('invalid_item', 'Choose a different item')
  const { rows } = await db.query(
    `SELECT mi.item_id, mi.name, mi.price, mi.is_active, mi.is_available, mc.restaurant_id
       FROM menu_items mi JOIN menu_categories mc ON mc.menu_category_id = mi.menu_category_id
      WHERE mi.item_id = $1`,
    [itemId],
  )
  const found = rows[0]
  if (!found || found.restaurant_id !== item.restaurant_id) throw badRequest('invalid_item', 'Choose an item from the same store')
  if (!found.is_active || !found.is_available) throw badRequest('invalid_item', 'That item is not available either')
  return { item_id: found.item_id, name: found.name, price: Number(found.price), quantity }
}

// 2. The customer (or staff for them) decides about an item that is not available:
//   action 'remove'    → continue without it (409 last_item when it is the only item: cancel the order instead)
//   action 'replace'   → replacement { item_id, quantity } of the same store
//   action 'available' → it was there after all (staff or the rider only; the item stays as ordered)
// `by` = 'customer' | 'staff' | 'rider', for the messages. Returns { total, refund }.
export async function resolveUnavailable(db, { order, orderItemId, action, replacement, userId, by }) {
  if (!['remove', 'replace', 'available'].includes(action)) throw badRequest('invalid_action', 'Choose remove, replace or available')
  if (!BEFORE_PICKUP.includes(order.order_status)) throw conflict('not_allowed', 'Items can be changed only before pickup')
  const item = await lockItem(db, order.order_id, orderItemId)
  if (!item.unavailable_at) throw conflict('not_unavailable', 'This item was not marked not available')

  const label = `${item.item_name} ×${item.quantity}`
  let summary
  if (action === 'available') {
    await db.query('UPDATE order_items SET unavailable_at = NULL, unavailable_by = NULL WHERE order_item_id = $1', [item.order_item_id])
    await logChange(db, { orderId: order.order_id, action: 'available', item, userId })
    const message = `${order.order_number}: good news, ${item.store_name} has ${label} after all. Your order goes on as you placed it.`
    await notify(db, { user_id: order.customer_id, order_id: order.order_id, type: 'order_status', message })
    await tellOrderTeam(db, order, `${order.order_number}: ${label} is available after all. The order goes on.`, userId)
    return { total: await currentTotal(db, order.order_id), refund: 0 }
  }

  if (action === 'remove') {
    const { rows } = await db.query('SELECT count(*)::int AS n FROM order_items WHERE order_id = $1', [order.order_id])
    if (rows[0].n === 1) throw conflict('last_item', 'This is the only item: cancel the order instead')
    await db.query('DELETE FROM order_items WHERE order_item_id = $1', [item.order_item_id])
    await dropEmptyStores(db, order.order_id)
    await logChange(db, { orderId: order.order_id, action: 'removed', item, userId })
    summary = `continue without ${label}`
  } else {
    const chosen = await readReplacement(db, item, replacement)
    // The replacement comes without choices, so it joins a line of the same item only when that line has none either
    const { rows: same } = await db.query(
      `SELECT order_item_id, unavailable_at FROM order_items oi
        WHERE oi.order_id = $1 AND oi.item_id = $2
          AND NOT EXISTS (SELECT 1 FROM order_item_options x WHERE x.order_item_id = oi.order_item_id)
          FOR UPDATE`,
      [order.order_id, chosen.item_id],
    )
    if (same[0]?.unavailable_at) throw badRequest('invalid_item', 'That item is not available either')
    if (same[0]) {
      // Already in the order: add to it (one row per item and order)
      await db.query('UPDATE order_items SET quantity = quantity + $2 WHERE order_item_id = $1', [same[0].order_item_id, chosen.quantity])
      await db.query('DELETE FROM order_items WHERE order_item_id = $1', [item.order_item_id])
    } else {
      // The old item's choices go with it (the replacement has none)
      await db.query('DELETE FROM order_item_options WHERE order_item_id = $1', [item.order_item_id])
      await db.query(
        `UPDATE order_items SET item_id = $2, item_name = $3, unit_price = $4, quantity = $5, unavailable_at = NULL, unavailable_by = NULL
          WHERE order_item_id = $1`,
        [item.order_item_id, chosen.item_id, chosen.name, chosen.price, chosen.quantity],
      )
    }
    await logChange(db, { orderId: order.order_id, action: 'replaced', item, replacement: chosen, userId })
    summary = `replace ${label} with ${chosen.name} ×${chosen.quantity}`
  }

  const total = await currentTotal(db, order.order_id)
  const payment = await latestPayment(db, order.order_id)
  if (payment?.payment_status === 'paid' && total > Number(payment.kept)) {
    throw conflict('over_paid_amount', `This order was paid online (${formatMoney(payment.kept)}): choose something that keeps the total at or below it, or continue without the item`)
  }
  const refund = await followNewTotal(db, order, total, `Item not available: ${label}`)
  const money = `New total ${formatMoney(total)}.${refund > 0 ? ` ${formatMoney(refund)} will be refunded.` : ''}`

  if (by === 'customer') {
    await tellOrderTeam(db, order, `${order.order_number}: the customer chose to ${summary}. ${money}`, userId)
  } else {
    await notify(db, { user_id: order.customer_id, order_id: order.order_id, type: 'order_status', message: `${order.order_number}: Sonic updated your order: ${summary}. ${money}` })
    await tellOrderTeam(db, order, `${order.order_number}: ${summary} (for the customer). ${money}`, userId)
  }
  return { total, refund }
}
