// Sizes of one dish, worked out from the menu item names: "Americano (16oz)" + "Americano (22oz)" become one dish
// "Americano" with the sizes "16oz" and "22oz" (menu_items.variant_group / variant_name). The customer then sees
// one card and picks the size.
//
//   npm run tag:variants                 preview: shows the dishes it found, changes nothing
//   npm run tag:variants -- --apply      saves them
//
// A name is split into dish + size in two ways:
//   1. the part in brackets at the end:  "Biggs Cajun (2pcs)"      → "Biggs Cajun" + "2pcs"
//   2. a size word and what follows:     "Wonton Mami Large with Drink" → "Wonton Mami" + "Large with Drink"
// Items are grouped only inside one menu category, and only when at least 2 items share the dish name, so a lone
// "Iced Tea (Bottle)" stays a single item. Items that are not in a group are not changed, so sizes staff set by hand
// (Menus > item > "Sizes of one dish") are kept. Running it again sets the same values.
//
// Uses DATABASE_URL from backend/.env (or the environment). Plain SQL in one transaction.
import pg from 'pg'

const SIZE_WORDS = String.raw`small|medium|large|regular|grande|tall|venti|solo|family|jumbo|mini|xl|half|whole|single|double|\d+\s*(?:oz|pcs?|pieces?|ml|l|liters?|inch(?:es)?|in|")`
// Names that look like sizes but are different products or meals (checked by hand, Dec 7, 2026): never grouped.
const NOT_SIZES = ['tera mix of 3', 'yangnyeom']

const IN_BRACKETS = /^(.+?)\s*\(([^()]+)\)\s*$/
const SIZE_AT_END = new RegExp(String.raw`^(.+?)\s+-?\s*((?:${SIZE_WORDS})\b.*)$`, 'i')

// "Americano (16oz)" → { dish: 'Americano', size: '16oz' }, or null when the name has no size part
export function splitName(name) {
  const match = name.trim().match(IN_BRACKETS) || name.trim().match(SIZE_AT_END)
  if (!match) return null
  const dish = match[1].replace(/\s*-\s*$/, '').trim()
  const size = match[2].trim()
  if (!dish || !size || size.length > 50 || dish.length > 150 || NOT_SIZES.includes(dish.toLowerCase())) return null
  return { dish, size }
}

async function main() {
  const apply = process.argv.includes('--apply')
  if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL (see backend/.env.example)')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rows } = await client.query(
      `SELECT i.item_id, i.name, i.price, i.menu_category_id, r.name AS restaurant
         FROM menu_items i
         JOIN menu_categories c ON c.menu_category_id = i.menu_category_id
         JOIN restaurants r ON r.restaurant_id = c.restaurant_id
        WHERE i.is_active
        ORDER BY r.name, i.price, i.item_id`,
    )

    // category + dish (lower case) → the items
    const groups = new Map()
    for (const item of rows) {
      const parts = splitName(item.name)
      if (!parts) continue
      const key = `${item.menu_category_id}|${parts.dish.toLowerCase()}`
      if (!groups.has(key)) groups.set(key, { dish: parts.dish, restaurant: item.restaurant, items: [] })
      groups.get(key).items.push({ ...item, size: parts.size })
    }
    // Only real groups: 2 or more items with different sizes
    const found = [...groups.values()].filter((g) => g.items.length > 1 && new Set(g.items.map((i) => i.size.toLowerCase())).size === g.items.length)

    for (const g of found) console.log(`${g.restaurant}: ${g.dish} → ${g.items.map((i) => `${i.size} ₱${i.price}`).join(' | ')}`)
    const itemCount = found.reduce((sum, g) => sum + g.items.length, 0)
    console.log(`\n${found.length} dishes with sizes (${itemCount} items).`)

    if (!apply) {
      console.log('Preview only. Run "npm run tag:variants -- --apply" to save.')
      return
    }
    await client.query('BEGIN')
    for (const g of found) {
      for (const item of g.items) {
        await client.query('UPDATE menu_items SET variant_group = $2, variant_name = $3, updated_at = now() WHERE item_id = $1', [
          item.item_id,
          g.dish,
          item.size,
        ])
      }
    }
    await client.query('COMMIT')
    console.log('Saved.')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    await client.end()
  }
}

await main()
