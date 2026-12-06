// Food category tags ("cuisines") for every restaurant, worked out from its menu.
//
//   npm run tag:cuisines                 preview: shows the tags each restaurant would get, changes nothing
//   npm run tag:cuisines -- --apply      saves them
//
// 1. The category list becomes exactly CATEGORIES below (the Home page tabs, in this order). Categories that are
//    not in the list (e.g. the old "Fast food", "Desserts", or ones staff added later) are removed, with their tags.
//    Photos (image_url) of the categories in the list are kept.
// 2. Each restaurant gets the categories whose keywords appear on its menu. A category counts when:
//      - the restaurant's name or one of its menu sections has a keyword ("Takoyaki", "Ejeli Ice Cream"), or
//      - at least 3 of its menu items have one (so two coffees on a burger menu don't make it a coffee shop).
//    --apply replaces each restaurant's tags with these. Operators can still change them by hand afterwards
//    (Restaurants > edit > Cuisines); running this again would overwrite those changes.
//
// Uses DATABASE_URL from backend/.env (or the environment). Plain SQL in one transaction.
import pg from 'pg'

// name → keywords (lower case). A keyword starting with "!" excludes: "cake" but not "pancake".
const CATEGORIES = [
  ['Chicken', ['chicken', 'chickenjoy', 'inasal', 'wings', 'manok', 'nuggets', 'mcchicken']],
  ['Pizza', ['pizza', '!pizza bread']],
  ['Burgers', ['burger', 'big mac', 'quarter pounder', 'yumburger', '!burger steak']],
  ['Cakes', ['cake', 'cheesecake', 'cake roll', 'brownie', '!pancake', '!milk tea', '!liter']],
  ['Milk tea', ['milk tea', 'milktea', 'boba', 'pearl', 'wintermelon', 'okinawa']],
  ['Coffee', ['coffee', 'espresso', 'latte', 'americano', 'cappuccino', 'macchiato', 'mocha', 'cold brew', 'frappuccino', 'mccafé', 'mccafe']],
  ['Filipino', ['adobo', 'sinigang', 'kare-kare', 'kare kare', 'bulalo', 'lechon', 'liempo', 'inasal', 'pancit', 'palabok', 'lumpia',
    'tinola', 'dinuguan', 'bistek', 'kaldereta', 'caldereta', 'menudo', 'tapa', 'longganisa', 'bicol express', 'laing', 'pinakbet',
    'ensalada', 'halo-halo', 'halo halo', 'sisig', 'silog', 'bilao', 'pinoy', 'tilapia', 'bangus', 'chopsuey', 'mami', 'lomi', 'arroz caldo', 'goto']],
  ['Fried chicken', ['fried chicken', 'chickenjoy', 'chicken joy', 'crispy chicken', 'chicken mcdo', 'chicken pops', 'chicken in a box', 'fried chix', 'chicken skin']],
  ['Shawarma', ['shawarma']],
  ['Fries', ['fries', 'french fries', 'potato', 'spud']],
  ['Takoyaki', ['takoyaki']],
  ['Ramen', ['ramen', 'ramyeon', 'ramyun']],
  ['Donut', ['donut', 'doughnut']],
  ['Sushi', ['sushi', 'maki', 'california roll', 'sashimi']],
  ['Sisig', ['sisig']],
  ['Ice cream', ['ice cream', 'sundae', 'mcflurry', 'gelato', 'sorbetes', 'float']],
  ['Korean snacks', ['tteokbokki', 'kimchi', 'corndog', 'corn dog', 'kimbap', 'gimbap', 'odeng', 'bibimbap', 'samgyup', 'japchae']],
  ['Silog', ['silog']],
  ['Lomi', ['lomi']],
]

function hits(text, keywords) {
  const t = text.toLowerCase()
  if (keywords.some((k) => k.startsWith('!') && t.includes(k.slice(1)))) return false
  return keywords.some((k) => !k.startsWith('!') && t.includes(k))
}

// The categories one restaurant gets: { restaurant name, menu section names, item names } → [category names]
function categoriesFor({ name, sections, items }) {
  return CATEGORIES.filter(([, keywords]) => {
    if (hits(name, keywords) || sections.some((s) => hits(s, keywords))) return true
    return items.filter((i) => hits(i, keywords)).length >= 3
  }).map(([category]) => category)
}

{
  const apply = process.argv.includes('--apply')
  if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL (see backend/.env.example)')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rows: restaurants } = await client.query(`
      SELECT r.restaurant_id, r.name,
             COALESCE((SELECT array_agg(c.category_name) FROM menu_categories c
                        WHERE c.restaurant_id = r.restaurant_id AND c.is_active), '{}') AS sections,
             COALESCE((SELECT array_agg(i.name) FROM menu_items i JOIN menu_categories c USING (menu_category_id)
                        WHERE c.restaurant_id = r.restaurant_id AND c.is_active AND i.is_active), '{}') AS items
        FROM restaurants r WHERE r.is_active ORDER BY r.name`)

    const plan = restaurants.map((r) => ({ ...r, categories: categoriesFor(r) }))
    for (const r of plan) console.log(`${r.name.padEnd(36)} ${r.categories.join(', ') || '(none)'}`)
    for (const [category] of CATEGORIES) {
      const count = plan.filter((r) => r.categories.includes(category)).length
      if (count === 0) console.log(`  note: no restaurant is tagged "${category}" yet (its tab will be empty)`)
    }
    if (!apply) {
      console.log('\nPreview only. Save with: npm run tag:cuisines -- --apply')
    } else {
      await client.query('BEGIN')
      const names = CATEGORIES.map(([category]) => category)
      // Keep the ids of categories that already exist (matched without caring about upper/lower case).
      for (const name of names) {
        const { rowCount } = await client.query('UPDATE cuisine_types SET cuisine_name = $1 WHERE lower(cuisine_name) = lower($1)', [name])
        if (rowCount === 0) await client.query('INSERT INTO cuisine_types (cuisine_name) VALUES ($1)', [name])
      }
      await client.query(
        'DELETE FROM restaurant_cuisines WHERE cuisine_id IN (SELECT cuisine_id FROM cuisine_types WHERE NOT (cuisine_name = ANY($1)))',
        [names],
      )
      await client.query('DELETE FROM cuisine_types WHERE NOT (cuisine_name = ANY($1))', [names])
      for (const r of plan) {
        await client.query('DELETE FROM restaurant_cuisines WHERE restaurant_id = $1', [r.restaurant_id])
        await client.query(
          `INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id)
           SELECT $1, cuisine_id FROM cuisine_types WHERE cuisine_name = ANY($2)`,
          [r.restaurant_id, r.categories],
        )
      }
      await client.query('COMMIT')
      console.log(`\nSaved: ${names.length} categories, tags for ${plan.length} restaurants.`)
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    await client.end()
  }
}
