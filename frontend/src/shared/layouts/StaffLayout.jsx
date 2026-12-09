import { Link, NavLink, Outlet } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import logo from '@shared/assets/logo.jpg'
import { useAuth } from '@shared/auth/AuthContext'
import NotificationBell from '@shared/notifications/NotificationBell'
import OrderCountBadge from '@shared/notifications/OrderCountBadge'

// Desktop-first layout shared by the Operator and Admin sections (DESIGN.md: left sidebar in
// sonic-ink with white icons and a sonic-blue active item; content in white cards on sonic-bg).
//   roleLabel: "Operator" or "Admin"
//   navItems:  [{ to, label, Icon, end, badge }]  badge: true = show the live-order count (OrderCountBadge)
//   profilePath: My profile (account details, edit profile, change password, log out), opened from the name in the top bar
// On phones and tablets the sidebar becomes a dark bar on top with the menu in one row.
export default function StaffLayout({ roleLabel, navItems, profilePath }) {
  const { user } = useAuth()
  const initials = user.full_name
    .trim()
    // Split on spaces (\s). It used to be /s+/, which split on the LETTER s: names like "Santos" left an empty
    // last word and the whole page crashed (blank). filter(Boolean) drops empty words, so no name can crash it.
    .split(/\s+/)
    .filter(Boolean)
    .filter((word, i, words) => i === 0 || i === words.length - 1)
    .map((word) => word[0].toUpperCase())
    .join('')

  return (
    <div className="min-h-screen bg-sonic-bg lg:flex">
      {/* Sidebar */}
      <aside className="bg-sonic-ink text-white print:hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex items-center gap-3 px-4 py-3 lg:flex-col lg:items-start lg:px-5 lg:py-6">
          <img src={logo} alt="Super Sonic Delivery" className="aspect-[2/1] h-11 rounded-md bg-white object-cover lg:h-14" />
          <p className="text-caption tracking-wider text-white/60 uppercase">{roleLabel}</p>
        </div>
        <nav aria-label={roleLabel} className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {navItems.map(({ to, label, Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 font-display text-small font-semibold transition focus-visible:outline-2 focus-visible:outline-white ${
                  isActive ? 'bg-sonic-blue text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
              {badge && <OrderCountBadge tone="dark" />}
            </NavLink>
          ))}
        </nav>
        <Link
          to={profilePath}
          className="hidden border-t border-white/10 px-5 py-4 text-small text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white lg:block"
        >
          Logged in as <span className="font-semibold text-white">{user.full_name}</span>
        </Link>
      </aside>

      {/* Top bar + page content. min-w-0 lets wide tables scroll inside their own box instead of widening the page. */}
      <div className="min-w-0 flex-1 lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-white/90 px-4 shadow-card backdrop-blur-xl print:hidden md:px-8">
          <p className="font-display text-base font-semibold">Hi, {user.full_name.split(' ')[0]}</p>
          <div className="flex items-center gap-1">
            <NotificationBell />
            {/* My profile: change password and log out are inside it */}
            <Link
              to={profilePath}
              aria-label="My profile"
              className="flex min-h-11 items-center gap-2 rounded-full py-1 pr-2 pl-1 font-display text-small font-semibold text-sonic-ink transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
            >
              <span
                aria-hidden="true"
                className="flex size-9 items-center justify-center rounded-full bg-sonic-blue font-display text-caption font-bold text-white"
              >
                {initials}
              </span>
              <span className="hidden md:inline">My profile</span>
              <ChevronRight className="hidden size-4 text-sonic-muted md:block" aria-hidden="true" />
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
