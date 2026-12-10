import { Link } from 'react-router-dom'
import { Star, Store } from 'lucide-react'

const SHOWN = 10

// "Top restaurants" on the Home page: a row of cards that scrolls sideways, like the food category tabs. Each card has
// the restaurant's logo on the left and its name, rating and first categories (or "Closed") on the right; it opens the menu.
// Order: the best rated first (average stars, then the number of reviews), then the open ones before the closed.
// Restaurants without reviews yet fill the rest of the row, so it is never almost empty on a new system.
function topRestaurants(restaurants) {
  const score = (r) => (r.review_count > 0 ? r.average_rating : -1)
  return [...restaurants]
    .sort(
      (a, b) =>
        score(b) - score(a) ||
        (b.review_count ?? 0) - (a.review_count ?? 0) ||
        (a.open_status === 'open' ? 0 : 1) - (b.open_status === 'open' ? 0 : 1),
    )
    .slice(0, SHOWN)
}

export default function TopRestaurants({ restaurants: all }) {
  const restaurants = topRestaurants(all)
  if (restaurants.length === 0) return null

  return (
    <section className="flex flex-col gap-1" aria-labelledby="top-restaurants">
      <h2 id="top-restaurants" className="font-display text-h3 font-bold">
        Top restaurants
      </h2>
      {/* `relative`: the row is the anchor of the hidden screen-reader text in the cards (sr-only, position absolute).
          Without it that text escaped the row and made the whole page wider than the phone, which moved the bottom bar. */}
      <div className="scrollbar-none relative -mx-4 flex gap-3 overflow-x-auto px-4 py-2 md:mx-0 md:px-0">
        {restaurants.map((r) => {
          const closed = r.open_status === 'closed'
          return (
            <Link
              key={r.restaurant_id}
              to={`/customer/restaurants/${r.restaurant_id}`}
              className="flex w-60 shrink-0 items-center gap-3 rounded-2xl bg-white p-2.5 shadow-card transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue active:scale-[0.99] md:w-64"
            >
              <span className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sonic-blue-50 md:size-18">
                {r.logo_url ? (
                  <img src={r.logo_url} alt="" loading="lazy" className={`size-full object-cover ${closed ? 'grayscale' : ''}`} />
                ) : (
                  <Store className="size-7 text-sonic-blue/50" aria-hidden="true" />
                )}
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className={`line-clamp-2 font-display text-base leading-snug font-semibold ${closed ? 'text-sonic-muted' : 'text-sonic-ink'}`}>
                  {r.name}
                </span>
                <span className="flex items-center gap-2 text-caption font-medium text-sonic-muted">
                  {r.review_count > 0 && (
                    <span className="flex items-center gap-0.5 font-semibold text-sonic-ink">
                      <Star className="size-3.5 fill-sonic-bolt text-sonic-bolt" aria-hidden="true" />
                      {Number(r.average_rating).toFixed(1)}
                      <span className="font-normal text-sonic-muted">({r.review_count})</span>
                      <span className="sr-only">stars from {r.review_count} reviews</span>
                    </span>
                  )}
                  {closed ? <span className="font-semibold text-red-600">Closed</span> : <span>{r.cuisines.slice(0, 2).join(' · ')}</span>}
                </span>
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
