import { useEffect, useState } from 'react'
import { shareRiderLocation } from '@api'

const EVERY = 30 * 1000 // send the location every 30 seconds

// "See rider's location": while `active` (the order is picked up or on the way and this page is open), the phone's
// GPS point is sent to the API right away, then every 30 seconds, and again after each step (refreshKey changes)
// and when the rider comes back to this page. The customer and staff open the latest point in Google Maps.
//
// Why watchPosition and maximumAge 0: asking once every 30 s with getCurrentPosition let many phones answer with a
// saved (cached) position, so the first point was sent again and again. Now the GPS keeps running while the page is
// open and reports each new position; if none came in the last 30 s (rider standing still), a fresh one is asked
// for. Each point is sent with measured_at, the time the GPS measured it, so an old point never shows as "just now".
//
// A web page can only read the location while it is open and the screen is on: when the rider switches to another
// app or the screen locks, the browser stops. So the page also asks the phone to keep the screen on (Wake Lock,
// where the browser supports it), and the customer sees "Updated 3 min ago" when the point is old.
//
// Returns { state, sentAt }:
//   state: 'waiting' (asking the phone) | 'sharing' | 'denied' (the rider blocked location for this site)
//          | 'unavailable' (no GPS signal or not supported) | 'error' (the API refused) | 'idle' (not active)
//   sentAt: when the GPS measured the latest saved point
export default function useShareLocation(orderId, active, refreshKey) {
  const [state, setState] = useState('waiting')
  const [sentAt, setSentAt] = useState(null)
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator

  useEffect(() => {
    if (!active || !supported) return
    let stopped = false // the rider left the page or the step changed: ignore late answers
    let latest = null // newest position from the GPS
    let lastSentTime = 0 // GPS time of the last point sent
    let screenLock = null

    async function send(position) {
      if (stopped || position.timestamp <= lastSentTime) return // nothing new to send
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

    const gps = { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 } // maximumAge 0: never a cached position

    // Every 30 s (and right away): the newest GPS position if it is new, otherwise ask the phone for a fresh one
    function tick() {
      if (latest && latest.timestamp > lastSentTime && Date.now() - latest.timestamp < EVERY) send(latest)
      else navigator.geolocation.getCurrentPosition((position) => { latest = position; send(position) }, onProblem, gps)
    }

    // The GPS keeps running and reports each new position; the first one is sent at once
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        latest = position
        if (lastSentTime === 0) send(position)
      },
      onProblem,
      gps,
    )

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
      tick()
      keepScreenOn()
    }

    tick()
    keepScreenOn()
    const timer = setInterval(tick, EVERY)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      navigator.geolocation.clearWatch(watchId)
      document.removeEventListener('visibilitychange', onVisible)
      screenLock?.release().catch(() => {})
    }
  }, [orderId, active, supported, refreshKey])

  if (!active) return { state: 'idle', sentAt: null }
  if (!supported) return { state: 'unavailable', sentAt: null }
  return { state, sentAt }
}
