import { useAuth } from '@shared/auth/AuthContext'
import { useNotifications } from './NotificationsContext'

// The number on a menu item: how many orders are on my plate right now.
//   operator / admin -> next to "Live orders": orders not delivered or cancelled yet
//   rider            -> next to "Deliveries": my current deliveries (new dispatches + in transit)
// Yellow when something waits for me (a pending order to confirm, a dispatch to accept), calm otherwise.
// No badge when the count is 0. The numbers come from the summary NotificationsContext already polls every 15 s
// (order_counts), so the badge needs no request of its own.
//   tone: 'dark' on the staff sidebar (sonic-ink), 'light' on the rider's white bars
//   corner: true = small dot-badge on the corner of an icon (rider bottom navigation)
export default function OrderCountBadge({ tone = 'light', corner = false }) {
  const { user } = useAuth()
  const { order_counts: counts } = useNotifications()
  if (!counts || counts.total === 0) return null

  const waiting = counts.needs_action > 0
  const label =
    user?.role === 'rider'
      ? `${counts.total} ${counts.total === 1 ? 'delivery' : 'deliveries'}${waiting ? `, ${counts.needs_action} new` : ''}`
      : `${counts.total} live ${counts.total === 1 ? 'order' : 'orders'}${waiting ? `, ${counts.needs_action} waiting to be confirmed` : ''}`

  const colors = waiting
    ? 'bg-sonic-bolt text-sonic-ink' // yellow background with dark text (DESIGN.md: never yellow text)
    : tone === 'dark'
      ? 'bg-white/15 text-white'
      : 'bg-sonic-blue text-white'
  const place = corner ? 'absolute -top-1.5 -right-2.5 ring-2 ring-white' : 'ml-auto'

  return (
    <span
      title={label}
      className={`${place} ${colors} inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 font-display text-caption font-bold`}
    >
      <span aria-hidden="true">{counts.total > 99 ? '99+' : counts.total}</span>
      <span className="sr-only">({label})</span>
    </span>
  )
}
