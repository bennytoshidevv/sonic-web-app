import { formatMoney, notify, notifyStaff } from '../../utils/notify.js'
import { assignWaitingOrders, endActiveAssignments } from '../dispatch/autoAssign.js'

// Cancels an order before pickup, in the caller's transaction (the order row is already locked):
// status cancelled + history, the delivery is cancelled (the rider's location erased), the rider's assignment ends
// (rider freed, who may then get a to-buy order that is waiting), and a paid online payment gets a pending refund of
// what was not refunded yet (part of it may already be refunded after an item was removed).
// Used by staff rejecting an order and by the customer (while pending, or when the store didn't have an item).
//   byCustomer: who cancelled, for the messages. Returns the updated customer_orders row.
export async function cancelOrder(db, current, { reason, byUserId, byCustomer }) {
  const orderId = current.order_id
  const { rows } = await db.query(
    "UPDATE customer_orders SET order_status = 'cancelled', cancellation_reason = $2 WHERE order_id = $1 RETURNING *",
    [orderId, reason],
  )
  await db.query("INSERT INTO order_status_history (order_id, status, changed_by, remarks) VALUES ($1, 'cancelled', $2, $3)", [
    orderId,
    byUserId,
    reason,
  ])
  // An item still waiting for an answer no longer matters
  await db.query('UPDATE order_items SET unavailable_at = NULL, unavailable_by = NULL WHERE order_id = $1', [orderId])

  if (byCustomer) {
    // Event 3: staff stop working on it
    await notifyStaff(db, { order_id: orderId, type: 'order_status', message: `${current.order_number} was cancelled by the customer.` })
  } else {
    // The customer reads the reason and where to ask about it (the order page shows Sonic's Facebook page and number).
    await notify(db, {
      user_id: current.customer_id,
      order_id: orderId,
      type: 'order_status',
      message: `${current.order_number}: Sonic cancelled your order. Reason: ${reason}. Questions? Open the order to contact Sonic.`,
    })
  }

  const { rows: deliveries } = await db.query(
    // Cancelled: the rider's last location (if any) is erased too (privacy)
    `UPDATE deliveries SET delivery_status = 'cancelled', rider_latitude = NULL, rider_longitude = NULL, rider_location_at = NULL
      WHERE order_id = $1 RETURNING delivery_id`,
    [orderId],
  )
  if (deliveries[0]) {
    const riders = await endActiveAssignments(db, deliveries[0].delivery_id, 'cancelled')
    const by = byCustomer ? 'the customer' : 'Sonic'
    for (const riderId of riders) {
      await notify(db, { user_id: riderId, order_id: orderId, type: 'order_status', message: `${current.order_number} was cancelled by ${by}.` })
    }
    // A freed rider can take a to-buy order that is waiting for a rider.
    if (riders.length) await assignWaitingOrders(db)
  }

  const { rows: refunds } = await db.query(
    `INSERT INTO refunds (payment_id, amount, reason)
     SELECT p.payment_id, p.amount - COALESCE((SELECT sum(r.amount) FROM refunds r WHERE r.payment_id = p.payment_id), 0), $2
       FROM payments p
      WHERE p.order_id = $1 AND p.payment_status = 'paid'
        AND p.amount - COALESCE((SELECT sum(r.amount) FROM refunds r WHERE r.payment_id = p.payment_id), 0) > 0
     RETURNING amount`,
    [orderId, byCustomer ? 'Order cancelled by the customer' : `Order rejected: ${reason}`],
  )
  if (refunds[0] && !byCustomer) {
    await notify(db, { user_id: current.customer_id, order_id: orderId, type: 'payment', message: `${current.order_number}: Your payment of ${formatMoney(refunds[0].amount)} will be refunded.` })
  }
  return rows[0]
}
