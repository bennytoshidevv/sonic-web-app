import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Heart } from 'lucide-react'
import Button from '@shared/components/Button'
import EmptyState from '@shared/components/EmptyState'
import RestaurantCard from '@customer/components/RestaurantCard'
import { getFavoriteRestaurants } from '@api'
import PageSkeleton from '@shared/components/Skeleton'

// "Favorite stores" (opened from Profile): the restaurants the customer liked with the heart on a restaurant page,
// most recently liked first. To remove one, open it and tap the heart again.
export default function Favorites() {
  const navigate = useNavigate()
  const [favorites, setFavorites] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getFavoriteRestaurants().then((list) => {
      setFavorites(Array.isArray(list) ? list : [])
      setLoading(false)
    })
  }, [])

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="flex items-center gap-3">
        <Link
          to="/customer/profile"
          aria-label="Back to profile"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-sonic-ink shadow-card transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue active:scale-95"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="font-display text-h2 font-bold">Favorite stores</h1>
          {!loading && favorites.length > 0 && (
            <p className="text-small text-sonic-muted">
              {favorites.length} {favorites.length === 1 ? 'store' : 'stores'} · they also appear first on Home
            </p>
          )}
        </div>
      </div>

      {loading ? (
        <PageSkeleton variant="grid" count={3} label="Loading favorites…" />
      ) : favorites.length > 0 ? (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {favorites.map((restaurant) => (
            <RestaurantCard key={restaurant.restaurant_id} restaurant={restaurant} favorite />
          ))}
        </div>
      ) : (
        <EmptyState icon={Heart} title="No favorites yet" text="Tap the heart on a restaurant's page to save it here.">
          <Button onClick={() => navigate('/customer')}>Browse restaurants</Button>
        </EmptyState>
      )}
    </div>
  )
}
