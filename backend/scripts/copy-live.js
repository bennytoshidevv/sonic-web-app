// Copies the live data (Supabase) into your LOCAL database, so you can test with the real restaurants, menus and orders.
//
//   npm run db:copy-live                 -> backs up the local database, then replaces its data with the live data
//   npm run db:copy-live -- --dry-run    -> only compares the two databases and shows the row counts (changes nothing)
//
// From: SUPABASE_DATABASE_URL (the live database). It is only READ: the connection is set to read-only.
// To:   DATABASE_URL, which must be a database on this computer (localhost). The script refuses anything else, so it
//       can never overwrite Supabase or Cloud SQL.
//
// Why not pg_dump? Supabase runs a newer PostgreSQL (17) than the one on our laptops (16), and pg_dump refuses to
// read a newer server. This script uses the `pg` library the API already uses, so it works with any version.
//
// Safe by design:
// - Both databases must have the same tables and columns (run the same migrations first); otherwise nothing is copied.
// - The local database is backed up first (npm run db:backup): undo with npm run db:restore -- backups/<that file>.
// - Everything is replaced in ONE transaction: if anything fails, the local database stays exactly as it was.
//
// The copy holds real customers' names, phone numbers, addresses and password hashes: keep it on your laptop.
// Log in locally with the live passwords. Photos keep their Supabase Storage links, so they show without copying files.

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dryRun = process.argv.includes('--dry-run')
const liveUrl = process.env.SUPABASE_DATABASE_URL
const localUrl = process.env.DATABASE_URL

function stop(message) {
  console.error(message)
  process.exit(1)
}

if (!liveUrl) stop('Set SUPABASE_DATABASE_URL in backend/.env (the live Supabase address, README "Shared database on Supabase").')
if (!localUrl) stop('Missing DATABASE_URL in backend/.env (your local database).')
const localHost = new URL(localUrl).hostname
if (!['localhost', '127.0.0.1', '::1'].includes(localHost)) {
  stop(`Refusing: DATABASE_URL points to "${localHost}", not to this computer. This command only writes to a local database.`)
}
if (liveUrl === localUrl) stop('Refusing: SUPABASE_DATABASE_URL and DATABASE_URL are the same database.')

// The Supabase address has sslrootcert=certs/supabase-ca.crt, a path inside backend/: run from there.
process.chdir(backend)
const live = new pg.Client({ connectionString: liveUrl })
const local = new pg.Client({ connectionString: localUrl })
await live.connect()
await local.connect()
await live.query('SET default_transaction_read_only = on') // this connection cannot change anything on Supabase

// 1. Same tables and columns on both sides? (A missing migration would make the copy fail half-way.)
async function columnsOf(db) {
  const { rows } = await db.query(`
    SELECT c.table_name, c.column_name, c.data_type
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
     ORDER BY c.table_name, c.ordinal_position`)
  const tables = {}
  for (const r of rows) (tables[r.table_name] ||= []).push(`${r.column_name} (${r.data_type})`)
  return tables
}
const liveTables = await columnsOf(live)
const localTables = await columnsOf(local)
const differences = []
for (const table of new Set([...Object.keys(liveTables), ...Object.keys(localTables)])) {
  if (!liveTables[table]) differences.push(`- ${table}: only in the local database`)
  else if (!localTables[table]) differences.push(`- ${table}: only in the live database`)
  else if (liveTables[table].join() !== localTables[table].join()) {
    differences.push(`- ${table}: different columns\n    live:  ${liveTables[table].join(', ')}\n    local: ${localTables[table].join(', ')}`)
  }
}
if (differences.length) {
  stop('The two databases have different tables or columns, so nothing was copied:\n' + differences.join('\n') +
    '\nRun the missing db:migrate:<name> on the side that is behind, then try again.')
}

// 2. Insert order: a table comes after the tables it points to (foreign keys), e.g. users before customer_orders.
const { rows: links } = await local.query(`
  SELECT child.relname AS child, parent.relname AS parent
    FROM pg_constraint fk
    JOIN pg_class child ON child.oid = fk.conrelid
    JOIN pg_class parent ON parent.oid = fk.confrelid
    JOIN pg_namespace ns ON ns.oid = child.relnamespace
   WHERE fk.contype = 'f' AND ns.nspname = 'public'`)
