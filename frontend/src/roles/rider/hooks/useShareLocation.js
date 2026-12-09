import { useEffect, useState } from 'react'
import { shareRiderLocation } from '@api'

const EVERY = 30 * 1000 // send the location every 30 seconds

// "See rider's location": while `active` (the order is picked up or on the way and this page is open), the phone's
// GPS point is sent to the API right away, then every 30 seconds, and again after each step (refreshKey changes)
// and when the rider comes back to this page. The customer and staff open the latest point in Google Maps.
//
// A web page can only read the location while it is open and the screen is on: when the rider switches to another
// app the browser stops, which is why the customer sees "Updated 3 min ago" instead of a live dot.
//
// Returns { state, sentAt }:
//   state: 'waiting' (asking the phone) | 'sharing' | 'denied' (the rider blocked location for this site)
//          | 'unavailable' (no GPS signal or not supported) | 'error' (the API refused) | 'idle' (not active)
//   sentAt: when the latest point was saved
export default function useShareLocation(orderId, active, refreshKey) {
  const [state, setState] = useState('waiting')
  const [sentAt, setSentAt] = useState(null)
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator

  useEffect(() => {
    if (!active || !supported) return
    let stopped = false // the rider left the page or the step changed: ignore late answers

    function send() {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          if (stopped) return
          const result = await shareRiderLocation(orderId, position.coords.latitude, position.coords.longitude)
          if (stopped) return
          if (result.error) {
            setState('error')
          } else {
            setState('sharing')
            setSentAt(result.rider_location_at)
          }
        },
        (problem) => {
          if (!stopped) setState(problem.code === problem.PERMISSION_DENIED ? 'denied' : 'unavailable')
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 },
      )
    }

    // Back on this page after using another app: send at once instead of waiting for the next 30 s
    function onVisible() {
      if (document.visibilityState === 'visible') send()
    }

    send()
    const timer = setInterval(send, EVERY)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [orderId, active, supported, refreshKey])

  if (!active) return { state: 'idle', sentAt: null }
  if (!supported) return { state: 'unavailable', sentAt: null }
  return { state, sentAt }
}
