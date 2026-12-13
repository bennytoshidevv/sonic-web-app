import { useEffect, useState } from 'react'

// Skeleton loading: grey shapes where the page's content will appear, shown only while the page waits for the server
// (the page renders <PageSkeleton> instead of its content while its data is still loading, e.g. after a reload or while
// the free server wakes up). It appears after a short wait (SHOW_AFTER_MS), so a quick answer shows the page without
// a flicker. Screen readers hear the label ("Loading your orders…").

const SHOW_AFTER_MS = 200

// One grey block. className sets its size and shape.
export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-sonic-border/70 motion-reduce:animate-none ${className}`} />
}

// A white card like the app's cards, holding grey lines
function Card({ className = '', children }) {
  return <div className={`rounded-xl bg-white p-4 shadow-card ${className}`}>{children}</div>
}

const repeat = (n, render) => Array.from({ length: n }, (_, i) => render(i))

// Restaurant cards (customer Home, Favorites)
function Grid({ count = 6 }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {repeat(count, (i) => (
        <Card key={i} className="p-0">
          <Skeleton className="aspect-video w-full rounded-t-xl rounded-b-none" />
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </Card>
      ))}
    </div>
  )
}

// A restaurant's menu: cover photo, name, then dish cards
function Menu() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-40 w-full rounded-xl md:h-56" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <div className="flex gap-2">{repeat(4, (i) => <Skeleton key={i} className="h-9 w-24 rounded-full" />)}</div>
      <div className="grid gap-3 md:grid-cols-2">
        {repeat(6, (i) => (
          <Card key={i} className="flex gap-3">
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-5 w-1/4" />
            </div>
            <Skeleton className="size-24 shrink-0 rounded-xl" />
          </Card>
        ))}
      </div>
    </div>
  )
}

// A list of cards (orders, deliveries, history, notifications)
function List({ count = 4, compact = false }) {
  return (
    <div className="flex flex-col gap-3">
      {repeat(count, (i) => (
        <Card key={i} className={`flex items-center gap-3 ${compact ? 'p-3 shadow-none' : ''}`}>
          <Skeleton className={`shrink-0 rounded-full ${compact ? 'size-8' : 'size-12'}`} />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          {!compact && <Skeleton className="h-6 w-20 shrink-0 rounded-full" />}
        </Card>
      ))}
    </div>
  )
}

// One order or delivery: header card, progress, items, total, button
function Details() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Skeleton className="h-8 w-48" />
      <Card className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-40" />
      </Card>
      <Card className="flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        {repeat(4, (i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-5 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ))}
      </Card>
      <Card className="flex flex-col gap-3">
        <Skeleton className="h-6 w-36" />
        {repeat(3, (i) => (
          <div key={i} className="flex justify-between gap-4">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
        <Skeleton className="mt-1 h-10 w-full" />
      </Card>
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  )
}

// Staff pages (desktop-first): title, a filter bar and table rows
function Table({ rows = 6 }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-10 w-36 rounded-full" />
      </div>
      <div className="flex gap-2">{repeat(4, (i) => <Skeleton key={i} className="h-9 w-24 rounded-full" />)}</div>
      <Card className="flex flex-col gap-0 p-0">
        {repeat(rows, (i) => (
          <div key={i} className="flex items-center gap-4 border-b border-sonic-border px-4 py-4 last:border-b-0">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="hidden h-4 w-32 md:block" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </Card>
    </div>
  )
}

// Dashboards (rider Dashboard and Wallet, admin Reports): number tiles, then a list
function Dashboard() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-48" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {repeat(4, (i) => (
          <Card key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-7 w-1/2" />
          </Card>
        ))}
      </div>
      <Card className="flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-32 w-full" />
      </Card>
      <List count={3} />
    </div>
  )
}

// Forms (settings, address): labels and input boxes
function Form({ fields = 5 }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Skeleton className="h-8 w-48" />
      <Card className="flex flex-col gap-4">
        {repeat(fields, (i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
        <Skeleton className="h-12 w-full rounded-full" />
      </Card>
    </div>
  )
}

const VARIANTS = { grid: Grid, menu: Menu, list: List, details: Details, table: Table, dashboard: Dashboard, form: Form }

// <PageSkeleton variant="list" label="Loading your orders…" />  variant: grid | menu | list | details | table |
// dashboard | form. Extra props go to the shape (count, compact, rows, fields).
export default function PageSkeleton({ variant = 'list', label = 'Loading…', ...shapeProps }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  const Shape = VARIANTS[variant] ?? List
  return (
    <div role="status" aria-live="polite" className="w-full">
      <span className="sr-only">{label}</span>
      {show && <Shape {...shapeProps} />}
    </div>
  )
}

// Which page shape fits the address being opened (used before the page itself can load)
function variantForPath(path) {
  if (/^\/(operator|admin)/.test(path)) return /\/orders\/\d+/.test(path) ? 'details' : 'table'
  if (/^\/rider\/?$/.test(path) || /^\/rider\/wallet/.test(path)) return 'dashboard'
  if (/\/(orders|deliveries)\/\d+/.test(path) || /\/(cart|checkout)/.test(path)) return 'details'
  if (/\/restaurants\/\d+/.test(path)) return 'menu'
  if (/^\/customer\/?$/.test(path) || /\/favorites/.test(path)) return 'grid'
  return 'list'
}

// The whole app while the saved login is being checked with the server (AuthContext, e.g. after a reload): the top
// bar with the logo (staff: the dark sidebar) and the shape of the page being opened.
export function AppSkeleton({ logo }) {
  const path = window.location.pathname
  const staff = /^\/(operator|admin)/.test(path)
  const content = <PageSkeleton variant={variantForPath(path)} label="Loading Super Sonic Delivery…" />
  if (staff) {
    return (
      <div className="min-h-screen bg-sonic-bg lg:flex">
        <div className="flex h-16 items-center gap-3 bg-sonic-ink px-4 lg:fixed lg:inset-y-0 lg:h-auto lg:w-64 lg:flex-col lg:items-start lg:py-6">
          <img src={logo} alt="" className="aspect-[2/1] h-11 rounded-md bg-white object-cover lg:h-14" />
          <div className="hidden w-full flex-col gap-3 pt-6 lg:flex">
            {repeat(6, (i) => <span key={i} className="block h-9 w-full animate-pulse rounded-lg bg-white/10 motion-reduce:animate-none" />)}
          </div>
        </div>
        <main className="flex-1 p-4 md:p-6 lg:ml-64 lg:p-8">{content}</main>
      </div>
    )
  }
  return (
    <div className="min-h-screen bg-sonic-bg">
      <div className="sticky top-0 bg-white shadow-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
          <img src={logo} alt="" className="aspect-[2/1] h-11 object-cover md:h-12" />
          <Skeleton className="h-10 w-40 rounded-full" />
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 pt-4 md:px-6 md:pt-6 lg:px-8">{content}</main>
    </div>
  )
}
