import { useEffect, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import EmptyState from '@shared/components/EmptyState'
import { getNotifications } from '@api'
import { NotificationList, ReminderList } from './NotificationList'
import { useNotifications } from './NotificationsContext'
import PageSkeleton from '@shared/components/Skeleton'

// Full Notifications page, the same for every role (/customer, /rider, /operator and /admin + /notifications).
// All / Unread filter, reminders on top, the newest 50 notifications. Each row opens its page.
export default function NotificationsPage() {
  const { reminders, unread, latest_id, markAllRead } = useNotifications()
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [items, setItems] = useState(null)

  // Reload when the filter changes or something new arrives / is read
  useEffect(() => {
    getNotifications(onlyUnread).then((list) => setItems(Array.isArray(list) ? list : []))
  }, [onlyUnread, latest_id, unread])

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-h2 font-bold">Notifications</h1>
          <p className="text-small text-sonic-muted">{unread > 0 ? `${unread} unread` : 'All caught up'}</p>
        </div>
        <Button variant="secondary" onClick={markAllRead} disabled={unread === 0}>
          <CheckCheck className="size-5" aria-hidden="true" />
          Mark all as read
        </Button>
      </div>

      {reminders.length > 0 && <ReminderList reminders={reminders} />}

      <div className="flex gap-2" role="group" aria-label="Filter">
        <Chip selected={!onlyUnread} onClick={() => setOnlyUnread(false)}>
          All
        </Chip>
        <Chip selected={onlyUnread} onClick={() => setOnlyUnread(true)}>
          Unread{unread > 0 ? ` (${unread})` : ''}
        </Chip>
      </div>

      {items === null ? (
        <PageSkeleton variant="list" label="Loading…" />
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} title={onlyUnread ? 'No unread notifications' : 'No notifications yet'} text="New orders, deliveries and updates show up here." />
      ) : (
        <section aria-label="Notifications" className="rounded-xl bg-white p-2 shadow-card md:p-3">
          <NotificationList items={items} />
        </section>
      )}
    </div>
  )
}
