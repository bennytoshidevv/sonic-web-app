// Adds the restaurants and menus of db/menus/sipocot-menus.txt to the database, the same way staff do it by hand:
// it logs in as an operator/admin and calls the API of the Restaurants and Menus pages
// (POST /api/uploads/restaurants, POST /api/staff/restaurants, POST /api/staff/menus/...).
// So every row gets the same checks and the same audit_logs entry as when someone types it in.
//
//   npm run import:menus                 the backend must be running (npm run dev:backend)
//   npm run import:menus -- --dry-run    only read the file and show what it contains; nothing is sent
//
// Options (environment variables, e.g. in backend/.env):
//   IMPORT_API_URL   default http://localhost:<PORT or 4000>
//   IMPORT_EMAIL     default admin@sonic.ph
//   IMPORT_PASSWORD  default ADMIN_PASSWORD, or sonic1234 on a local API only
//
// Safe to run again: a restaurant, category or item that already exists (same name, any upper/lower case) is skipped.
// It never changes or deletes anything. A restaurant that already exists keeps its own details (address, logo, ...);
// only its missing categories and items are added. New restaurants start closed (like on the Restaurants page),
// with address "Sipocot, Camarines Sur" and no opening hours: staff fill those in before opening them.

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_FILE = path.join(backend, 'db/menus/sipocot-menus.txt')
const LOGO_DIR = path.join(backend, 'db/menus/logos')
const DEFAULT_ADDRESS = 'Sipocot, Camarines Sur'
const dryRun = process.argv.includes('--dry-run')

// ---------- Reading the file (format explained at the top of sipocot-menus.txt) ----------

// "69 / 79" with sizes [16oz, 22oz] -> [{ label: '16oz', price: 69 }, ...]; "Slice: 150 / Whole: 1050" names its own sizes
function readPrices(text, sizes, where) {
  const parts = text.split('/').map((p) => p.trim())
  const prices = parts.map((part, i) => {
    const labelled = part.match(/^(.+?):\s*([\d.,]+)$/)
    const label = labelled ? labelled[1].trim() : parts.length > 1 ? sizes[i] : null
    const price = Number((labelled ? labelled[2] : part).replace(/,/g, ''))
    if (!(price > 0)) throw new Error(`${where}: "${part}" is not a price`)
    if (parts.length > 1 && !label) throw new Error(`${where}: ${parts.length} prices but the category has no "sizes:" line`)
    return { label, price }
  })
  if (!prices.some((p) => /:/.test(text)) && parts.length > 1 && parts.length !== sizes.length) {
    throw new Error(`${where}: ${parts.length} prices but ${sizes.length} sizes`)
  }
  return prices
}

function parseMenus(text) {
  const restaurants = []
  let restaurant = null
  let category = null
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    const where = `sipocot-menus.txt line ${index + 1}`
    if (!line || line.startsWith('//')) return
    if (line.startsWith('## ')) {
      if (!restaurant) throw new Error(`${where}: a category before the first restaurant`)
      category = { name: line.slice(3).trim(), sizes: [], pattern: '{}', items: [] }
      restaurant.categories.push(category)
    } else if (line.startsWith('# ')) {
      restaurant = { name: line.slice(2).trim(), address: DEFAULT_ADDRESS, type: 'to_buy', description: null, logo: null, cuisines: [], categories: [] }
      category = null
      restaurants.push(restaurant)
    } else if (/^(logo|cuisines|address|type|description|sizes|name):/.test(line)) {
      const [, key, value] = line.match(/^(\w+):\s*(.*)$/)
      if (key === 'sizes') category.sizes = value.split('/').map((s) => s.trim())
      else if (key === 'name') category.pattern = value
      else if (key === 'cuisines') restaurant.cuisines = value.split(',').map((s) => s.trim())
      else restaurant[key] = value
    } else {
      if (!category) throw new Error(`${where}: an item before the first category`)
      const [rawName, priceText, description] = line.split('|').map((s) => s.trim())
      if (!priceText) throw new Error(`${where}: missing "| price"`)
      const literal = rawName.startsWith('!')
      const baseName = literal ? rawName.slice(1).trim() : category.pattern.replace('{}', rawName)
      for (const { label, price } of readPrices(priceText, category.sizes, where)) {
        category.items.push({ name: label ? `${baseName} (${label})` : baseName, price, description: description || null })
      }
    }
  })
  return restaurants
}

// ---------- Talking to the API ----------

const port = process.env.PORT || 4000
const apiUrl = (process.env.IMPORT_API_URL || `http://localhost:${port}`).replace(/\/$/, '')
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(apiUrl)
let token = null

