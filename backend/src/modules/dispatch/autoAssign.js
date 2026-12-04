import { notify, notifyStaff } from '../../utils/notify.js'
import { orderTypeSql } from '../orders/orders.service.js'
import { freeRiderIfIdle } from '../rider/rider.service.js'

// Rider dispatch shared by the operator routes (manual assign) and the automatic assignment of
// "to buy" orders. Every function takes the transaction client `db`, so its changes are saved
// (or rolled back) together with the change that triggered it.
//
// Why auto-assign only "to buy" orders: no store prepares them in advance. The rider goes to the store,
// orders and pays there with petty cash, so the order should reach a rider as soon as the operator
// has checked it (fake orders). "To pickup" orders are sent to the store by Messenger first and the
// operator assigns the rider by hand when the food is nearly ready.

// A rider can be assigned once the order is confirmed, until it is picked up.
export const ASSIGNABLE = ['confirmed', 'preparing', 'ready_for_pickup']

// Ends the delivery's current assignment(s) and frees each rider again, unless they still carry
// another order they accepted. Returns the riders whose assignment ended.
export async function endActiveAssignments(db, deliveryId, endReason) {
  const { rows } = await db.query(
    `UPDATE delivery_assignments SET ended_at = now(), end_reason = $2
      WHERE delivery_id = $1 AND ended_at IS NULL
      RETURNING rider_id`,
    [deliveryId, endReason],
  )
  for (const { rider_id } of rows) await freeRiderIfIdle(db, rider_id)
  return rows.map((r) => r.rider_id)
}

// The insert used by the manual and the automatic assignment: one delivery per order (created on the
// first assignment, reused when reassigning), the old assignment ends as 'reassigned', the new one waits
// for the rider's answer (response_status 'pending'), and the rider is notified. A rider who loses the order
// to another rider is told too, so they don't ride to the store for nothing.
export async function createAssignment(db, { order, riderId, assignedBy, message }) {
  const { rows } = await db.query(
    `INSERT INTO deliveries (order_id, delivery_status) VALUES ($1, 'assigned')
     ON CONFLICT (order_id) DO UPDATE SET delivery_status = 'assigned'
     RETURNING delivery_id`,
    [order.order_id],
  )
  const deliveryId = rows[0].delivery_id
  const oldRiders = await endActiveAssignments(db, deliveryId, 'reassigned')
  for (const oldRiderId of oldRiders.filter((id) => id !== riderId)) {
    await notify(db, { user_id: oldRiderId, order_id: order.order_id, type: 'rider_assignment', message: `${order.order_number} was moved to another rider.` })
  }
  await db.query('INSERT INTO delivery_assignments (delivery_id, rider_id, assigned_by) VALUES ($1, $2, $3)', [
    deliveryId,
    riderId,
    assignedBy,
  ])
  await notify(db, { user_id: riderId, order_id: order.order_id, type: 'rider_assignment', message })
}

// The rider the system picks for an order:
//   1. active rider, on an open shift, availability 'available'
//   2. no unanswered (pending) dispatch, so nobody gets two new jobs at once
//   3. never a rider who already rejected this order, and none of the riders in $2
//   4. fewest deliveries this shift; on a tie, the one free the longest (their last delivery of the
//      shift finished earliest, or the shift start if they have none yet); then the lowest id.
// FOR UPDATE SKIP LOCKED locks only the chosen rider's row. If another operator is assigning that rider at
// the same moment, this query skips them and takes the next one, so two orders never get the same rider.
const PICK_RIDER = `
  SELECT p.user_id AS rider_id, u.full_name
    FROM rider_profiles p
    JOIN users u        ON u.user_id = p.user_id
    JOIN rider_shifts s ON s.rider_id = p.user_id AND s.status = 'open'
   WHERE u.role = 'rider' AND u.account_status = 'active'
     AND p.availability_status = 'available'
     AND p.user_id <> ALL ($2::int[])
     AND NOT EXISTS (SELECT 1 FROM delivery_assignments a
                      WHERE a.rider_id = p.user_id AND a.ended_at IS NULL AND a.response_status = 'pending')
     AND NOT EXISTS (SELECT 1 FROM delivery_assignments a
                       JOIN deliveries d ON d.delivery_id = a.delivery_id
                      WHERE d.order_id = $1 AND a.rider_id = p.user_id AND a.response_status = 'rejected')
   ORDER BY (SELECT count(*) FROM delivery_earnings e WHERE e.shift_id = s.shift_id),
            COALESCE((SELECT max(d.delivered_at) FROM delivery_earnings e
                        JOIN deliveries d ON d.delivery_id = e.delivery_id
                       WHERE e.shift_id = s.shift_id), s.started_at),
            p.user_id
   LIMIT 1
   FOR UPDATE OF p SKIP LOCKED`

