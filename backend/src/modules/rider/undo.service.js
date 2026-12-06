import { conflict } from '../../middleware/errors.js'

// Undo: stepping an order back one status after a misclick (rider: picked up / on the way / delivered;
// staff: preparing / ready / delivered). Used by the rider routes and the staff routes, always inside
// their transaction, with the order row already locked (FOR UPDATE).
// The undo is written to order_status_history like any other change ("Undo: ..." in remarks), so the
// history still shows what happened.

// Names of the steps for the history remark ("Undo: Delivered"), the same as ORDER_STATUS_LABELS in
// frontend/src/shared/utils/labels.js.
export const STEP_NAMES = {
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for Pickup',
  picked_up: 'Picked Up',
  on_the_way: 'On the Way',
  delivered: 'Delivered',
}

export async function addUndoHistory(db, orderId, status, undoneStatus, changedBy) {
  await db.query('INSERT INTO order_status_history (order_id, status, changed_by, remarks) VALUES ($1, $2, $3, $4)', [
    orderId,
    status,
    changedBy,
    `Undo: ${STEP_NAMES[undoneStatus]}`,
  ])
}

// The status the order had before the rider picked it up: confirmed, preparing or ready_for_pickup
// (a to-buy order is picked up straight from confirmed, a to-pickup one from ready_for_pickup).
async function statusBeforePickup(db, orderId) {
  const { rows } = await db.query(
    `SELECT status FROM order_status_history
      WHERE order_id = $1 AND status IN ('confirmed', 'preparing', 'ready_for_pickup')
      ORDER BY changed_at DESC, history_id DESC LIMIT 1`,
    [orderId],
  )
  return rows[0]?.status ?? 'confirmed'
}

// Rider steps before delivered: on_the_way → picked_up, picked_up → back to before pickup.
// Returns the status the order goes back to.
export async function undoRiderStep(db, order) {
  const previous = order.order_status === 'on_the_way' ? 'picked_up' : await statusBeforePickup(db, order.order_id)
  await db.query(
    `UPDATE deliveries SET delivery_status = $2::delivery_status,
            picked_up_at = CASE WHEN $2::delivery_status = 'assigned' THEN NULL ELSE picked_up_at END
      WHERE order_id = $1`,
    [order.order_id, previous === 'picked_up' ? 'picked_up' : 'assigned'],
  )
  return previous
}

// Delivered → on_the_way. Puts back everything "Delivered" did (rider.routes.js, advance):
//   the rider's pay snapshot and per-delivery deductions (and a savings deposit, if one was made) are removed,
//   a COD payment is unpaid again (the rider hasn't really collected the cash), the assignment is current again,
//   and the rider is busy again.
// Allowed only while the customer hasn't confirmed they received it, and while the rider's shift is still open:
// a closed shift may already be settled (the cash handed over), so its numbers must not change any more.
// riderId: when the rider undoes it, it must be their own delivery. Returns the rider's user id.
export async function reopenDelivery(db, order, { riderId = null } = {}) {
  if (order.received_at) {
    throw conflict('already_received', 'The customer already confirmed they received this order')
  }
  const { rows } = await db.query(
    `SELECT d.delivery_id, a.assignment_id, a.rider_id, e.earning_id, s.status AS shift_status
       FROM deliveries d
       JOIN delivery_assignments a ON a.delivery_id = d.delivery_id AND a.end_reason = 'completed'
       JOIN delivery_earnings e ON e.delivery_id = d.delivery_id
       JOIN rider_shifts s ON s.shift_id = e.shift_id
      WHERE d.order_id = $1
      ORDER BY a.assignment_id DESC
      LIMIT 1
        FOR UPDATE OF d, a`,
    [order.order_id],
  )
  const done = rows[0]
  if (!done || (riderId && done.rider_id !== riderId)) throw conflict('not_allowed', 'This delivery is not yours to undo')
  if (done.shift_status !== 'open') {
    throw conflict('shift_closed', "The rider's shift has ended, so this delivery is already counted in their settlement")
  }

  await db.query(
    `DELETE FROM rider_savings_entries
      WHERE applied_deduction_id IN (SELECT applied_deduction_id FROM applied_deductions WHERE earning_id = $1)`,
    [done.earning_id],
  )
  await db.query('DELETE FROM applied_deductions WHERE earning_id = $1', [done.earning_id])
  await db.query('DELETE FROM delivery_earnings WHERE earning_id = $1', [done.earning_id])
  await db.query("UPDATE deliveries SET delivery_status = 'on_the_way', delivered_at = NULL WHERE delivery_id = $1", [
    done.delivery_id,
  ])
  await db.query('UPDATE delivery_assignments SET ended_at = NULL, end_reason = NULL WHERE assignment_id = $1', [
    done.assignment_id,
  ])
  await db.query(
    `UPDATE payments SET payment_status = 'pending', paid_at = NULL
      WHERE payment_id = (SELECT payment_id FROM payments WHERE order_id = $1 ORDER BY payment_id DESC LIMIT 1)
        AND payment_method = 'cod' AND payment_status = 'paid'`,
    [order.order_id],
  )
  // An available rider carries this order again. A rider who went offline meanwhile stays offline.
  await db.query(
    "UPDATE rider_profiles SET availability_status = 'busy' WHERE user_id = $1 AND availability_status = 'available'",
    [done.rider_id],
  )
  return done.rider_id
}
