import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bike,
  Briefcase,
  Clock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Store,
  UtensilsCrossed,
  Wallet,
  Zap,
} from 'lucide-react'
import logo from '@shared/assets/logo.jpg'
import { HOME_BY_ROLE, useAuth } from '@shared/auth/AuthContext'
import FoodCarousel from '@shared/components/FoodCarousel'
import Marquee from '@shared/components/Marquee'
import { getCuisineTypes, getRestaurants } from '@api'
import { sortCuisines } from '@shared/utils/cuisines'

const ROLE_NAMES = { customer: 'customer', rider: 'rider', operator: 'operator', admin: 'admin' }
const NAV_HEIGHT = 64 // px, the top bar (h-16)

// "How it works": the three steps of an order
const STEPS = [
  { icon: UtensilsCrossed, title: 'Pick your food', text: 'Choose from Sipocot restaurants. Mix dishes from several stores in one cart.' },
  { icon: Store, title: 'We get it for you', text: 'A Sonic rider buys or picks up your order at the store, fresh and hot.' },
  { icon: Bike, title: 'Delivered to your door', text: 'Follow every step, from confirmed to on the way, right to your barangay.' },
]

// "Why Sonic"
const REASONS = [
  { icon: Zap, title: 'Fast local delivery', text: 'Riders who know every barangay and sitio of Sipocot.' },
  { icon: Store, title: 'Many stores, one order', text: 'Each extra store adds only a small fee.' },
  { icon: Wallet, title: 'Pay your way', text: 'Cash on delivery, GCash or QR Ph.' },
  { icon: PackageCheck, title: 'Know where your food is', text: 'Live order status and your rider’s location.' },
]

