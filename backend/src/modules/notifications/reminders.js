// Reminders: "something is still waiting too long", e.g. "3 orders pending for more than 5 minutes".
//
// They are CALCULATED by the queries below every time they are read, never saved. Why:
//   - They disappear by themselves as soon as the problem is fixed (confirm the order → the reminder is gone),
//     so nobody has to delete or "mark them done".
//   - No scheduler, cron job or timer is needed. On Cloud Run the server may sleep between requests,
//     so a timer inside the server would not run reliably.
//   - It follows the project rule "store facts, calculate everything else" (like totals and balances).
//
// Each reminder: { key, level: 'warning' | 'urgent', message, count, link }.
// The time limits are here at the top, easy to change for the demo.

import { query } from '../../db.js'
import { audit } from '../../utils/audit.js'

export const REMINDER_LIMITS = {
  pendingMinutes: 5, // a COD order nobody confirmed
  pendingUrgentMinutes: 10, // ... becomes urgent
  noRiderMinutes: 5, // a confirmed order without a rider
  unansweredDispatchMinutes: 3, // a rider who doesn't accept or reject
  stuckDeliveryMinutes: 20, // an accepted delivery whose status hasn't moved
  unansweredItemMinutes: 5, // an item the store didn't have, the customer hasn't chosen: call them
  endOfServiceTime: '20:30', // after this (Manila time) a rider still on shift is reminded to end it
  rateWithinDays: 3, // delivered orders the customer may still rate
}

const plural = (n, one, many) => (n === 1 ? one : many)

// Staff pages: /operator/... for operators, /admin/... for the admin (same pages, see frontend routes)
const staffBase = (role) => (role === 'admin' ? '/admin' : '/operator')
const liveOrdersPath = (role) => (role === 'admin' ? '/admin/live-orders' : '/operator')

// One link for a list of orders: the order itself when there is only one, else the given list page
function orderOrList(rows, orderPath, listPath) {
  return rows.length === 1 ? orderPath(rows[0].order_id) : listPath
}

