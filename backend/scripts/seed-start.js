// Loads the blank start (db/start-data.js) into an EMPTY database: one admin, one restaurant with its menu,
// and the settings. Everything in one transaction: if one insert fails, nothing is saved.
// Ids come from the database (SERIAL); rows that point to each other use the ids the inserts return.
//
// Usage: npm run db:reset   (runs schema.sql first, then this script)
//
// Admin password: ADMIN_PASSWORD from the environment. Without it, the local demo password is used on a local
// database only (with a warning to change it); on any other host, e.g. Cloud SQL, the script refuses to run.

import bcrypt from 'bcryptjs'
import pg from 'pg'
import * as start from '../db/start-data.js'

const LOCAL_PASSWORD = 'sonic1234'
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]']

if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL (see backend/.env.example)')

// The host in DATABASE_URL. A Cloud SQL socket (?host=/cloudsql/...), or an address this can't read, counts as "not local".
function databaseHost(url) {
  try {
    const parsed = new URL(url)
    return parsed.searchParams.get('host') || parsed.hostname
  } catch {
    return 'an unreadable address'
  }
}

function adminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD
  const host = databaseHost(process.env.DATABASE_URL)
  if (!LOCAL_HOSTS.includes(host)) {
    console.error(`Refusing to seed ${host} without ADMIN_PASSWORD: a real database needs a real admin password.`)
    console.error('Set ADMIN_PASSWORD (see backend/.env.example) and run again. Nothing was saved.')
    process.exit(1)
  }
  console.warn(`  Warning: ADMIN_PASSWORD is not set, so the admin password is "${LOCAL_PASSWORD}" (local database only).`)
  console.warn('  Change it after the first login: "Change password" (key icon in the top bar).')
  return LOCAL_PASSWORD
}

const password = adminPassword()
if (password.length < 8) {
  console.error('ADMIN_PASSWORD must have at least 8 characters (the same rule as the app). Nothing was saved.')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query("SET TIME ZONE 'Asia/Manila'") // effective_from has no zone: it means Philippine time

// INSERT one row and return it
async function insert(table, row) {
  const columns = Object.keys(row)
  const { rows } = await client.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(row),
  )
  return rows[0]
}

try {
  await client.query('BEGIN')

  const admin = await insert('users', {
    ...start.admin,
    password_hash: await bcrypt.hash(password, 10),
    role: 'admin',
    account_status: 'active',
  })

  for (const b of start.barangays) await insert('barangays', b)
  const cuisineIds = new Map()
  for (const name of start.cuisineTypes) cuisineIds.set(name, (await insert('cuisine_types', { cuisine_name: name })).cuisine_id)
  await insert('rate_settings', { ...start.rateSetting, created_by: admin.user_id })
  for (const t of start.gasAllowanceTiers) await insert('gas_allowance_tiers', t)
  for (const d of start.deductionTypes) await insert('deduction_types', d)

  const { cuisines, hours, menu, ...restaurantRow } = start.restaurant
  const restaurant = await insert('restaurants', restaurantRow)
  for (const name of cuisines) {
    if (!cuisineIds.has(name)) throw new Error(`start-data.js: cuisine "${name}" is not in cuisineTypes`)
    await insert('restaurant_cuisines', { restaurant_id: restaurant.restaurant_id, cuisine_id: cuisineIds.get(name) })
  }
  for (const h of hours) await insert('restaurant_hours', { restaurant_id: restaurant.restaurant_id, ...h })
  let itemCount = 0
  for (const [index, category] of menu.entries()) {
    const row = await insert('menu_categories', {
      restaurant_id: restaurant.restaurant_id,
      category_name: category.category_name,
      display_order: index + 1,
    })
    for (const item of category.items) {
      await insert('menu_items', { menu_category_id: row.menu_category_id, ...item })
      itemCount++
    }
  }

  await client.query('COMMIT')
  console.log(`  users: 1 (${admin.email}, admin)`)
  console.log(`  restaurants: 1 (${restaurant.name}, ${menu.length} categories, ${itemCount} items)`)
  console.log(
    `  settings: ${start.barangays.length} barangays, ${start.cuisineTypes.length} cuisines, 1 rate, ` +
      `${start.gasAllowanceTiers.length} gas tiers, ${start.deductionTypes.length} deduction types`,
  )
  console.log(`Blank start ready. Log in at /admin/login as ${admin.email}, then follow "First-time setup" in README.md.`)
} catch (err) {
  await client.query('ROLLBACK')
  console.error('Seed failed, nothing was saved:', err.message, err.detail ?? '')
  process.exitCode = 1
} finally {
  await client.end()
}
