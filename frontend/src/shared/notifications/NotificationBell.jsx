import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, Volume2, VolumeX } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import { useAuth } from '@shared/auth/AuthContext'
import { getNotifications } from '@api'
import { NotificationList, ReminderList } from './NotificationList'
import { useNotifications } from './NotificationsContext'
import PageSkeleton from '@shared/components/Skeleton'

const PANEL_SIZE = 8 // newest notifications in the panel; the rest are on the Notifications page

// The panel: reminders first, then the newest notifications, "Mark all as read" and a link to the full page.
// Riders and staff also get the sound on/off switch.
// The panel has its own height limit: the reminders (top) and the buttons (bottom) stay in place, and only the
// notification list in the middle scrolls, so "Mark all as read" and "See all" are always visible.
function NotificationPanel({ onClose }) {
  const { user } = useAuth()
  const { reminders, unread, latest_id, markAllRead, soundOn, setSoundOn } = useNotifications()
  const [items, setItems] = useState(null)

  // Load when the panel opens, and again when something new arrives or is read
  useEffect(() => {
    getNotifications().then((list) => setItems(Array.isArray(list) ? list.slice(0, PANEL_SIZE) : []))
  }, [latest_id, unread])

  return (
    <div className="flex max-h-[62vh] flex-col gap-3">
      {/* Top, fixed: the reminders (many → they scroll inside their own box) */}
      {reminders.length > 0 && (
        <div className="max-h-[24vh] shrink-0 overflow-y-auto">
          <ReminderList reminders={reminders} onOpen={onClose} />
        </div>
      )}

      {/* Middle: the only part that scrolls */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {items === null ? (
          <PageSkeleton variant="list" count={3} compact label="Loading…" />
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-small text-sonic-muted">No notifications yet.</p>
        ) : (
          <NotificationList items={items} onOpen={onClose} />
        )}
      </div>

      {/* Bottom, fixed: the buttons */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-sonic-border pt-3">
        <button
          type="button"
          onClick={markAllRead}
          disabled={unread === 0}
          className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 disabled:text-sonic-muted disabled:hover:bg-transparent"
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Mark all as read
        </button>
        {user.role !== 'customer' && (
          <button
            type="button"
            role="switch"
            aria-checked={soundOn}
            onClick={() => setSoundOn(!soundOn)}
            className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-display text-small font-semibold text-sonic-muted transition hover:bg-sonic-bg"
          >
            {soundOn ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
            Sound {soundOn ? 'on' : 'off'}
          </button>
        )}
        <Link
          to={`/${user.role}/notifications`}
          onClick={onClose}
          className="flex min-h-11 items-center rounded-full px-3 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50"
        >
          See all
        </Link>
      </div>
    </div>
  )
}

// Bell with the unread count, for every role's top bar.
// Desktop: a dropdown under the bell. Phone and tablet: a bottom sheet.
export default function NotificationBell() {
  const { unread } = useNotifications()
  const [open, setOpen] = useState(false)
  const [asDropdown, setAsDropdown] = useState(false)
  const boxRef = useRef(null)

  function toggle() {
    setAsDropdown(window.matchMedia('(min-width: 1024px)').matches)
    setOpen(!open)
  }

  // The dropdown closes on Escape or a click outside it (the bottom sheet handles that itself)
  useEffect(() => {
    if (!open || !asDropdown) return
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    function onClick(e) {
      if (!boxRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open, asDropdown])

  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        className="relative flex size-11 items-center justify-center rounded-full text-sonic-ink transition hover:bg-sonic-blue-50 hover:text-sonic-blue focus-visible:outline-2 focus-visible:outline-sonic-blue"
      >
        <Bell className="size-6" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 font-display text-caption font-bold text-white ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && asDropdown && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute top-full right-0 z-50 mt-2 w-[26rem] rounded-xl bg-white p-4 text-sonic-ink shadow-card ring-1 ring-sonic-border"
        >
          <h2 className="mb-3 font-display text-h3 font-semibold">Notifications</h2>
          <NotificationPanel onClose={() => setOpen(false)} />
        </div>
      )}
      <BottomSheet open={open && !asDropdown} onClose={() => setOpen(false)} title="Notifications">
        <NotificationPanel onClose={() => setOpen(false)} />
      </BottomSheet>
    </div>
  )
}
