import { Link } from 'react-router-dom'
import { Clock, MapPin, MessageSquareText, Phone, ShoppingBag } from 'lucide-react'
import logo from '@shared/assets/logo.jpg'
import FacebookIcon from '@shared/components/FacebookIcon'
import { FACEBOOK, HOTLINE } from '@shared/utils/contact'
import { formatPhoneNumber } from '@shared/utils/format'

// The landing page footer: the logo and where / when Sonic delivers, links for customers and riders, and Sonic's
// contact details (from the website's settings, shared/utils/contact.js). Staff are not linked here on purpose: they
// open /operator/login or /admin/login directly.

const YEAR = new Date().getFullYear() // read once when the page loads

const LINK = 'rounded text-small text-white/75 transition hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

function Column({ title, className = '', children }) {
  return (
    <div className={className}>
      <h2 className="font-display text-small font-semibold tracking-wide text-white uppercase">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2.5">{children}</ul>
    </div>
  )
}

export default function LandingFooter({ user }) {
  const riderLink = user?.role === 'rider' ? '/rider' : '/rider/login'

  return (
    <footer className="bg-sonic-ink text-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 lg:grid-cols-[1.5fr_1fr_1fr_1.3fr]">
        {/* The logo: the square picture cropped to its artwork on a white tile, like the app's top bars */}
        <div className="col-span-2 flex flex-col items-start gap-4 lg:col-span-1">
          <Link
            to="/"
            aria-label="Super Sonic Delivery home"
            className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <img src={logo} alt="Super Sonic Delivery" className="aspect-[2/1] h-16 rounded-xl bg-white object-cover" />
          </Link>
          <p className="max-w-xs text-small text-white/75">
            Lightning-fast food delivery from your favorite restaurants in Sipocot, brought right to your barangay.
          </p>
          <Link
            to="/customer"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-sonic-bolt px-5 font-display text-small font-semibold text-sonic-ink transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            Order food now
          </Link>
        </div>

        <Column title="Order">
          <li><Link to="/customer" className={LINK}>Order food</Link></li>
          {!user && <li><Link to="/customer/register" className={LINK}>Create an account</Link></li>}
          {!user && <li><Link to="/customer/login" className={LINK}>Log in</Link></li>}
          <li><Link to="/customer/orders" className={LINK}>My orders</Link></li>
        </Column>

        <Column title="Ride with Sonic">
          <li><Link to={riderLink} className={LINK}>Rider login</Link></li>
          <li><Link to="/rider/apply" className={LINK}>Apply as a rider</Link></li>
        </Column>

        {/* Always shown: hours and area; the contact links too once the website's settings have them */}
        <Column title="Hours & contact" className="col-span-2 lg:col-span-1">
          <li className="flex items-center gap-2 text-small text-white/75">
            <Clock className="size-4 shrink-0 text-sonic-bolt" aria-hidden="true" />
            Open every day, 7:30 AM – 8:30 PM
          </li>
          <li className="flex items-center gap-2 text-small text-white/75">
            <MapPin className="size-4 shrink-0 text-sonic-bolt" aria-hidden="true" />
            Sipocot, Camarines Sur
          </li>
          {HOTLINE && (
            <li>
              <a href={`tel:${HOTLINE}`} className={`${LINK} inline-flex items-center gap-2`}>
                <Phone className="size-4 shrink-0" aria-hidden="true" />
                Call {formatPhoneNumber(HOTLINE)}
              </a>
            </li>
          )}
          {HOTLINE && (
            <li>
              <a href={`sms:${HOTLINE}`} className={`${LINK} inline-flex items-center gap-2`}>
                <MessageSquareText className="size-4 shrink-0" aria-hidden="true" />
                Text us
              </a>
            </li>
          )}
          {FACEBOOK && (
            <li>
              <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-2`}>
                <FacebookIcon className="size-4 shrink-0" />
                Message us on Facebook
              </a>
            </li>
          )}
        </Column>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-1 px-4 py-5 text-center text-caption text-white/60 sm:flex-row sm:justify-between sm:text-left">
          <p>© {YEAR} Super Sonic Delivery. All rights reserved.</p>
          <p>Made for Sipocot, Camarines Sur</p>
        </div>
      </div>
    </footer>
  )
}
