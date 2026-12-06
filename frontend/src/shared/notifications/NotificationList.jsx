import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  Bell,
  Bike,
  ChevronRight,
  Clock,
  CreditCard,
  MessageCircle,
  Package,
  Percent,
  PiggyBank,
  ShoppingBag,
  Star,
  UserPlus,
  Wallet,
} from 'lucide-react'
import { formatTimeAgo } from '@shared/utils/format'
import { useNotifications } from './NotificationsContext'

// One icon per notification type (notification_type in the database)
const TYPE_ICONS = {
  order_status: Package,
  rider_assignment: Bike,
  payment: CreditCard,
  new_order: ShoppingBag,
  review: Star,
  shift: Clock,
  petty_cash: Wallet,
  settlement: Banknote,
  savings: PiggyBank,
  application: UserPlus,
  account: BadgeCheck,
  rates: Percent,
  store: MessageCircle,
}

// Saved notifications, newest first. Unread ones have a blue background and a dot.
// Tapping one marks it as read and opens its page (the link comes from the API).
export function NotificationList({ items, onOpen }) {
  const navigate = useNavigate()
  const { markRead } = useNotifications()

  async function open(n) {
    markRead(n) // not awaited: the page opens right away
    onOpen?.()
    navigate(n.link)
  }

  return (
    <ul className="flex flex-col gap-1">
      {items.map((n) => {
        const Icon = TYPE_ICONS[n.type] ?? Bell
        return (
          <li key={n.notification_id}>
            <button
              type="button"
              onClick={() => open(n)}
              className={`flex w-full items-start gap-3 rounded-lg p-3 text-left transition hover:bg-sonic-bg focus-visible:outline-2 focus-visible:outline-sonic-blue ${
                n.is_read ? '' : 'bg-sonic-blue-50'
              }`}
            >
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full ${n.is_read ? 'bg-sonic-bg text-sonic-muted' : 'bg-white text-sonic-blue'}`}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-small break-words ${n.is_read ? 'text-sonic-ink' : 'font-semibold text-sonic-ink'}`}>{n.message}</span>
                <span className="mt-0.5 block text-caption text-sonic-muted">{formatTimeAgo(n.created_at)}</span>
              </span>
              {!n.is_read && (
                <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-sonic-blue">
                  <span className="sr-only">Unread</span>
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// Calculated reminders ("2 orders pending for more than 5 minutes"). They disappear once fixed.
// An ignorable one (the customer's "rate your order") also has a "Not now" button that hides it.
export function ReminderList({ reminders, onOpen }) {
  const { ignoreReminder } = useNotifications()
  return (
    <ul className="flex flex-col gap-2">
      {reminders.map((r) => {
        const urgent = r.level === 'urgent'
        const Icon = urgent ? AlertTriangle : Clock
        return (
          <li key={r.key} className="flex items-stretch gap-1.5">
            <Link
              to={r.link}
              onClick={onOpen}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg p-3 text-small font-medium transition focus-visible:outline-2 focus-visible:outline-sonic-blue ${
                urgent ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-amber-500/10 text-amber-700 hover:bg-amber-500/20'
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{r.message}</span>
              <span className="flex shrink-0 items-center font-display font-semibold">
                View
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </Link>
            {r.ignorable && (
              <button
                type="button"
                onClick={() => ignoreReminder(r.key)}
                aria-label={`Not now: ${r.message}`}
                className="flex shrink-0 items-center rounded-lg bg-sonic-bg px-3 font-display text-small font-semibold text-sonic-muted transition hover:bg-sonic-border hover:text-sonic-ink focus-visible:outline-2 focus-visible:outline-sonic-blue"
              >
                Not now
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
