// Adds the menu item photos listed in db/menus/sipocot-photos.txt, the same way staff do it on the Menus page:
// download the photo from the team's Google Drive, upload it (POST /api/uploads/menu-items), then save its URL on
// the item (PUT /api/staff/menus/items/:id). So every change gets the same checks and audit_logs entry.
//
//   npm run import:photos                 the backend must be running (npm run dev:backend); run import:menus first
//   npm run import:photos -- --dry-run    only read the file and check it against the database; nothing is changed
//
// Options (IMPORT_API_URL, IMPORT_EMAIL, IMPORT_PASSWORD): see import-api.js.
//
// Safe to run again: an item that already has a photo keeps it (never replaced), so photos staff chose by hand stay.
// "Item name" in the file also covers its size variants ("Avocado Milk Tea" -> "Avocado Milk Tea (16oz)", "(22oz)").

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { api, key, login, uploadPhoto } from './import-api.js'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_FILE = path.join(backend, 'db/menus/sipocot-photos.txt')
const dryRun = process.argv.includes('--dry-run')
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']) // what the upload accepts

// "# Restaurant", "## Category", "Item name | drive file id" -> [{ restaurant, category, name, fileId }]
function parsePhotos(text) {
  const rows = []
  let restaurant = null
  let category = null
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    const where = `sipocot-photos.txt line ${index + 1}`
    if (!line || line.startsWith('//')) return
    if (line.startsWith('## ')) category = line.slice(3).trim()
    else if (line.startsWith('# ')) [restaurant, category] = [line.slice(2).trim(), null]
    else {
      const [name, fileId] = line.split('|').map((s) => s.trim())
      if (!restaurant || !category || !name || !fileId) throw new Error(`${where}: expected "Item name | file id" under # and ##`)
      rows.push({ restaurant, category, name, fileId })
    }
  })
  return rows
}

// The item itself, or one of its size variants: "Avocado Milk Tea (16oz)" matches "Avocado Milk Tea".
const sameItem = (itemName, name) => key(itemName) === key(name) || key(itemName.replace(/\s*\([^)]*\)\s*$/, '')) === key(name)

// Public Drive file -> { bytes, type }. Drive sometimes drops a connection: try a few times before giving up.
async function download(fileId) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`https://drive.google.com/uc?export=download&id=${fileId}`)
      const type = (res.headers.get('content-type') ?? '').split(';')[0]
      if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`)
      return { bytes: Buffer.from(await res.arrayBuffer()), type }
    } catch (error) {
      if (attempt === 4) throw new Error(`Drive file ${fileId}: ${error.message}`)
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
}

// ---------- Main ----------

const rows = parsePhotos(await readFile(DATA_FILE, 'utf8'))
console.log(`Read ${rows.length} photos for ${new Set(rows.map((r) => r.restaurant)).size} restaurants from db/menus/sipocot-photos.txt`)

await login()
const restaurants = new Map((await api('GET', '/staff/restaurants')).map((r) => [key(r.name), r]))
const count = { added: 0, kept: 0, missing: [] }

for (const restaurantName of new Set(rows.map((r) => r.restaurant))) {
  const restaurant = restaurants.get(key(restaurantName))
  const mine = rows.filter((r) => r.restaurant === restaurantName)
  if (!restaurant) {
    count.missing.push(`${restaurantName} (restaurant not found: run npm run import:menus first)`)
    continue
  }
  const menu = await api('GET', `/staff/menus/${restaurant.restaurant_id}`)
  let added = 0
  for (const row of mine) {
    const category = menu.find((c) => key(c.category_name) === key(row.category))
    const items = (category?.items ?? []).filter((i) => i.is_active !== false && sameItem(i.name, row.name))
    if (items.length === 0) {
      count.missing.push(`${restaurantName} / ${row.category} / ${row.name}`)
      continue
    }
    const todo = items.filter((i) => !i.photo_url)
    count.kept += items.length - todo.length
    if (todo.length === 0 || dryRun) {
      if (dryRun) count.added += todo.length
      continue
    }
    const { bytes, type } = await download(row.fileId)
    if (!ALLOWED.has(type)) {
      count.missing.push(`${restaurantName} / ${row.name} (photo is ${type}, upload takes JPG/PNG/WEBP)`)
      continue
    }
    const photo_url = await uploadPhoto('menu-items', bytes, type, `${row.fileId}.${type.split('/')[1]}`)
    for (const item of todo) {
      // The edit form sends every field; only photo_url is new.
      const { menu_category_id, name, description, price, is_available } = item
      await api('PUT', `/staff/menus/items/${item.item_id}`, { menu_category_id, name, description, price, is_available, photo_url })
      added++
    }
  }
  count.added += added
  if (!dryRun) console.log(`+ ${restaurantName}: ${added} items got a photo`)
}

console.log(
  `${dryRun ? 'Dry run: would add' : 'Done: added'} a photo to ${count.added} items` +
    (count.kept ? `; ${count.kept} already had one (kept)` : '') +
    (count.missing.length ? `; ${count.missing.length} not found:\n  ${count.missing.join('\n  ')}` : '.'),
)