// The landing page at "/": shows the food Sonic delivers and leads customers to "Order food"; riders and staff have
// their own entries further down. Each link opens that role's section (its login page if not logged in).
// The food photos are the food categories' photos and the restaurant logos, read from the API (staff upload them), so
// new photos show here by themselves. While they load (the free server may need a few seconds to wake up) a placeholder
// keeps the space.
export default function Welcome() {
  const { user } = useAuth()
  const [foods, setFoods] = useState(null) // [{ key, image, title, text }] or null while loading
  const [restaurants, setRestaurants] = useState([])
  // The top bar sits on top of the page. While the blue hero is under it, the bar is see-through (white text, the
  // yellow button); once the page scrolls onto the white sections, it turns white with a shadow so it still reads as a
  // bar. The browser tells us when the hero leaves the space under the bar (IntersectionObserver: no work on every scroll).
  const heroRef = useRef(null)
  const [overHero, setOverHero] = useState(true)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOverHero(entry.isIntersecting), {
      rootMargin: `-${NAV_HEIGHT}px 0px 0px 0px`, // the screen without the bar: is any of the hero still below it?
    })
    observer.observe(heroRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    Promise.all([getCuisineTypes(), getRestaurants()]).then(([cuisines, stores]) => {
      const storeList = Array.isArray(stores) ? stores : []
      // Only categories that have a photo and at least one restaurant (like the Home tabs)
      const withStores = sortCuisines(Array.isArray(cuisines) ? cuisines : [])
        .map((c) => ({ ...c, count: storeList.filter((r) => r.cuisines.includes(c.cuisine_name)).length }))
        .filter((c) => c.image_url && c.count > 0)
      setFoods(
        withStores.map((c) => ({
          key: c.cuisine_id ?? c.cuisine_name,
          image: c.image_url,
          title: c.cuisine_name,
          text: c.count === 1 ? 'From 1 restaurant in Sipocot' : `From ${c.count} restaurants in Sipocot`,
        })),
      )
      setRestaurants(storeList.filter((r) => r.logo_url))
    })
  }, [])

  // The top bar's main button: yellow on the blue hero, blue on white
  const mainButton =
    'inline-flex h-10 items-center gap-1.5 rounded-full px-4 font-display text-small font-semibold transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2'
  const onBlue = 'bg-sonic-bolt text-sonic-ink hover:brightness-95 focus-visible:outline-white'
  const onWhite = 'bg-sonic-blue text-white hover:bg-sonic-blue-dark focus-visible:outline-sonic-blue'

  const orderButton =
    'inline-flex h-12 items-center justify-center gap-2 rounded-full bg-sonic-bolt px-6 font-display font-semibold text-sonic-ink shadow-card transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98]'

  return (
    <div className="flex min-h-screen flex-col bg-sonic-bg text-sonic-ink">
      {/* Top bar */}
      <nav
        className={`fixed inset-x-0 top-0 z-30 transition-[background-color,box-shadow] duration-300 ${
          overHero ? 'bg-transparent' : 'bg-white shadow-lg shadow-sonic-ink/10'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link to="/" aria-label="Super Sonic Delivery home" className="shrink-0">
            <img src={logo} alt="Super Sonic Delivery" className="aspect-video w-24 rounded-lg object-cover md:w-28" />
          </Link>
          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to={HOME_BY_ROLE[user.role]}
                className={`${mainButton} ${overHero ? onBlue : onWhite}`}
              >
                Continue as {user.full_name.split(' ')[0]}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/customer/login"
                  className={`inline-flex h-10 items-center rounded-full px-3 font-display text-small font-semibold transition focus-visible:outline-2 ${
                    overHero ? 'text-white hover:bg-white/15 focus-visible:outline-white' : 'text-sonic-ink hover:bg-sonic-blue-50 focus-visible:outline-sonic-blue'
                  }`}
                >
                  Log in
                </Link>
                <Link
                  to="/customer"
                  className={`${mainButton} ${overHero ? onBlue : onWhite}`}
                >
                  Order now
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero: the page's only gradient. Words and buttons on one side, the food carousel on the other. */}
      {/* pt-16: room for the top bar, which lies on top of the hero */}
      <header ref={heroRef} className="relative overflow-hidden bg-linear-135 from-sonic-blue to-sonic-violet pt-16 text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-sonic-bolt/20 blur-3xl md:size-96" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-sonic-sky/25 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-7 px-4 py-6 md:grid-cols-2 md:gap-12 md:py-16">
          <div className="text-center md:text-left">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-small font-medium">
              <MapPin className="size-4 text-sonic-bolt" aria-hidden="true" />
              Delivering in Sipocot, Camarines Sur
            </p>
            <h1 className="mt-4 font-display text-[34px] leading-[42px] font-bold md:text-[48px] md:leading-[56px]">
              Your favorite food, <span className="text-sonic-bolt">delivered lightning fast.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-md text-base text-white/85 md:mx-0 md:text-lg">
              Silog, milk tea, pizza, fried chicken and more from the restaurants you love, brought right to your barangay.
            </p>
            <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center md:justify-start">
              <Link to="/customer" className={`${orderButton} w-full sm:w-auto`}>
                <ShoppingBag className="size-5" aria-hidden="true" />
                Order food now
              </Link>
              {!user && (
                <Link
                  to="/customer/register"
                  className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/50 px-6 font-display font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
                >
                  Create an account
                </Link>
              )}
            </div>
            <p className="mt-5 flex items-center justify-center gap-2 text-small text-white/80 md:justify-start">
              <Clock className="size-4" aria-hidden="true" />
              Open every day, 7:30 AM – 8:30 PM
            </p>
          </div>

          {/* Phones: the food first (order-first), then the words; computers: side by side */}
          <div className="order-first mx-auto w-full max-w-md md:order-none md:max-w-none">
            {foods === null ? (
              <div className="flex aspect-4/3 w-full animate-pulse items-center justify-center rounded-3xl bg-white/10 md:aspect-square">
                <UtensilsCrossed className="size-12 text-white/40" aria-hidden="true" />
                <span className="sr-only">Loading the food we deliver…</span>
              </div>
            ) : foods.length > 0 ? (
              <FoodCarousel slides={foods} label="The food we deliver" />
            ) : null}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* What are you craving? A strip of food photos sliding by */}
        {foods?.length > 0 && (
          <section aria-labelledby="craving-title" className="py-10 md:py-14">
            <div className="mx-auto max-w-6xl px-4">
              <h2 id="craving-title" className="font-display text-h2 font-bold md:text-h1">
                What are you craving?
              </h2>
              <p className="mt-1 text-body text-sonic-muted">Tap a food to see the restaurants that serve it.</p>
            </div>
            <div className="mt-5">
              <Marquee label="Food categories">
                {foods.map((food) => (
                  <Link
                    key={food.key}
                    to="/customer"
                    className="group/card relative block h-40 w-56 shrink-0 overflow-hidden rounded-2xl bg-sonic-blue-50 shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue md:h-48 md:w-64"
                  >
                    <img src={food.image} alt="" loading="lazy" className="size-full object-cover transition duration-300 group-hover/card:scale-105" />
                    <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 font-display text-small font-semibold text-sonic-ink shadow-card">
                      {food.title}
                    </span>
                  </Link>
                ))}
              </Marquee>
            </div>
          </section>
        )}

        {/* How it works */}
        <section aria-labelledby="how-title" className="bg-white py-10 md:py-14">
          <div className="mx-auto max-w-6xl px-4">
            <h2 id="how-title" className="text-center font-display text-h2 font-bold md:text-h1">
              How it works
            </h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex items-start gap-4 rounded-2xl bg-sonic-bg p-5 text-left md:flex-col md:items-center md:p-6 md:text-center">
                  <span className="relative flex size-14 shrink-0 items-center justify-center rounded-full bg-sonic-blue text-white">
                    <step.icon className="size-7" aria-hidden="true" />
                    <span className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-sonic-bolt font-display text-caption font-bold text-sonic-ink">
                      {i + 1}
                    </span>
                  </span>
                  <span>
                    <h3 className="font-display text-h3 font-semibold md:mt-4">{step.title}</h3>
                    <p className="mt-1 text-body text-sonic-muted">{step.text}</p>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Partner restaurants: their logos sliding by */}
        {restaurants.length > 0 && (
          <section aria-labelledby="partners-title" className="py-10 md:py-14">
            <div className="mx-auto max-w-6xl px-4 text-center">
              <h2 id="partners-title" className="font-display text-h2 font-bold md:text-h1">
                {restaurants.length} partner restaurants
              </h2>
              <p className="mt-1 text-body text-sonic-muted">From local favorites to the big names, all in one app.</p>
            </div>
            <div className="mt-6">
              <Marquee label="Partner restaurants" reverse>
                {restaurants.map((r) => (
                  <Link
                    key={r.restaurant_id}
                    to={`/customer/restaurants/${r.restaurant_id}`}
                    className="flex w-36 shrink-0 flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-card transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
                  >
                    <img src={r.logo_url} alt="" loading="lazy" className="size-16 rounded-full object-cover ring-1 ring-sonic-border" />
                    <span className="line-clamp-2 text-center text-small font-semibold">{r.name}</span>
                  </Link>
                ))}
              </Marquee>
            </div>
          </section>
        )}

        {/* Why Sonic */}
        <section aria-labelledby="why-title" className="bg-white py-10 md:py-14">
          <div className="mx-auto max-w-6xl px-4">
            <h2 id="why-title" className="text-center font-display text-h2 font-bold md:text-h1">
              Why order with Sonic?
            </h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {REASONS.map((reason) => (
                <li key={reason.title} className="rounded-2xl border border-sonic-border p-5">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-sonic-bolt">
                    <reason.icon className="size-6 text-sonic-ink" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 font-display text-base font-semibold">{reason.title}</h3>
                  <p className="mt-1 text-small text-sonic-muted">{reason.text}</p>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex justify-center">
              <Link
                to="/customer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-sonic-blue px-8 font-display font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
              >
                <ShoppingBag className="size-5" aria-hidden="true" />
                Start your order
              </Link>
            </div>
          </div>
        </section>

        {/* Riders and staff */}
        <section aria-labelledby="team-title" className="py-10 md:py-14">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 md:grid-cols-2">
            <h2 id="team-title" className="sr-only">
              Riders and staff
            </h2>
            <Link
              to="/rider"
              className="flex items-center justify-between gap-4 rounded-2xl bg-sonic-ink p-6 text-white transition hover:bg-sonic-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
            >
              <span className="flex items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sonic-bolt text-sonic-ink">
                  <Bike className="size-6" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-display text-h3 font-semibold">Ride with Sonic</span>
                  <span className="block text-small text-white/75">Riders: log in, or apply to deliver with us</span>
                </span>
              </span>
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </Link>
            <div className="flex flex-col justify-center gap-3 rounded-2xl bg-white p-6 shadow-card">
              <p className="font-display font-semibold">Sonic staff</p>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/operator"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-sonic-bg font-display text-small font-semibold transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
                >
                  <Briefcase className="size-4" aria-hidden="true" />
                  Operator
                </Link>
                <Link
                  to="/admin"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-sonic-bg font-display text-small font-semibold transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
                >
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  Admin
                </Link>
              </div>
            </div>
          </div>
          {user && (
            <p className="mt-4 text-center text-small text-sonic-muted">You are logged in as a {ROLE_NAMES[user.role]}.</p>
          )}
        </section>
      </main>

      <footer className="bg-sonic-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-8 text-center md:flex-row md:justify-between md:text-left">
          <img src={logo} alt="Super Sonic Delivery" className="h-10 w-auto rounded-lg object-cover" />
          <p className="flex items-center gap-2 text-small text-white/75">
            <span className="size-2 rounded-full bg-green-500" aria-hidden="true" />
            Service hours: 7:30 AM – 8:30 PM · Sipocot, Camarines Sur
          </p>
        </div>
      </footer>
    </div>
  )
}
