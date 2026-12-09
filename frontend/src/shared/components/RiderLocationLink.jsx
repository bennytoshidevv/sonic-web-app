import { ExternalLink, LocateFixed } from 'lucide-react'
import { formatTimeAgo, mapsLink } from '@shared/utils/format'

const OLD_AFTER_MINUTES = 5 // older than this: say the rider may have moved

// True when the point is older than OLD_AFTER_MINUTES. (The page reloads the order every 30 s, so this stays current.)
function isOld(updatedAt, now = new Date()) {
  return (now - new Date(updatedAt)) / 60000 > OLD_AFTER_MINUTES
}

// "See rider's location": opens the rider's latest GPS point in Google Maps (no map is drawn in the app).
// location = order details' rider_location { latitude, longitude, updated_at }, sent by the rider's phone while the
// order is picked up or on the way; null otherwise (then nothing is shown). "Updated 2 min ago" is always shown,
// because the point only moves while the rider has the Sonic page open.
export default function RiderLocationLink({ location }) {
  if (!location) return null
  const old = isOld(location.updated_at)

  return (
    <a
      href={mapsLink(location.latitude, location.longitude)}
      target="_blank"
      rel="noreferrer"
      className="flex min-h-11 items-center gap-2 rounded-xl bg-sonic-blue-50 px-3 py-2 text-sonic-ink transition hover:bg-sonic-blue/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
    >
      <LocateFixed className="size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-small font-semibold text-sonic-blue">See rider's location</span>
        <span className={`block text-caption ${old ? 'text-amber-700' : 'text-sonic-muted'}`}>
          Updated {formatTimeAgo(location.updated_at)}
          {old && ' · the rider may have moved since'}
        </span>
      </span>
      <ExternalLink className="size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
      <span className="sr-only">(opens Google Maps)</span>
    </a>
  )
}
