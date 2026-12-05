// Checks the team's shared Supabase project and prepares its photo bucket. Changes no table and no data.
//
//   npm run supabase:check
//
// Reads from backend/.env:
//   SUPABASE_DATABASE_URL  the Session pooler address (with sslmode=verify-full&sslrootcert=...); falls back to DATABASE_URL
//   SUPABASE_URL           https://<project>.supabase.co
//   SUPABASE_SECRET_KEY    the secret key (sb_secret_... or the older service_role key); backend only, never in the website
//   SUPABASE_BUCKET        default "photos"
//
// What it does:
//   1. Database: connects (encrypted), shows the PostgreSQL version and whether the tables exist yet.
//   2. Data API: warns if it is still on (it would let anyone with the project's public key read our tables).
//   3. Photos: creates the public bucket if it is missing (2 MB, JPG/PNG/WEBP, like our upload rule), then uploads a
//      tiny test picture, opens it the way a customer's browser would (no key), and deletes it again.

import pg from 'pg'

const dbUrl = process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL
const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '')
const secretKey = process.env.SUPABASE_SECRET_KEY || ''
const bucket = process.env.SUPABASE_BUCKET || 'photos'
const auth = { apikey: secretKey, Authorization: `Bearer ${secretKey}` }
let problems = 0

const ok = (text) => console.log(`  OK   ${text}`)
const bad = (text) => {
  problems++
  console.log(`  FIX  ${text}`)
}

// ---------- 1. Database ----------
async function checkDatabase() {
  console.log('Database')
  if (!dbUrl) return bad('Set SUPABASE_DATABASE_URL in backend/.env (Connect > Session pooler)')
  const host = new URL(dbUrl).hostname
  if (!/supabase/.test(host)) console.log(`  (checking ${host}: that is not a Supabase address)`)
  if (!/sslmode=/.test(dbUrl)) bad('Add ?sslmode=verify-full&sslrootcert=certs/supabase-ca.crt to the address')
  const client = new pg.Client({ connectionString: dbUrl })
  try {
    await client.connect()
  } catch (error) {
    return bad(`Can't connect to ${host}: ${error.message}`)
  }
  try {
    const { rows } = await client.query(`
      SELECT current_setting('server_version') AS version, current_user AS who,
             (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'public') AS public_owner,
             to_regclass('public.users') IS NOT NULL AS has_tables`)
    const { version, who, public_owner, has_tables } = rows[0]
    ok(`connected to ${host} as ${who}, PostgreSQL ${version}`)
    // Ask our own end of the connection (Supabase's pooler talks to the database inside Supabase, so asking the
    // database would describe that inner hop instead of the one over the internet).
    const socket = client.connection.stream
    if (socket.encrypted && socket.authorized) ok(`the connection is encrypted (${socket.getProtocol()}) and the certificate is Supabase's`)
    else if (socket.encrypted) bad('encrypted, but the certificate was not checked: use sslmode=verify-full and sslrootcert')
    else bad('the connection is NOT encrypted: add sslmode=verify-full to the address')
    if (Number.parseInt(version) > 16) {
      console.log('       note: npm run db:backup on this database needs PostgreSQL tools of the same version or newer')
    }
    // schema.sql starts with DROP SCHEMA public: only the schema's owner (or a member of that role) may do that.
    const { rows: member } = await client.query('SELECT pg_has_role(current_user, $1, $2) AS can', [public_owner, 'MEMBER'])
    if (member[0].can) ok(`may rebuild the tables (schema public belongs to ${public_owner})`)
    else bad(`${who} doesn't own schema public (owner: ${public_owner}): npm run db:reset would fail`)
    if (has_tables) {
      const { rows: count } = await client.query('SELECT count(*)::int AS users FROM users')
      ok(`tables exist (${count[0].users} users)`)
    } else {
      console.log('  --   no tables yet: run npm run db:reset on it (see README "Shared database on Supabase")')
    }
  } finally {
    await client.end()
  }
}

// ---------- 2. Data API ----------
async function checkDataApi() {
  console.log('Data API')
  const res = await fetch(`${supabaseUrl}/rest/v1/`, { headers: auth })
  if (res.ok) bad('the Data API is ON: Project Settings > Data API > turn off "Enable Data API"')
  else ok(`off (answers ${res.status})`)
}

// ---------- 3. Photos ----------
async function storage(method, route, body, headers = {}) {
  const res = await fetch(`${supabaseUrl}/storage/v1${route}`, {
    method,
    headers: { ...auth, ...(body && !Buffer.isBuffer(body) && { 'Content-Type': 'application/json' }), ...headers },
    body: body ? (Buffer.isBuffer(body) ? body : JSON.stringify(body)) : undefined,
  })
  const text = await res.text()
  return { status: res.status, ok: res.ok, data: text ? JSON.parse(text) : null }
}

async function checkPhotos() {
  console.log(`Photos (bucket "${bucket}")`)
  let found = await storage('GET', `/bucket/${bucket}`)
  if (!found.ok) {
    const created = await storage('POST', '/bucket', {
      id: bucket,
      name: bucket,
      public: true,
      file_size_limit: 2 * 1024 * 1024,
      allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
    })
    if (!created.ok) return bad(`can't create the bucket: ${created.status} ${JSON.stringify(created.data)}`)
    ok('created the bucket (public, 2 MB, JPG/PNG/WEBP)')
    found = await storage('GET', `/bucket/${bucket}`)
  } else {
    ok('the bucket exists')
  }
  if (!found.data?.public) return bad('the bucket is not public: Storage > the bucket > Edit > turn on "Public bucket"')

  // A 1x1 PNG: upload, read without a key (like a customer's browser), delete.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const name = `check/${Date.now()}.png`
  const up = await storage('POST', `/object/${bucket}/${name}`, png, { 'Content-Type': 'image/png' })
  if (!up.ok) return bad(`upload refused: ${up.status} ${JSON.stringify(up.data)} (is SUPABASE_SECRET_KEY the SECRET key?)`)
  const view = await fetch(`${supabaseUrl}/storage/v1/object/public/${bucket}/${name}`)
  if (view.ok) ok('a test photo was uploaded and opens for everyone')
  else bad(`the test photo doesn't open publicly (${view.status})`)
  await storage('DELETE', `/object/${bucket}`, { prefixes: [name] })
}

// ---------- Main ----------
await checkDatabase()
if (!supabaseUrl || !secretKey) {
  bad('Set SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env to check the Data API and the photos')
} else {
  await checkDataApi()
  await checkPhotos()
}
console.log(problems ? `\n${problems} thing(s) to fix (FIX lines above).` : '\nAll good.')
process.exitCode = problems ? 1 : 0