async function pickRider(db, orderId, excludeRiderIds) {
  const skip = [...excludeRiderIds]
  for (;;) {
    const { rows } = await db.query(PICK_RIDER, [orderId, skip])
    if (!rows[0]) return null
    // Checked again in a new statement, which sees work other operators saved a moment ago: if another
    // transaction gave this rider a job just before we locked them, try the next rider instead.
    const { rows: pending } = await db.query(
      "SELECT 1 FROM delivery_assignments WHERE rider_id = $1 AND ended_at IS NULL AND response_status = 'pending'",
      [rows[0].rider_id],
    )
    if (pending.length === 0) return rows[0]
    skip.push(rows[0].rider_id)
  }
}

// Store names of an order for the rider's message, primary store first: "Kusina ni Aling Rosa + Sipocot Pearl".
async function storeNames(db, orderId) {
  const { rows } = await db.query(
    `SELECT string_agg(r.name, ' + ' ORDER BY orr.is_primary DESC, orr.restaurant_id) AS names
       FROM order_restaurants orr JOIN restaurants r ON r.restaurant_id = orr.restaurant_id
      WHERE orr.order_id = $1`,
    [orderId],
  )
  return rows[0].names
}

// Gives a to-buy order to the best free rider (see PICK_RIDER). Does nothing and returns null when the order
// is not a confirmed to-buy order without a rider, or when no rider is free: the order then waits and goes to
// the next rider who becomes free (assignWaitingOrders). Returns { rider_id, full_name } when assigned.
//   assignedBy: the operator who confirmed the order (default: read from the status history).
//   excludeRiderIds: riders not to pick (riders who rejected the order are always left out).
//   notifyIfWaiting: tell staff when no rider is free (only at confirm and after a reject; not every time
//     assignWaitingOrders retries, or staff would get the same message again and again).
//   excludeStaffId: the staff member who did the action (they see it on the page already).
// The order status does not change; a history remark records who was picked.
export async function autoAssignOrder(db, orderId, { assignedBy = null, excludeRiderIds = [], notifyIfWaiting = false, excludeStaffId = null } = {}) {
  const { rows } = await db.query(
    `SELECT o.*, ${orderTypeSql('o')} AS fulfillment_type,
            EXISTS (SELECT 1 FROM deliveries d JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
                     WHERE d.order_id = o.order_id AND a.ended_at IS NULL) AS has_rider,
            -- The confirm step itself: later rows with status 'confirmed' are only remarks
            -- ("Rider auto-assigned", "Sent to ... via Messenger").
            (SELECT h.changed_by FROM order_status_history h
              WHERE h.order_id = o.order_id AND h.status = 'confirmed' AND h.remarks IS NULL
              ORDER BY h.history_id LIMIT 1) AS confirmed_by
       FROM customer_orders o WHERE o.order_id = $1
        FOR UPDATE OF o`,
    [orderId],
  )
  const order = rows[0]
  if (!order || order.fulfillment_type !== 'to_buy' || !ASSIGNABLE.includes(order.order_status) || order.has_rider) return null
  // delivery_assignments.assigned_by can't be empty: the operator who confirmed the order is responsible for it.
  const by = assignedBy ?? order.confirmed_by
  if (!by) return null

  const rider = await pickRider(db, orderId, excludeRiderIds)
  if (!rider) {
    if (notifyIfWaiting) {
      await notifyStaff(db, { order_id: orderId, type: 'rider_assignment', message: `${order.order_number} is waiting for a free rider.`, excludeUserId: excludeStaffId })
    }
    return null
  }

  const stores = await storeNames(db, orderId)
  await createAssignment(db, {
    order,
    riderId: rider.rider_id,
    assignedBy: by,
    message: `New delivery to buy: ${order.order_number} from ${stores} to ${order.dropoff_barangay}. Please accept or reject it.`,
  })
  // changed_by is null ("System" on the staff page) because the system, not a person, chose the rider.
  await db.query('INSERT INTO order_status_history (order_id, status, changed_by, remarks) VALUES ($1, $2, NULL, $3)', [
    orderId,
    order.order_status,
    `Rider auto-assigned: ${rider.full_name}`,
  ])
  return rider
}

// Called when a rider becomes free (shift start, set to available, a delivery done, an order cancelled):
// gives the waiting to-buy orders, oldest first, to free riders. A rider who gets one now has a pending
// dispatch, so each rider receives at most one order. SKIP LOCKED leaves out an order another operator is
// changing right now (it is handled by that operator's own transaction).
// Returns the number of orders assigned.
export async function assignWaitingOrders(db) {
  const { rows } = await db.query(
    `SELECT o.order_id FROM customer_orders o
      WHERE o.order_status IN ('confirmed', 'preparing', 'ready_for_pickup')
        AND ${orderTypeSql('o')} = 'to_buy'
        AND NOT EXISTS (SELECT 1 FROM deliveries d JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
                         WHERE d.order_id = o.order_id AND a.ended_at IS NULL)
      ORDER BY o.placed_at, o.order_id
        FOR UPDATE OF o SKIP LOCKED`,
  )
  let assigned = 0
  for (const { order_id } of rows) {
    if (await autoAssignOrder(db, order_id)) assigned++
  }
  return assigned
}
