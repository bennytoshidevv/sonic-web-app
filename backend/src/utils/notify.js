import { query } from '../db.js'

// In-app notifications (the notifications table): "something happened" messages, shown by the bell and the
// Notifications page. Reminders ("something is still waiting") are NOT saved: see modules/notifications/reminders.js.
// Always pass the transaction client, so the notification is saved (or rolled back) together with the change:
// a change that fails never leaves a notification behind.

// Same wording as ORDER_STATUS_MESSAGES in frontend/src/shared/utils/labels.js.
const ORDER_STATUS_MESSAGES = {
  pending: 'Waiting for the store to confirm your order.',
  confirmed: 'The store confirmed your order.',
  preparing: 'The store is preparing your food.',
  ready_for_pickup: 'Your food is ready. Waiting for the rider to pick it up.',
  picked_up: 'Your rider picked up your order.',
  on_the_way: 'Your rider is on the way to you.',
  delivered: 'Your order was delivered.',
  cancelled: 'This order was cancelled.',
}

export const PAYMENT_METHOD_NAMES = { cod: 'COD', gcash: 'GCash', maya: 'Maya', qr_ph: 'QR Ph', card: 'card' }

// "₱1,250.00", the same format as formatMoney() in frontend/src/shared/utils/format.js
export function formatMoney(amount) {
  return '₱' + Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// "Maria Santos" -> "Maria" (messages stay short)
export function firstName(fullName) {
  return String(fullName ?? '').trim().split(/\s+/)[0]
}

// "Dec 5" in Manila time, for messages about a shift date
export function shortDate(date) {
  return new Date(date).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })
}

export async function notify(db, { user_id, order_id = null, type, message }) {
  await db.query('INSERT INTO notifications (user_id, order_id, type, message) VALUES ($1, $2, $3, $4)', [
    user_id,
    order_id,
    type,
    message,
  ])
}

// Notifies every ACTIVE operator and the admin (one row each), except the staff member who did the action
// (they already know). adminOnly: just the admin, e.g. an operator application, which only the admin approves.
// One INSERT ... SELECT, so it is still a single statement in the caller's transaction.
export async function notifyStaff(db, { order_id = null, type, message, excludeUserId = null, adminOnly = false }) {
  await db.query(
    `INSERT INTO notifications (user_id, order_id, type, message)
     SELECT user_id, $1, $2, $3 FROM users
      WHERE account_status = 'active'
        AND role = ANY($5::user_role[])
        AND user_id IS DISTINCT FROM $4`,
    [order_id, type, message, excludeUserId, adminOnly ? ['admin'] : ['operator', 'admin']],
  )
}

// Tells the customer that their order changed status, e.g. "SSD-20261125-1014: The store confirmed your order."
export function notifyOrderStatus(db, order, status) {
  return notify(db, {
    user_id: order.customer_id,
    order_id: order.order_id,
    type: 'order_status',
    message: `${order.order_number}: ${ORDER_STATUS_MESSAGES[status]}`,
  })
}

// Opening an order (customer tracking page, staff order details, rider delivery details) marks MY unread
// notifications about that order as read. Only mine: user_id comes from the login token.
// Not part of a transaction: it is a side effect of reading the page.
export async function markOrderNotificationsRead(userId, orderId) {
  await query(
    'UPDATE notifications SET is_read = true, read_at = now() WHERE user_id = $1 AND order_id = $2 AND NOT is_read',
    [userId, orderId],
  )
}
