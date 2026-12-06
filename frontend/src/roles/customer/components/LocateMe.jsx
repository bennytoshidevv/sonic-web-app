import { useState } from 'react'
import { CheckCircle2, ExternalLink, LocateFixed, X } from 'lucide-react'
import { mapsLink } from '@shared/utils/format'

// Turns a GPS point into place names with OpenStreetMap's free Nominatim service (no key, about 1 request a second
// allowed: one tap = one request). Returns { barangays, city, road, hamlet } or null when it can't be read.
//   barangays: the names that may be the barangay, best first (OpenStreetMap stores a Philippine barangay as a
//              "quarter", "village" or "suburb"; the form uses the first one that is on Sonic's price list)
//   city: the town / city (e.g. Sipocot), road: the street, hamlet: often the sitio
async function lookUpPlace(latitude, longitude) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    const a = (await response.json()).address || {}
    const barangays = [a.quarter, a.village, a.suburb, a.city_district].filter(Boolean)
    return { barangays, city: a.town || a.city || a.municipality || null, road: a.road || null, hamlet: a.hamlet || null }
  } catch {
    return null // offline, too slow, or the service is busy: the pin is still saved
  }
}

// Why the phone could not give a location (GeolocationPositionError codes 1–3).
const LOCATION_ERRORS = {
  1: 'Location is blocked. Allow location for this site in your browser settings, then try again.',
  2: 'Your location could not be found. Turn on your phone\'s location (GPS) and try again.',
  3: 'Finding your location took too long. Move near a window or outside and try again.',
}

// "Use my current location" in the address form. The phone's GPS gives the exact point of the house; it is saved with
// the address (latitude, longitude) so the rider can open it in Google Maps for directions. Then the point is looked up
// (lookUpPlace) so the form can fill in the barangay, town and street by itself. No map is drawn in the app.
// Works only on https:// pages or localhost (a browser rule), and only after the customer allows location access.
//   value:    { latitude, longitude } (both null = not pinned)
//   onChange: receives the new { latitude, longitude }, and the place names found there (or null)
export default function LocateMe({ value, onChange }) {
  const [busy, setBusy] = useState('') // what it is doing now, e.g. 'Finding you…'
  const [error, setError] = useState('')
  const [accuracy, setAccuracy] = useState(null) // meters, from the last reading
  const pinned = value.latitude !== null && value.longitude !== null

  function locate() {
    if (!navigator.geolocation) return setError('This browser cannot share your location.')
    setBusy('Finding you…')
    setError('')
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy: meters } = position.coords
        setAccuracy(Math.round(meters))
        setBusy('Finding your barangay…')
        const place = await lookUpPlace(latitude, longitude)
        setBusy('')
        onChange({ latitude, longitude }, place)
      },
      (failure) => {
        setBusy('')
        setError(LOCATION_ERRORS[failure.code] || 'Your location could not be found. Please try again.')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }, // a fresh GPS reading, not an old cached one
    )
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-sonic-border bg-sonic-bg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body font-medium text-sonic-ink">Exact location</span>
        <button
          type="button"
          onClick={locate}
          disabled={busy}
          className="flex min-h-10 items-center gap-1.5 rounded-full border border-sonic-blue bg-white px-3.5 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue disabled:opacity-60"
        >
          <LocateFixed className="size-4" aria-hidden="true" />
          {busy || (pinned ? 'Locate me again' : 'Use my current location')}
        </button>
      </div>

      {pinned ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
          <span className="flex items-center gap-1 font-medium text-green-700">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Pinned{accuracy !== null && ` (within about ${accuracy} m)`}
          </span>
          <a
            href={mapsLink(value.latitude, value.longitude)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 font-semibold text-sonic-blue hover:underline"
          >
            View on map
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => onChange({ latitude: null, longitude: null }, null)}
            className="flex items-center gap-1 font-medium text-sonic-muted hover:text-red-600"
          >
            <X className="size-3.5" aria-hidden="true" />
            Remove
          </button>
        </div>
      ) : (
        <p className="text-small text-sonic-muted">
          Do this while you are at this address: we fill in your barangay and town, and the rider can follow Google Maps
          right to your door. Optional.
        </p>
      )}
      {error && (
        <p role="alert" className="text-small text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}
