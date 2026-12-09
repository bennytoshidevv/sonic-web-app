import { Link, NavLink, Outlet, useMatch } from 'react-router-dom'
import { Bike, Gauge, ReceiptText, Wallet } from 'lucide-react'
import logo from '@shared/assets/logo.jpg'
import { useAuth } from '@shared/auth/AuthContext'
import NotificationBell from '@shared/notifications/NotificationBell'
import OrderCountBadge from '@shared/notifications/OrderCountBadge'

const NAV_ITEMS = [
  { to: '/rider', label: 'Dashboard', Icon: Gauge, end: true },
  { to: '/rider/deliveries', label: 'Deliveries', Icon: Bike, badge: true }, // badge: my current deliveries (OrderCountBadge)
  { to: '/rider/history', label: 'History', Icon: ReceiptText },
  { to: '/rider/wallet', label: 'Wallet', Icon: Wallet },
]

// Shared layout for all rider pages (mobile-first, big touch targets). Handles the responsive behavior:
// - Phone + tablet: sticky top bar (logo + greeting + bell + My profile), bottom navigation.
// My profile (/rider/profile) holds the account details, Change password and Log out.
// - Desktop (lg):   the navigation moves into the top bar and the bottom bar is hidden.
export default function RiderLayout() {
  const { user } = useAuth()
  const initials = user.full_name
    .trim()
    // Split on spaces (\s). It used to be /s+/, which split on the LETTER s: names like "Reyes" left an empty
    // last word and the whole page crashed (blank). filter(Boolean) drops empty words, so no name can crash it.
    .split(/\s+/)
    .filter(Boolean)
    .filter((word, i, words) => i === 0 || i === words.length - 1)
    .map((word) => word[0].toUpperCase())
    .join('')
  // The delivery details page shows its own bottom action bar instead of the navigation
  const onDetailsPage = useMatch('/rider/deliveries/:orderId') !== null

  return (
    <div className="min-h-screen bg-sonic-bg">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-white/90 shadow-card backdrop-blur-xl print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <img src={logo} alt="Super Sonic Delivery" className="aspect-[2/1] h-11 shrink-0 object-cover md:h-12" />
            <div className="min-w-0 border-l border-sonic-border pl-3">
              <p className="text-caption tracking-wider text-sonic-muted uppercase">Rider</p>
              <p className="truncate font-display text-base font-semibold">Hi, {user.full_name.split(' ')[0]}</p>
            </div>
          </div>

          {/* Desktop navigation */}
          <nav aria-label="Rider" className="hidden flex-1 justify-center gap-1 lg:flex">
            {NAV_ITEMS.map(({ to, label, Icon, end, badge }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-2 rounded-full px-4 font-display text-small font-semibold transition ${
                    isActive ? 'bg-sonic-blue-50 text-sonic-blue' : 'text-sonic-muted hover:text-sonic-ink'
                  }`
                }
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
                {badge && <OrderCountBadge />}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1">
          <NotificationBell />
          {/* My profile: change password and log out are inside it */}
          <Link
            to="/rider/profile"
            aria-label="My profile"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-sonic-blue"
          >
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-full bg-sonic-blue font-display text-caption font-bold text-white transition hover:bg-sonic-blue-dark"
            >
              {initials}
            </span>
          </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 pb-28 md:px-6 md:pt-6 lg:px-8 lg:pb-12">
        <Outlet />
      </main>

      {/* Bottom navigation (phone + tablet) */}
      <nav
        aria-label="Rider"
        className={`fixed inset-x-0 bottom-0 z-40 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgba(11,16,51,0.06)] backdrop-blur-xl lg:hidden print:hidden ${onDetailsPage ? 'hidden' : ''}`}
      >
        <div className="mx-auto flex h-16 max-w-md items-center justify-around px-1">
          {NAV_ITEMS.map(({ to, label, Icon, end, badge }) => (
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
              <span className="relative">
                <Icon className="size-6" aria-hidden="true" />
                {badge && <OrderCountBadge corner />}
              </span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
