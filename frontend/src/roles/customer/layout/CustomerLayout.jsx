import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useMatch } from 'react-router-dom'
import { ChevronRight, House, MapPin, ReceiptText, ShoppingBag, User } from 'lucide-react'
import logo from '@shared/assets/logo.jpg'
import { useAuth } from '@shared/auth/AuthContext'
import NotificationBell from '@shared/notifications/NotificationBell'
import { useCart } from '@customer/context/CartContext'
import { addCustomerAddress, getCustomerAddresses } from '@api'
import { cartItemCount } from '@shared/utils/calc'

const NAV_ITEMS = [
  { to: '/customer', label: 'Home', Icon: House, end: true },
  { to: '/customer/orders', label: 'Orders', Icon: ReceiptText },
  { to: '/customer/cart', label: 'Cart', Icon: ShoppingBag },
  { to: '/customer/profile', label: 'Profile', Icon: User },
]

// Nav icon with a small count bubble (used for the cart).
function NavIcon({ Icon, count, className }) {
  return (
    <span className="relative">
      <Icon className={className} aria-hidden="true" />
      {count > 0 && (
        <span className="absolute -top-1.5 -right-2.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-sonic-blue px-1 font-display text-[11px] leading-none font-bold text-white ring-2 ring-white">
          {count}
        </span>
      )}
    </span>
  )
}

// Shared layout for all customer pages. Handles the responsive behavior:
// - Phone + tablet: sticky top bar (logo + "Deliver to" address, which opens the saved addresses), bottom navigation.
// - Desktop (lg):   the navigation moves into the top bar and the bottom bar is hidden.
// Content is centered with a max width so it does not stretch on wide screens.
// The selected delivery address is passed to the pages with <Outlet context>.
// On a restaurant menu, checkout and rating the bottom navigation is hidden: those pages show their own bottom bar.
// The Cart keeps it (it is one of the four buttons): its checkout bar sits just above the navigation.
export default function CustomerLayout() {
  const { user } = useAuth()
  const [addresses, setAddresses] = useState([])
  const [addressId, setAddressId] = useState(null)
  const [addressesLoaded, setAddressesLoaded] = useState(false) // so a page can wait instead of saying "not found"

  useEffect(() => {
    getCustomerAddresses().then((list) => {
      setAddresses(list)
      const defaultAddress = list.find((a) => a.is_default) || list[0]
      setAddressId(defaultAddress ? defaultAddress.address_id : null)
      setAddressesLoaded(true)
    })
  }, [user.user_id])

  const address = addresses.find((a) => a.address_id === addressId) || null

  // Saves a new address and makes it the selected one (used by Checkout).
  // Returns { error } when it was not saved.
  async function addAddress(newAddress) {
    const saved = await addCustomerAddress(newAddress)
    if (saved.error) return saved
    setAddresses([...addresses, saved])
    setAddressId(saved.address_id)
    return saved
  }

  // Reloads the saved addresses after the Profile page changes them. Keeps the selected
  // address if it still exists, otherwise picks the default one.
  async function reloadAddresses() {
    const list = await getCustomerAddresses()
    setAddresses(list)
    if (!list.some((a) => a.address_id === addressId)) {
      const defaultAddress = list.find((a) => a.is_default) || list[0]
      setAddressId(defaultAddress ? defaultAddress.address_id : null)
    }
  }
  const cartCount = cartItemCount(useCart().lines)
  // These pages show their own bottom bar (cart bar / checkout bar) instead of the navigation
  const onRestaurantPage = useMatch('/customer/restaurants/:restaurantId') !== null
  const onCheckoutPage = useMatch('/customer/checkout') !== null
  const onRatePage = useMatch('/customer/orders/:orderId/rate') !== null
  // Not on Cart: it is one of the four buttons, so the bar stays (the cart's checkout bar sits just above it)
  const hideBottomNav = onRestaurantPage || onCheckoutPage || onRatePage

  return (
    // overflow-x-clip: a safety net for phones. If anything is ever wider than the screen, it is cut off instead of
    // making the whole page wider (the phone then zooms out and the bottom bar moves out of place). "clip" (not
    // "hidden") keeps the sticky top bar working.
    <div className="min-h-screen overflow-x-clip bg-sonic-bg">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-white/90 shadow-card backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
          <NavLink to="/customer" className="shrink-0">
            <img src={logo} alt="Super Sonic Delivery" className="aspect-[2/1] h-11 object-cover md:h-12" />
          </NavLink>

          {/* Desktop navigation */}
          <nav aria-label="Main" className="hidden flex-1 justify-center gap-1 lg:flex">
            {NAV_ITEMS.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-3 rounded-full px-4 font-display text-small font-semibold transition ${
                    isActive ? 'bg-sonic-blue-50 text-sonic-blue' : 'text-sonic-muted hover:text-sonic-ink'
                  }`
                }
              >
                <NavIcon Icon={Icon} count={label === 'Cart' ? cartCount : 0} className="size-5" />
                {label}
              </NavLink>
            ))}
          </nav>

          {/* Delivery address (decides the delivery fee): opens the saved addresses on the Profile page, where the
              customer adds, edits, removes them and picks the one to deliver to. Then the notifications bell. */}
          <div className="flex min-w-0 items-center gap-1">
          <Link
            to="/customer/profile#addresses"
            aria-label={address ? `Deliver to ${address.label || 'address'}, ${address.barangay_name}. Manage addresses` : 'Add a delivery address'}
            className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-full bg-white pr-2 pl-3 shadow-card transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
          >
            <MapPin className="size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
            {address ? (
              <>
                <span className="hidden shrink-0 text-small text-sonic-muted sm:inline">Deliver to:</span>
                <span className="min-w-0 truncate text-small font-semibold text-sonic-ink">
                  {address.label || 'Address'} · {address.barangay_name}
                </span>
              </>
            ) : (
              <span className="truncate text-small font-semibold text-sonic-blue">Add address</span>
            )}
            <ChevronRight className="size-4 shrink-0 text-sonic-muted" aria-hidden="true" />
          </Link>
          <NotificationBell />
          </div>
        </div>
      </header>

      {/* Page content. Extra bottom padding on phone/tablet so the bottom bar does not cover it. */}
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-28 md:px-6 md:pt-6 lg:px-8 lg:pb-12">
        <Outlet context={{ address, addresses, addressesLoaded, setAddressId, addAddress, reloadAddresses }} />
      </main>

      {/* Bottom navigation (phone + tablet) */}
      <nav
        aria-label="Main"
        className={`fixed inset-x-0 bottom-0 z-40 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgba(11,16,51,0.06)] backdrop-blur-xl lg:hidden ${hideBottomNav ? 'hidden' : ''}`}
      >
        <div className="mx-auto flex h-16 max-w-md items-center justify-around px-1">
          {NAV_ITEMS.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 text-caption transition ${
                  isActive ? 'font-semibold text-sonic-blue' : 'text-sonic-muted'
                }`
              }
            >
              <NavIcon Icon={Icon} count={label === 'Cart' ? cartCount : 0} className="size-6" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
