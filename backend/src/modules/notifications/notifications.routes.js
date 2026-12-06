import { Router } from 'express'
import { query } from '../../db.js'
import { requireAuth } from '../../middleware/auth.js'
import { badRequest, notFound } from '../../middleware/errors.js'
import { toId } from '../../utils/validate.js'
import { ignoreReminder, notificationLink, remindersFor } from './reminders.js'

// My notifications: list, count unread, mark as read. Mounted at /api/notifications.
// The rows are created by utils/notify.js in the same transaction as the change (see the event table in README.md).
// Reminders (reminders.js) are calculated on every read and never saved.
// Any logged-in role may use these routes, but only for their own notifications: the user id always comes
// from the login token, and someone else's notification answers 404 (as if it did not exist).

const router = Router()
router.use(requireAuth)

// Old notifications are rarely read, so only the newest ones are sent.
const LIST_LIMIT = 50

// GET /api/notifications?unread=true -> my newest notifications (at most 50), newest first
//   each: { notification_id, order_id, order_number, type, message, is_read, created_at, read_at, link }
//   link = the page to open (calculated from the type, my role and the order, see reminders.js)
// LEFT JOIN because a notification may have no order (order_id is optional).
router.get('/', async (req, res) => {
  const { unread } = req.query
  if (unread !== undefined && unread !== 'true' && unread !== 'false') throw badRequest('invalid', 'unread must be true or false')
  const { rows } = await query(
    `SELECT n.notification_id, n.order_id, o.order_number, n.type, n.message, n.is_read, n.created_at, n.read_at,
            EXISTS (SELECT 1 FROM deliveries d JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
                     WHERE d.order_id = n.order_id AND a.rider_id = n.user_id
                       AND (a.ended_at IS NULL OR a.end_reason = 'completed')) AS rider_owns_order
       FROM notifications n
       LEFT JOIN customer_orders o ON o.order_id = n.order_id
      WHERE n.user_id = $1 AND ($2 = false OR n.is_read = false)
      ORDER BY n.created_at DESC, n.notification_id DESC
      LIMIT $3`,
    [req.user.user_id, unread === 'true', LIST_LIMIT],
  )
  res.json(rows.map(({ rider_owns_order, ...n }) => ({ ...n, link: notificationLink(req.user.role, { ...n, rider_owns_order }) })))
})

// GET /api/notifications/reminders -> [{ key, level: warning|urgent, message, count, link }] for my role
router.get('/reminders', async (req, res) => {
  res.json(await remindersFor(req.user))
})

// POST /api/notifications/reminders/:key/ignore -> { ok }   ("Not now" on a reminder)
// Only the customer's "rate your order" reminder (key rate_order) can be ignored: 400 not_ignorable for the others.
// Nothing left to ignore (already rated or ignored) is still { ok: true }, so a double tap is harmless.
router.post('/reminders/:key/ignore', async (req, res) => {
  const result = await ignoreReminder(req.user, req.params.key)
  if (result === null) throw badRequest('not_ignorable', 'This reminder goes away once it is done')
  res.json({ ok: true })
})

// The numbers on the menu badges: how many orders are on my plate right now, and how many of them wait for me.
//   operator / admin -> "Live orders": every order not delivered or cancelled (the Active filter of Live Orders);
//                       needs_action = the pending ones (waiting to be confirmed)
//   rider            -> "Deliveries": my current assignments (both tabs of the Deliveries page);
//                       needs_action = new dispatches I haven't accepted or rejected yet
//   customer         -> null (no badge)
// Counted on every read like the reminders, so the badge can never disagree with the page.
async function orderCountsFor(user) {
  if (user.role === 'operator' || user.role === 'admin') {
    const { rows } = await query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE order_status = 'pending')::int AS needs_action
         FROM customer_orders WHERE order_status NOT IN ('delivered', 'cancelled')`,
    )
    return rows[0]
  }
  if (user.role === 'rider') {
    const { rows } = await query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE response_status = 'pending')::int AS needs_action
         FROM delivery_assignments WHERE rider_id = $1 AND ended_at IS NULL`,
      [user.user_id],
    )
    return rows[0]
  }
  return null
}

// GET /api/notifications/summary -> { unread, latest_id, reminders, order_counts }
// Everything the bell and the menu badges need in ONE request, so each page polls once. latest_id (my newest
// notification) lets the page see that something new arrived and show it as a toast.
// order_counts: { total, needs_action } for staff and riders, null for customers (see orderCountsFor).
router.get('/summary', async (req, res) => {
  const [counts, reminders, orderCounts] = await Promise.all([
    query(
      'SELECT count(*) FILTER (WHERE NOT is_read)::int AS unread, max(notification_id) AS latest_id FROM notifications WHERE user_id = $1',
      [req.user.user_id],
    ),
    remindersFor(req.user),
    orderCountsFor(req.user),
  ])
  res.json({ unread: counts.rows[0].unread, latest_id: counts.rows[0].latest_id ?? 0, reminders, order_counts: orderCounts })
})

// GET /api/notifications/unread-count -> { count }
// Counted when read, never stored, so it can't disagree with the list. It counts all unread ones, not only the newest 50.
router.get('/unread-count', async (req, res) => {
  const { rows } = await query('SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND NOT is_read', [
    req.user.user_id,
  ])
  res.json({ count: rows[0].count })
})

// PUT /api/notifications/read-all -> { ok, updated } (how many were still unread)
router.put('/read-all', async (req, res) => {
  const { rowCount } = await query('UPDATE notifications SET is_read = true, read_at = now() WHERE user_id = $1 AND NOT is_read', [
    req.user.user_id,
  ])
  res.json({ ok: true, updated: rowCount })
})

// PUT /api/notifications/:id/read -> { ok }
// Safe to repeat: COALESCE keeps the time it was FIRST read.
router.put('/:id/read', async (req, res) => {
  const { rowCount } = await query(
    'UPDATE notifications SET is_read = true, read_at = COALESCE(read_at, now()) WHERE notification_id = $1 AND user_id = $2',
    [toId(req.params.id, 'notification id'), req.user.user_id],
  )
  if (rowCount === 0) throw notFound('not_found', 'Notification not found')
  res.json({ ok: true })
})

export default router
