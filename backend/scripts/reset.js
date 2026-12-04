// Rebuilds the database in DATABASE_URL: schema.sql (drops EVERY table), then a seed.
//
//   node scripts/reset.js start   blank start: db/start-data.js         (npm run db:reset, db:reset:clean)
//   node scripts/reset.js demo    full demo data from mock.js           (npm run db:reset:demo)
//   node scripts/reset.js schema  only the empty tables                 (npm run db:schema)
//   add --force to skip the safety check
//
// Safety check: now that the team enters real data by hand, a reset must not wipe it by accident. If the database
// already has any order, or more than one user, the reset stops and says what would be lost. --force erases anyway.
// (A fresh blank start has exactly one user and no orders, so resetting it again needs no --force.)
// The test database (scripts/test.js) always passes --force.

import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const SEEDS = { start: 'seed-start.js', demo: 'seed.js', schema: null }
const here = path.dirname(fileURLToPath(import.meta.url))

const mode = process.argv[2]
const force = process.argv.includes('--force')
if (!(mode in SEEDS)) {
  console.error('Usage: node scripts/reset.js start|demo|schema [--force]')
  process.exit(1)
}
if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL (see backend/.env.example)')

// How much real data would be lost. A database without our tables yet counts as empty.
async function whatWouldBeLost(client) {
  try {
    const { rows } = await client.query(
      'SELECT (SELECT count(*) FROM customer_orders)::int AS orders, (SELECT count(*) FROM users)::int AS users',
    )
    return rows[0]
  } catch (err) {
    if (err.code === '42P01') return { orders: 0, users: 0 } // undefined_table: a brand-new database
    throw err
  }
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
client.on('notice', () => {}) // hide "drop cascades to ..." notices
try {
  if (!force) {
    const { orders, users } = await whatWouldBeLost(client)
    if (orders > 0 || users > 1) {
      console.error(`This database has ${plural(orders, 'order', 'orders')} and ${plural(users, 'user', 'users')}.`)
      console.error('A reset erases all of it. Run again with --force to erase everything, e.g.: npm run db:reset -- --force')
      process.exitCode = 1
    }
  }
  if (process.exitCode !== 1) {
    await client.query(await readFile(path.join(here, '../db/schema.sql'), 'utf8'))
    console.log('Ran db/schema.sql (all tables recreated, empty)')
  }
} finally {
  await client.end()
}

// The seed runs as its own Node process with the same environment (works the same in PowerShell and bash).
if (process.exitCode !== 1 && SEEDS[mode]) {
  const seed = spawnSync(process.execPath, [path.join(here, SEEDS[mode])], { stdio: 'inherit', env: process.env })
  process.exitCode = seed.status ?? 1
}
