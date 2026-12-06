import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Toast from '@shared/components/Toast'
import { useAuth } from '@shared/auth/AuthContext'
import { getNotificationSummary, getNotifications, ignoreReminder, markAllNotificationsRead, markNotificationRead } from '@api'
import { playAlert, saveSoundEnabled, soundEnabled, unlockSound } from './sound'

// One place that knows "how many unread notifications and which reminders" for the logged-in user.
// The bell, the Notifications page and the reminder banners all read it.
//
// How it stays up to date (in-app only, no push): it asks GET /api/notifications/summary every 15 seconds
// while the tab is visible. A hidden tab stops asking (saves battery and requests) and asks again right away
// when it becomes visible. One request per poll: the summary has the unread count, the newest id and the reminders.
// When the newest id grows, something new arrived: the newest message shows as a toast, and riders (new delivery)
// and staff (new order) also hear a short sound / feel a vibration if the switch is on.

const POLL_MS = 15000
const TOAST_MS = 5000
const BASE_TITLE = 'Super Sonic Delivery'
const EMPTY = { unread: 0, latest_id: 0, reminders: [], order_counts: null } // order_counts: menu badges (OrderCountBadge)

// What makes a sound: a new dispatch for a rider, a new order for staff. Customers never get a sound.
function needsAttention(role, n) {
  if (role === 'rider') return n.type === 'rider_assignment' && n.message.startsWith('New delivery')
  if (role === 'operator' || role === 'admin') return n.type === 'new_order'
  return false
}

const NotificationsContext = createContext({ ...EMPTY, refresh: () => {}, markRead: () => {}, markAllRead: () => {} })

export function NotificationsProvider({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  // { userId, unread, latest_id, reminders }: kept with the user it belongs to, so a new login never shows
  // the previous user's count (it shows EMPTY until its own first poll answers).
  const [loaded, setLoaded] = useState(null)
  const summary = loaded && loaded.userId === user?.user_id ? loaded : EMPTY
  const [toast, setToast] = useState('')
  const [soundOn, setSoundOn] = useState(soundEnabled)
  const latestSeen = useRef(null) // newest id at the last poll; null = not loaded yet (no toast for old ones)
  const soundOnRef = useRef(soundOn) // read inside refresh() without restarting the polling
  useEffect(() => {
    soundOnRef.current = soundOn
  }, [soundOn])

  const refresh = useCallback(async () => {
    if (!user) return
    const result = await getNotificationSummary()
    if (result.error) return // server asleep or offline: try again at the next poll
    setLoaded({ ...result, userId: user.user_id })

    const before = latestSeen.current
    latestSeen.current = result.latest_id
    if (before === null || result.latest_id <= before) return
    // Something new since the last poll: show the newest one, maybe ring.
    const list = await getNotifications(true)
    if (!Array.isArray(list)) return
    const fresh = list.filter((n) => n.notification_id > before)
    if (fresh.length === 0) return
    setToast(fresh[0].message)
    if (soundOnRef.current && fresh.some((n) => needsAttention(user.role, n))) playAlert()
  }, [user])

  // Start (or stop) polling when someone logs in or out
  useEffect(() => {
    latestSeen.current = null
    if (!user) return
    refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    function onVisible() {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user, refresh])

  // After moving to another page, check again shortly: opening an order marks its notifications as read
  // (the page's own request does that), so the badge should drop without waiting for the next poll.
  useEffect(() => {
    if (!user) return
    const timer = setTimeout(refresh, 1500)
    return () => clearTimeout(timer)
  }, [location.pathname, user, refresh])

  // Browsers allow sound only after the user tapped the page once.
  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound, { once: true })
    return () => document.removeEventListener('pointerdown', unlockSound)
  }, [])

  // The tab title shows the unread count: "(3) Super Sonic Delivery"
  useEffect(() => {
    document.title = user && summary.unread > 0 ? `(${summary.unread}) ${BASE_TITLE}` : BASE_TITLE
  }, [summary.unread, user])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  async function markRead(notification) {
    if (notification.is_read) return
    await markNotificationRead(notification.notification_id)
    refresh()
  }

  async function markAllRead() {
    await markAllNotificationsRead()
    refresh()
  }

  // "Not now" on a reminder: it disappears right away, then the server saves it.
  async function ignore(key) {
    setLoaded((prev) => prev && { ...prev, reminders: prev.reminders.filter((r) => r.key !== key) })
    await ignoreReminder(key)
    refresh()
  }

  function changeSound(on) {
    saveSoundEnabled(on)
    setSoundOn(on)
    if (on) {
      unlockSound()
      playAlert() // a sample, so the user hears what it sounds like
    }
  }

  return (
    <NotificationsContext.Provider value={{ ...summary, refresh, markRead, markAllRead, ignoreReminder: ignore, soundOn, setSoundOn: changeSound }}>
      {children}
      <Toast message={toast} />
    </NotificationsContext.Provider>
  )
}

export function useNotifications() {
  return useContext(NotificationsContext)
}
