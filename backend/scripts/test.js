// npm test: runs the backend tests against their OWN database, never the team's working database.
//
// The tests need the full demo data (they log in as the demo accounts) and add rows while they run, so:
//   1. TEST_DATABASE_URL must be set and must differ from DATABASE_URL (otherwise: stop, nothing is touched)
//   2. DATABASE_URL is pointed at the test database for this run only
//   3. the test database is rebuilt: schema.sql + the full demo seed (always, no safety question)
//   4. node --test runs the test files one at a time, as before
// Plain Node (spawnSync + env), no shell syntax like VAR=x, so it works the same in PowerShell and bash.
//
// Extra arguments go to node --test, e.g.:  npm test -- test/orders.test.js
//                                          npm test -- --test-name-pattern="cancel" test/orders.test.js

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { DATABASE_URL, TEST_DATABASE_URL } = process.env

if (!TEST_DATABASE_URL) {
  console.error('TEST_DATABASE_URL is not set. The tests need their own database, so they never touch your data.')
  console.error('Create it once (as the postgres superuser):  createdb -U postgres -O sonic sonic_test')
  console.error('then add to backend/.env:  TEST_DATABASE_URL=postgres://sonic:sonic@localhost:5432/sonic_test')
  process.exit(1)
}
if (TEST_DATABASE_URL === DATABASE_URL) {
  console.error('TEST_DATABASE_URL is the same as DATABASE_URL. The tests would erase your working database, so they did not run.')
  process.exit(1)
}

// SONIC_TEST_CLOCK: "is this store open right now?" (src/utils/openHours.js) uses a fixed Wednesday noon in the tests,
// when every demo store is within its hours, so the tests pass at any hour. A test may move it (setTestClock).
// PayMongo: fake keys, so the online methods are "on" in every test. No test reaches the real PayMongo:
// payments.test.js answers in its place (config.paymongoApiUrl). Real keys in .env are never used by the tests.
const env = {
  ...process.env,
  DATABASE_URL: TEST_DATABASE_URL,
  SONIC_TEST_CLOCK: '2026-12-09T12:00:00+08:00',
  PAYMONGO_SECRET_KEY: 'sk_test_only_for_tests',
  PAYMONGO_WEBHOOK_SECRET: 'whsk_only_for_tests',
  ONLINE_PAYMENT_METHODS: 'gcash,maya,qr_ph,card', // every method on in the tests; the live default is gcash,qr_ph
}
const run = (args) => spawnSync(process.execPath, args, { cwd: backend, env, stdio: 'inherit' }).status ?? 1

console.log('Preparing the test database (schema + full demo data)…')
if (run(['scripts/reset.js', 'demo', '--force']) !== 0) {
  console.error('Could not prepare the test database: check TEST_DATABASE_URL and that the database exists.')
  process.exit(1)
}

const extra = process.argv.slice(2)
const files = extra.some((a) => a.endsWith('.test.js')) ? [] : ['test/*.test.js']
process.exitCode = run(['--test', '--test-concurrency=1', ...extra, ...files])