async function api(method, route, body) {
  const isForm = body instanceof FormData
  const res = await fetch(`${apiUrl}/api${route}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && !isForm && { 'Content-Type': 'application/json' }) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${route} -> ${res.status} ${data.error ?? ''} ${data.message ?? ''}`.trim())
  return data
}

const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
async function uploadLogo(file) {
  const bytes = await readFile(path.join(LOGO_DIR, file))
  const form = new FormData()
  form.append('photo', new Blob([bytes], { type: TYPES[path.extname(file).toLowerCase()] }), file)
  return (await api('POST', '/uploads/restaurants', form)).url
}

const key = (name) => name.trim().toLowerCase()

async function importRestaurant(r, existing, cuisineIds, count) {
  let restaurant = existing.get(key(r.name))
  if (restaurant) {
    console.log(`= ${r.name}: already there, adding what is missing`)
  } else {
    const logo_url = r.logo ? await uploadLogo(r.logo) : undefined
    const body = {
      name: r.name,
      address: r.address,
      description: r.description,
      fulfillment_type: r.type,
      cuisine_ids: r.cuisines.map((c) => cuisineIds.get(key(c))),
      hours: [],
      ...(logo_url && { logo_url }),
    }
    restaurant = (await api('POST', '/staff/restaurants', body)).restaurant
    count.restaurants++
    console.log(`+ ${r.name}${logo_url ? ' (with logo)' : ''}`)
  }

  const menu = await api('GET', `/staff/menus/${restaurant.restaurant_id}`)
  const categories = new Map(menu.map((c) => [key(c.category_name), c]))
  const itemNames = new Set(menu.flatMap((c) => c.items.map((i) => key(i.name))))
  for (const c of r.categories) {
    const newItems = c.items.filter((i) => !itemNames.has(key(i.name)))
    count.skipped += c.items.length - newItems.length
    if (newItems.length === 0) continue
    let category = categories.get(key(c.name))
    if (!category) {
      category = (await api('POST', `/staff/menus/${restaurant.restaurant_id}/categories`, { category_name: c.name })).category
      categories.set(key(c.name), category)
      count.categories++
    }
    for (const item of newItems) {
      await api('POST', '/staff/menus/items', { menu_category_id: category.menu_category_id, ...item, is_available: true })
      itemNames.add(key(item.name))
      count.items++
    }
  }
}

// ---------- Main ----------

const restaurants = parseMenus(await readFile(DATA_FILE, 'utf8'))
const itemCount = restaurants.reduce((n, r) => n + r.categories.reduce((m, c) => m + c.items.length, 0), 0)
console.log(`Read ${restaurants.length} restaurants, ${itemCount} items from db/menus/sipocot-menus.txt`)

// Same name twice in one restaurant would be skipped silently by the "already there" rule: catch it here instead.
for (const r of restaurants) {
  const seen = new Set()
  for (const item of r.categories.flatMap((c) => c.items)) {
    if (seen.has(key(item.name))) throw new Error(`${r.name}: "${item.name}" is listed twice`)
    seen.add(key(item.name))
  }
}

if (dryRun) {
  for (const r of restaurants) {
    const n = r.categories.reduce((m, c) => m + c.items.length, 0)
    console.log(`  ${r.name}: ${r.categories.length} categories, ${n} items${r.logo ? `, logo ${r.logo}` : ''}`)
  }
  console.log('Dry run: nothing was sent.')
  process.exit(0)
}

const email = process.env.IMPORT_EMAIL || 'admin@sonic.ph'
const password = process.env.IMPORT_PASSWORD || process.env.ADMIN_PASSWORD || (isLocal ? 'sonic1234' : '')
if (!password) throw new Error('Set IMPORT_PASSWORD (the staff password) to import into a non-local API')
token = (await api('POST', '/auth/login', { email, password })).token
console.log(`Logged in at ${apiUrl} as ${email}`)

const cuisineIds = new Map((await api('GET', '/cuisine-types')).map((c) => [key(c.cuisine_name), c.cuisine_id]))
for (const r of restaurants) {
  const unknown = r.cuisines.filter((c) => !cuisineIds.has(key(c)))
  if (unknown.length) throw new Error(`${r.name}: unknown cuisine ${unknown.join(', ')} (see Settings)`)
}

const existing = new Map((await api('GET', '/staff/restaurants')).map((r) => [key(r.name), r]))
const count = { restaurants: 0, categories: 0, items: 0, skipped: 0 }
for (const r of restaurants) await importRestaurant(r, existing, cuisineIds, count)
console.log(
  `Done: ${count.restaurants} restaurants, ${count.categories} categories and ${count.items} items added` +
    (count.skipped ? `; ${count.skipped} items were already there` : '') +
    '. New restaurants are closed and have no opening hours yet: set them on the Restaurants page.',
)
