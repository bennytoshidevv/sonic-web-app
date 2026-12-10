import { useEffect, useRef, useState } from 'react'
import { shareRiderLocation } from '@api'

const EVERY = 30 * 1000 // send the location every 30 seconds

// "See rider's location": while `active` (the order is picked up or on the way and this page is open), the phone's
// GPS point is sent to the API right away, then every 30 seconds, and again after each step (refreshKey changes),
// when the rider comes back to this page, and when they tap "Update my location now". The customer and staff open
// the latest point in Google Maps.
//
// Why the GPS keeps running (watchPosition) with maximumAge 0: asking once every 30 s with getCurrentPosition let many
// phones answer with a saved (cached) position, so the first point was sent again and again. Now the GPS reports each
// new position; if none came in the last 30 s (rider standing still), it is restarted, and a fresh start always
// reports the current position right away. (Asking a second time while the GPS runs is not used: some browsers only
// answer it after the rider moves.) Each point is sent with measured_at, the time the GPS measured it, so an old
// point never shows as "just now".
//
// A web page can only read the location while it is open and the screen is on: when the rider switches to another
// app or the screen locks, the browser stops. So the page also asks the phone to keep the screen on (Wake Lock,
// where the browser supports it), and the customer sees "Updated 3 min ago" when the point is old.
//
// Returns { state, sentAt, updating, updateNow }:
//   state: 'waiting' (asking the phone) | 'sharing' | 'denied' (the rider blocked location for this site)
//          | 'unavailable' (no GPS signal or not supported) | 'error' (the API refused) | 'idle' (not active)
//   sentAt: when the GPS measured the latest saved point
//   updateNow(): the rider's "Update my location now" button: measures a fresh point and sends it at once
//   updating: true while that is going on (the button shows a spinner)
export default function useShareLocation(orderId, active, refreshKey) {
  const [state, setState] = useState('waiting')
  const [sentAt, setSentAt] = useState(null)
  const [updating, setUpdating] = useState(false)
  const updateNowRef = useRef(null) // set by the effect below, so the button uses the current order and GPS
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator

  useEffect(() => {
    if (!active || !supported) return
    let stopped = false // the rider left the page or the step changed: ignore late answers
    let latest = null // newest position from the GPS
    let lastSentTime = 0 // GPS time of the last point sent
    let watchId = null
    let onFirst = null // what to do with the first position after (re)starting the GPS
    let screenLock = null
    const gps = { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 } // maximumAge 0: never a cached position

    async function send(position, force = false) {
      if (stopped || (!force && position.timestamp <= lastSentTime)) return // nothing new to send
      lastSentTime = position.timestamp
      const { latitude, longitude } = position.coords
      const result = await shareRiderLocation(orderId, latitude, longitude, new Date(position.timestamp).toISOString())
      if (stopped) return
      if (result.error) {
        setState('error')
      } else {
        setState('sharing')
        setSentAt(result.rider_location_at)
      }
    }

    function onProblem(problem) {
      if (!stopped) setState(problem.code === problem.PERMISSION_DENIED ? 'denied' : 'unavailable')
    }

    // Starts (or restarts) the GPS. `first` gets the first position it reports (or null on a problem).
    function startGps(first) {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      onFirst = first
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          latest = position
          const handle = onFirst
          onFirst = null
          handle?.(position)
        },
        (problem) => {
          onProblem(problem)
          const handle = onFirst
          onFirst = null
          handle?.(null)
        },
        gps,
      )
    }

    const sendFresh = () => startGps((position) => position && send(position))

    // Every 30 s: the newest GPS position if it is new; otherwise (rider standing still) a fresh one
    function tick() {
      if (latest && latest.timestamp > lastSentTime) send(latest)
      else sendFresh()
    }

    // Keep the screen on while sharing: a locked phone stops the page (and the location). Lost when the rider leaves
    // the page, so it is asked for again when they come back.
    async function keepScreenOn() {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') screenLock = await navigator.wakeLock.request('screen')
      } catch {
        // battery saver or not allowed: the location still works while the screen is on
      }
    }

    // Back on this page after using another app: send at once instead of waiting for the next 30 s
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      sendFresh()
      keepScreenOn()
    }

    // The rider's button "Update my location now": a fresh GPS point, sent at once
    updateNowRef.current = () => {
      setUpdating(true)
      startGps(async (position) => {
        if (position) await send(position, true)
        if (!stopped) setUpdating(false)
      })
      keepScreenOn()
    }

    sendFresh() // the first point is sent at once
    keepScreenOn()
    const timer = setInterval(tick, EVERY)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      updateNowRef.current = null
      setUpdating(false)
      clearInterval(timer)
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      document.removeEventListener('visibilitychange', onVisible)
      screenLock?.release().catch(() => {})
    }
  }, [orderId, active, supported, refreshKey])

  const updateNow = () => updateNowRef.current?.()
  if (!active) return { state: 'idle', sentAt: null, updating: false, updateNow }
  if (!supported) return { state: 'unavailable', sentAt: null, updating: false, updateNow }
  return { state, sentAt, updating, updateNow }
}
