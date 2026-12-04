import { ReminderList } from './NotificationList'
import { useNotifications } from './NotificationsContext'

// Small banner at the top of the operator Live Orders page and the rider Dashboard:
// "2 orders pending for more than 5 minutes – View". Shows nothing when all is well.
// The reminders come from the same 15-second poll as the bell, so they disappear by themselves once fixed.
export default function ReminderBanner() {
  const { reminders } = useNotifications()
  if (reminders.length === 0) return null
  return (
    <section aria-label="Reminders">
      <ReminderList reminders={reminders} />
    </section>
  )
}
