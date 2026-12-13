import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Clock, Zap } from 'lucide-react'
import Button from '@shared/components/Button'
import EmptyState from '@shared/components/EmptyState'
import SearchBox from '@customer/components/SearchBox'
import CuisineTabs from '@customer/components/CuisineTabs'
import TopRestaurants from '@customer/components/TopRestaurants'
import { ALL_CUISINES as ALL, sortCuisines } from '@shared/utils/cuisines'
import RestaurantCard from '@customer/components/RestaurantCard'
import { getCuisineTypes, getFavoriteRestaurants, getRestaurants, searchMenuItems } from '@api'
import { formatDeliveryFee } from '@shared/utils/format'
import PageSkeleton from '@shared/components/Skeleton'

const SEARCH_WAIT_MS = 250 // wait until the customer stops typing for a moment before searching the menus

export default function Home() {
  const { address } = useOutletContext() // selected delivery address from CustomerLayout

  const [restaurants, setRestaurants] = useState([])
  const [cuisines, setCuisines] = useState([])
  const [search, setSearch] = useState('')
  const [cuisine, setCuisine] = useState(ALL)
  const [loading, setLoading] = useState(true)
  const [favoriteIds, setFavoriteIds] = useState(() => new Set()) // restaurants this customer liked

  useEffect(() => {
    getRestaurants().then((list) => {
      setRestaurants(list)
      setLoading(false)
    })
    getCuisineTypes().then(setCuisines)
    getFavoriteRestaurants().then((list) => {
      if (Array.isArray(list)) setFavoriteIds(new Set(list.map((r) => r.restaurant_id)))
    })
  }, [])

  const query = search.trim().toLowerCase()

  // Dishes matching the search, from the server: { text, items, restaurant_ids } (GET /api/search/items).
  // Asked a moment after the last key press, not on every key. `stale` drops an answer that arrives after the
  // customer already typed something else (answers can come back out of order). Only used while `text` = query.
  const [dishes, setDishes] = useState({ text: '', items: [], restaurant_ids: [] })
  useEffect(() => {
    if (query.length < 2) return
    let stale = false
    const timer = setTimeout(async () => {
      const result = await searchMenuItems(query)
      if (!stale) setDishes({ text: query, items: result.items ?? [], restaurant_ids: result.restaurant_ids ?? [] })
    }, SEARCH_WAIT_MS)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query])
  const sellsMatchingDish = (r) => dishes.text === query && dishes.restaurant_ids.includes(r.restaurant_id)

  // Filter by the selected cuisine chip and the search text: the restaurant's name, a cuisine, or one of its dishes
  // (e.g. "chicken" also lists every place that sells a chicken dish).
  // Order: the customer's favorites first, then open before closed (the rest keeps the API's order).
  const rank = (r) => (favoriteIds.has(r.restaurant_id) ? 0 : 2) + (r.open_status === 'open' ? 0 : 1)
  const visible = restaurants
    .filter((r) => cuisine === ALL || r.cuisines.includes(cuisine))
    .filter(
      (r) =>
        !query ||
        r.name.toLowerCase().includes(query) ||
        r.cuisines.some((c) => c.toLowerCase().includes(query)) ||
        sellsMatchingDish(r),
    )
    .sort((a, b) => rank(a) - rank(b))
  const openCount = visible.filter((r) => r.open_status === 'open').length

  // Banner on computers: a line about the stores and, on the right, photos of food categories that have a restaurant
  const categoriesInUse = sortCuisines(cuisines).filter((c) => restaurants.some((r) => r.cuisines.includes(c.cuisine_name)))
  const bannerFoods = categoriesInUse.filter((c) => c.image_url).slice(0, 4)
  const openTotal = restaurants.filter((r) => r.open_status === 'open').length

  function clearFilters() {
    setSearch('')
    setCuisine(ALL)
  }

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* Typing also shows live suggestions (restaurants, cuisines, dishes) under the box */}
      <SearchBox
        value={search}
        onChange={setSearch}
        restaurants={restaurants}
        cuisines={cuisines}
        dishes={dishes}
        onPickCuisine={(name) => {
          setCuisine(name)
          setSearch('')
        }}
      />

      {/* Hero banner: the page's only gradient */}
      <section className="relative overflow-hidden rounded-xl bg-linear-135 from-sonic-blue to-sonic-violet p-4 text-white shadow-card md:p-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-6 -bottom-8 size-28 rounded-full bg-white/10 blur-xl md:size-48" />
        <div className="relative flex items-center justify-between gap-6">
        <div className="flex flex-col items-start gap-2">
          <h1 className="flex items-center gap-1.5 font-display text-h3 font-bold md:text-h2">
            Hungry? We deliver fast.
            <Zap className="size-5 shrink-0 fill-sonic-bolt text-sonic-bolt" aria-hidden="true" />
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-caption font-medium">
            <Clock className="size-3.5" aria-hidden="true" />
            Open daily 7:30 AM – 8:30 PM
          </span>
          {/* Computers only: phones keep the short banner */}
          {restaurants.length > 0 && (
            <p className="hidden max-w-md text-body text-white/85 md:block">
              Food from {restaurants.length} partner restaurants in Sipocot
              {openTotal > 0 && `, ${openTotal} open now`}. Pick a store, or tap a food to see who serves it.
            </p>
          )}
        </div>

        {/* Computers only: food photos; tapping one picks that category below */}
        {bannerFoods.length > 0 && (
          <ul className="hidden shrink-0 items-center md:flex">
            {bannerFoods.map((c, i) => (
              <li key={c.cuisine_id ?? c.cuisine_name} className={i > 0 ? '-ml-4' : ''}>
                <button
                  type="button"
                  onClick={() => setCuisine(c.cuisine_name)}
                  title={c.cuisine_name}
                  aria-label={`Show ${c.cuisine_name} restaurants`}
                  className={`block overflow-hidden rounded-2xl ring-4 ring-white/25 shadow-card transition hover:z-10 hover:-translate-y-1 hover:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    i % 2 ? 'rotate-3' : '-rotate-3'
                  }`}
                >
                  <img src={c.image_url} alt="" className="size-20 object-cover lg:size-24" />
                </button>
              </li>
            ))}
          </ul>
        )}
        </div>
      </section>

      {/* Food category tabs with photos. A category no restaurant offers yet is hidden (it would show nothing);
          it appears by itself once an operator tags a restaurant with it. */}
      <CuisineTabs
        options={categoriesInUse}
        value={cuisine}
        onChange={setCuisine}
      />

      {/* Top restaurants: same tiles as the categories, each opens the restaurant. Hidden while searching or
          filtering, so the results come right under the tabs. */}
      {!query && cuisine === ALL && !loading && <TopRestaurants restaurants={restaurants} />}

      {/* Section header */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-h3 font-bold">Our partner restaurants</h2>
          <span className="text-small font-medium text-sonic-muted">{openCount} open now</span>
        </div>
        {address && (
          <p className="text-small text-sonic-muted">
            Delivery to {address.barangay_name}:{' '}
            <span className="font-display font-bold text-sonic-blue">{formatDeliveryFee(address.delivery_fee)}</span>
          </p>
        )}
      </div>

      {/* Restaurant list: 1 column on phones, 2 on tablet, 3 on desktop */}
      {loading ? (
        <PageSkeleton variant="grid" label="Loading restaurants…" />
      ) : visible.length > 0 ? (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {visible.map((restaurant) => (
            <RestaurantCard
              key={restaurant.restaurant_id}
              restaurant={restaurant}
              favorite={favoriteIds.has(restaurant.restaurant_id)}
            />
          ))}
        </div>
      ) : (
        <EmptyState title="No restaurants found" text='Try another search, like "Silog" or "Milk tea".'>
          <Button variant="secondary" onClick={clearFilters}>
            Clear search
          </Button>
        </EmptyState>
      )}
    </div>
  )
}