const order = []
const left = new Set(Object.keys(localTables))
while (left.size) {
  const ready = [...left].filter((t) => links.every((l) => l.child !== t || l.parent === t || !left.has(l.parent)))
  if (!ready.length) stop('Could not find an insert order for: ' + [...left].join(', '))
  for (const t of ready.sort()) {
    order.push(t)
    left.delete(t)
  }
}

// 3. Read the live rows, sorted by primary key (a row that points to another row of the same table comes after it).
const live_rows = {}
for (const table of order) {
  const { rows: key } = await live.query(`
    SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
     WHERE i.indrelid = $1::regclass AND i.indisprimary`, [`public."${table}"`])
  const orderBy = key.length ? ' ORDER BY ' + key.map((k) => `"${k.attname}"`).join(', ') : ''
  live_rows[table] = (await live.query(`SELECT * FROM public."${table}"${orderBy}`)).rows
}
await live.end()

const countLocal = async (table) => Number((await local.query(`SELECT count(*) FROM public."${table}"`)).rows[0].count)
console.log(`${'table'.padEnd(26)} ${'local now'.padStart(10)} ${'live'.padStart(8)}`)
for (const table of order) {
  console.log(`${table.padEnd(26)} ${String(await countLocal(table)).padStart(10)} ${String(live_rows[table].length).padStart(8)}`)
}
if (dryRun) {
  console.log('\nDry run: nothing was changed. Run without --dry-run to copy.')
  await local.end()
  process.exit(0)
}

// 4. Back up the local database first (the same as npm run db:backup).
console.log('\nBacking up the local database first:')
const backup = spawnSync(process.execPath, ['scripts/backup.js', 'backup'], { stdio: 'inherit', env: process.env })
if (backup.status !== 0) stop('The backup failed, so nothing was copied.')

// 5. Replace the local data in one transaction.
await local.query('BEGIN')
try {
  await local.query(`TRUNCATE ${order.map((t) => `public."${t}"`).join(', ')} RESTART IDENTITY CASCADE`)
  for (const table of order) {
    const rows = live_rows[table]
    for (let i = 0; i < rows.length; i += 500) {
      // json_populate_recordset turns the rows back into this table's own column types (enums, money, dates).
      await local.query(`INSERT INTO public."${table}" SELECT * FROM json_populate_recordset(NULL::public."${table}", $1)`,
        [JSON.stringify(rows.slice(i, i + 500))])
    }
  }
  // Each SERIAL id counter continues after the highest copied id, so new local rows don't get an id that is taken.
  const { rows: counters } = await local.query(`
    SELECT c.relname AS table_name, a.attname AS column_name,
           pg_get_serial_sequence('public.' || quote_ident(c.relname), a.attname) AS sequence
      FROM pg_class c
      JOIN pg_namespace ns ON ns.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE ns.nspname = 'public' AND c.relkind = 'r'
       AND pg_get_serial_sequence('public.' || quote_ident(c.relname), a.attname) IS NOT NULL`)
  for (const c of counters) {
    await local.query(`SELECT setval($1, COALESCE((SELECT max("${c.column_name}") FROM public."${c.table_name}"), 0) + 1, false)`, [c.sequence])
  }
  await local.query('COMMIT')
} catch (err) {
  await local.query('ROLLBACK')
  stop(`\nThe copy failed, so the local database was NOT changed: ${err.message}`)
}

// 6. Check: every table has as many rows as the live one.
let mismatches = 0
for (const table of order) {
  const n = await countLocal(table)
  if (n !== live_rows[table].length) {
    mismatches++
    console.log(`Different: ${table} has ${n} rows locally, ${live_rows[table].length} live`)
  }
}
await local.end()
console.log(mismatches ? '\nCopied, but see the differences above.' : `\nDone: the local database now has the live data (${order.length} tables).`)