async function staffReminders(user) {
  const L = REMINDER_LIMITS
  const base = staffBase(user.role)
  const orderPath = (id) => `${base}/orders/${id}`
  const [pending, paidPending, noRider, unanswered, notSent, unsettled, applications, refunds, feeRequests, itemWaiting] = await Promise.all([
    // COD orders nobody confirmed yet. Unpaid online orders are left out: they wait for the customer, not staff.
    query(
      `SELECT o.order_id, o.placed_at < now() - make_interval(mins => $2) AS urgent
         FROM customer_orders o
         JOIN LATERAL (SELECT payment_method FROM payments p WHERE p.order_id = o.order_id ORDER BY payment_id DESC LIMIT 1) p ON true
        WHERE o.order_status = 'pending' AND p.payment_method = 'cod' AND o.placed_at < now() - make_interval(mins => $1)
        ORDER BY o.placed_at`,
      [L.pendingMinutes, L.pendingUrgentMinutes],
    ),
    // Paid online but still pending: the customer paid, staff can confirm right away.
    query(
      `SELECT o.order_id, o.placed_at < now() - make_interval(mins => $1) AS urgent
         FROM customer_orders o
         JOIN LATERAL (SELECT payment_method, payment_status FROM payments p WHERE p.order_id = o.order_id ORDER BY payment_id DESC LIMIT 1) p ON true
        WHERE o.order_status = 'pending' AND p.payment_method <> 'cod' AND p.payment_status = 'paid'
        ORDER BY o.placed_at`,
      [L.pendingUrgentMinutes],
    ),
    // Confirmed (until picked up) with no current rider, counted from the confirm step
    query(
      `SELECT o.order_id FROM customer_orders o
        WHERE o.order_status IN ('confirmed', 'preparing', 'ready_for_pickup')
          AND NOT EXISTS (SELECT 1 FROM deliveries d JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
                           WHERE d.order_id = o.order_id AND a.ended_at IS NULL)
          AND (SELECT min(h.changed_at) FROM order_status_history h
                WHERE h.order_id = o.order_id AND h.status = 'confirmed') < now() - make_interval(mins => $1)
        ORDER BY o.placed_at`,
      [L.noRiderMinutes],
    ),
    // Dispatches the rider hasn't answered
    query(
      `SELECT d.order_id FROM delivery_assignments a JOIN deliveries d ON d.delivery_id = a.delivery_id
        WHERE a.ended_at IS NULL AND a.response_status = 'pending' AND a.assigned_at < now() - make_interval(mins => $1)
        ORDER BY a.assigned_at`,
      [L.unansweredDispatchMinutes],
    ),
    // To-pickup orders not sent to every to-pickup store yet (Messenger)
    query(
      `SELECT DISTINCT o.order_id, o.placed_at FROM customer_orders o
         JOIN order_restaurants orr ON orr.order_id = o.order_id
        WHERE o.order_status IN ('confirmed', 'preparing', 'ready_for_pickup')
          AND orr.fulfillment_type = 'to_pickup' AND orr.sent_to_store_at IS NULL
        ORDER BY o.placed_at`,
    ),
    // Closed shifts nobody settled yet
    query(
      `SELECT s.shift_id FROM rider_shifts s
        WHERE s.status = 'closed' AND NOT EXISTS (SELECT 1 FROM shift_settlements x WHERE x.shift_id = s.shift_id)`,
    ),
    // New applications: inactive accounts nobody has acted on yet (no audit row about them). Rejected
    // applications stay inactive (team decision) but have an audit row, so they don't keep reminding.
    // Operators only see rider applications; the admin also sees operator applications.
    query(
      `SELECT u.user_id FROM users u
        WHERE u.account_status = 'inactive' AND u.role = ANY($1::user_role[])
          AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.target_entity = 'users' AND a.target_id = u.user_id)`,
      [user.role === 'admin' ? ['rider', 'operator'] : ['rider']],
    ),
    // Refunds still to be paid back
    query(
      `SELECT p.order_id FROM refunds r JOIN payments p ON p.payment_id = r.payment_id
        WHERE r.refund_status = 'pending' ORDER BY r.created_at`,
    ),
    // Places customers saved that are not on the list: they can't order until staff set the fee (one row per place)
    query(
      `SELECT 1 FROM customer_addresses a JOIN users u ON u.user_id = a.user_id
        WHERE a.barangay_id IS NULL AND a.is_active AND u.account_status = 'active'
        GROUP BY lower(trim(a.other_barangay)), lower(trim(a.other_city))`,
    ),
    // An item the store didn't have and the customer hasn't chosen yet: staff call them and choose for them
    query(
      `SELECT DISTINCT o.order_id, o.placed_at FROM customer_orders o JOIN order_items oi ON oi.order_id = o.order_id
        WHERE oi.unavailable_at < now() - make_interval(mins => $1)
          AND o.order_status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup')
        ORDER BY o.placed_at`,
      [L.unansweredItemMinutes],
    ),
  ])

  const reminders = []
  const add = (key, rows, level, message, link) => {
    if (rows.length) reminders.push({ key, level, message, count: rows.length, link })
  }
  const n = (rows) => rows.length
  add(
    'pending_orders',
    pending.rows,
    pending.rows.some((r) => r.urgent) ? 'urgent' : 'warning',
    `${n(pending.rows)} ${plural(n(pending.rows), 'order', 'orders')} pending for more than ${L.pendingMinutes} minutes`,
    orderOrList(pending.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'paid_pending',
    paidPending.rows,
    paidPending.rows.some((r) => r.urgent) ? 'urgent' : 'warning',
    `${n(paidPending.rows)} paid online ${plural(n(paidPending.rows), 'order', 'orders')} waiting to be confirmed`,
    orderOrList(paidPending.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'item_unavailable',
    itemWaiting.rows,
    'urgent',
    `${n(itemWaiting.rows)} ${plural(n(itemWaiting.rows), "customer hasn't", "customers haven't")} answered about an item the store didn't have for more than ${L.unansweredItemMinutes} minutes: call and choose for them`,
    orderOrList(itemWaiting.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'no_rider',
    noRider.rows,
    'warning',
    `${n(noRider.rows)} confirmed ${plural(n(noRider.rows), 'order has', 'orders have')} no rider for more than ${L.noRiderMinutes} minutes`,
    orderOrList(noRider.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'unanswered_dispatch',
    unanswered.rows,
    'warning',
    `${n(unanswered.rows)} rider ${plural(n(unanswered.rows), 'dispatch', 'dispatches')} not answered for more than ${L.unansweredDispatchMinutes} minutes`,
    orderOrList(unanswered.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'not_sent_to_store',
    notSent.rows,
    'warning',
    `${n(notSent.rows)} to-pickup ${plural(n(notSent.rows), 'order', 'orders')} not sent to the store yet`,
    orderOrList(notSent.rows, orderPath, liveOrdersPath(user.role)),
  )
  add(
    'unsettled_shifts',
    unsettled.rows,
    'warning',
    `${n(unsettled.rows)} closed ${plural(n(unsettled.rows), 'shift', 'shifts')} not settled yet`,
    `${base}/settlements`,
  )
  add(
    'applications',
    applications.rows,
    'warning',
    `${n(applications.rows)} ${plural(n(applications.rows), 'application', 'applications')} waiting for approval`,
    `${base}/users`,
  )
  add(
    'fee_requests',
    feeRequests.rows,
    'warning',
    `${n(feeRequests.rows)} ${plural(n(feeRequests.rows), 'place is', 'places are')} waiting for a delivery fee`,
    liveOrdersPath(user.role),
  )
  // There is no refunds page yet, so the link opens the order (one refund) or Live orders.
  add(
    'pending_refunds',
    refunds.rows,
    'warning',
    `${n(refunds.rows)} ${plural(n(refunds.rows), 'refund', 'refunds')} to pay back`,
    orderOrList(refunds.rows, orderPath, liveOrdersPath(user.role)),
  )
  return reminders
}

async function riderReminders(user) {
  const L = REMINDER_LIMITS
  const [dispatches, stuck, shift] = await Promise.all([
    query(
      `SELECT d.order_id FROM delivery_assignments a JOIN deliveries d ON d.delivery_id = a.delivery_id
        WHERE a.rider_id = $1 AND a.ended_at IS NULL AND a.response_status = 'pending'`,
      [user.user_id],
    ),
    // Accepted, not delivered, and the order's last status change is older than the limit
    query(
      `SELECT d.order_id FROM delivery_assignments a JOIN deliveries d ON d.delivery_id = a.delivery_id
        WHERE a.rider_id = $1 AND a.ended_at IS NULL AND a.response_status = 'accepted'
          AND (SELECT max(h.changed_at) FROM order_status_history h WHERE h.order_id = d.order_id) < now() - make_interval(mins => $2)`,
      [user.user_id, L.stuckDeliveryMinutes],
    ),
    // My open shift, my availability, whether I carry an accepted delivery, and whether service hours are over
    query(
      `SELECT p.availability_status,
              EXISTS (SELECT 1 FROM delivery_assignments a
                       WHERE a.rider_id = s.rider_id AND a.ended_at IS NULL AND a.response_status = 'accepted') AS has_delivery,
              localtime >= $2::time AS after_hours
         FROM rider_shifts s JOIN rider_profiles p ON p.user_id = s.rider_id
        WHERE s.rider_id = $1 AND s.status = 'open'`,
      [user.user_id, L.endOfServiceTime],
    ),
  ])
  const reminders = []
  if (dispatches.rows.length) {
    reminders.push({
      key: 'answer_dispatch',
      level: 'urgent',
      message: dispatches.rows.length === 1 ? 'A new delivery is waiting for your answer' : `${dispatches.rows.length} new deliveries are waiting for your answer`,
      count: dispatches.rows.length,
      link: '/rider/deliveries',
    })
  }
  if (stuck.rows.length) {
    reminders.push({
      key: 'stuck_delivery',
      level: 'warning',
      message: `Your delivery has not moved for more than ${L.stuckDeliveryMinutes} minutes. Update its status`,
      count: stuck.rows.length,
      link: `/rider/deliveries/${stuck.rows[0].order_id}`,
    })
  }
  const open = shift.rows[0]
  if (open && open.availability_status === 'offline' && !open.has_delivery) {
    reminders.push({
      key: 'offline_on_shift',
      level: 'warning',
      message: 'Your shift is open but you are offline, so you get no deliveries',
      count: 1,
      link: '/rider',
    })
  }
  if (open?.after_hours) {
    reminders.push({
      key: 'end_shift',
      level: 'warning',
      message: 'Remember to end your shift and return the petty cash',
      count: 1,
      link: '/rider',
    })
  }
  return reminders
}

// My newest delivered order of the last few days without any review (at most one reminder).
// "Not now" (ignoreReminder) saves a skip_rating audit row: every order delivered BEFORE that tap is no longer
// reminded, so an older unrated order doesn't pop up in its place. A later delivery reminds again.
// The customer can still rate those orders from their order page.
function unratedOrder(userId) {
  return query(
    `SELECT o.order_id, o.order_number FROM customer_orders o JOIN deliveries d ON d.order_id = o.order_id
      WHERE o.customer_id = $1 AND o.order_status = 'delivered' AND d.delivered_at > now() - make_interval(days => $2)
        AND NOT EXISTS (SELECT 1 FROM restaurant_reviews r WHERE r.order_id = o.order_id)
        AND NOT EXISTS (SELECT 1 FROM rider_reviews r WHERE r.order_id = o.order_id)
        AND NOT EXISTS (SELECT 1 FROM audit_logs l WHERE l.user_id = $1 AND l.action = 'skip_rating' AND l.created_at >= d.delivered_at)
      ORDER BY d.delivered_at DESC LIMIT 1`,
    [userId, REMINDER_LIMITS.rateWithinDays],
  )
}

// "Not now" on a reminder. Only the customer's rating reminder can be ignored: the others (pay now, staff and rider
// reminders) are work that must be done. Returns false when there is nothing to ignore.
export async function ignoreReminder(user, key) {
  if (user.role !== 'customer' || key !== 'rate_order') return null
  const { rows } = await unratedOrder(user.user_id)
  if (!rows[0]) return false
  await audit({ query }, { user_id: user.user_id, action: 'skip_rating', target_entity: 'customer_orders', target_id: rows[0].order_id })
  return true
}

async function customerReminders(user) {
  const [unpaid, unrated] = await Promise.all([
    // My online orders that are still unpaid (and not cancelled)
    query(
      `SELECT o.order_id FROM customer_orders o
         JOIN LATERAL (SELECT payment_method, payment_status FROM payments p WHERE p.order_id = o.order_id ORDER BY payment_id DESC LIMIT 1) p ON true
        WHERE o.customer_id = $1 AND o.order_status <> 'cancelled' AND p.payment_method <> 'cod' AND p.payment_status = 'pending'
        ORDER BY o.placed_at DESC`,
      [user.user_id],
    ),
    unratedOrder(user.user_id),
  ])
  const reminders = []
  if (unpaid.rows.length) {
    reminders.push({
      key: 'pay_now',
      level: 'urgent',
      message: unpaid.rows.length === 1 ? 'Your online order is not paid yet. Pay now' : `${unpaid.rows.length} online orders are not paid yet. Pay now`,
      count: unpaid.rows.length,
      link: orderOrList(unpaid.rows, (id) => `/customer/orders/${id}`, '/customer/orders'),
    })
  }
  if (unrated.rows[0]) {
    reminders.push({
      key: 'rate_order',
      level: 'warning',
      message: `How was ${unrated.rows[0].order_number}? Rate your order and rider`,
      count: 1,
      link: `/customer/orders/${unrated.rows[0].order_id}/rate`,
      ignorable: true, // the customer may tap "Not now" (ignoreReminder)
    })
  }
  return reminders
}

// The reminders for the logged-in user's role
export function remindersFor(user) {
  if (user.role === 'operator' || user.role === 'admin') return staffReminders(user)
  if (user.role === 'rider') return riderReminders(user)
  return customerReminders(user)
}

// ---------- Links for saved notifications ----------
// Calculated from the type, the reader's role and the order (never stored), so they follow the frontend routes.
// riderOwnsOrder: whether the rider still has (or completed) the delivery; a rider whose order was moved or
// cancelled can't open its details page any more, so they go to their deliveries list instead.
export function notificationLink(role, n) {
  if (role === 'customer') return n.order_id ? `/customer/orders/${n.order_id}` : '/customer'
  if (role === 'rider') {
    if (n.order_id) return n.rider_owns_order ? `/rider/deliveries/${n.order_id}` : '/rider/deliveries'
    if (n.type === 'petty_cash' || n.type === 'savings') return '/rider/wallet'
    if (n.type === 'settlement') return '/rider/history'
    return '/rider'
  }
  const base = staffBase(role)
  if (n.order_id) return `${base}/orders/${n.order_id}`
  if (n.type === 'shift') return `${base}/settlements`
  if (n.type === 'application') return `${base}/users`
  return role === 'admin' ? '/admin' : '/operator'
}
