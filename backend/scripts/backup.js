// Saves a copy of the database in DATABASE_URL to a file, or puts a saved copy back.
//
//   npm run db:backup                          -> backend/backups/sonic-2026-12-05_0930.dump
//   npm run db:restore                         -> puts back the NEWEST file in backend/backups/
//   npm run db:restore -- backups/<file>.dump  -> puts back that file
//
// A restore replaces everything in the database with the copy, so it first saves the current data as
// backups/before-restore-<time>.dump: an accidental restore can be undone by restoring that file.
//
// It uses PostgreSQL's own tools, pg_dump and pg_restore (installed with PostgreSQL), in their
// "custom" format (-Fc): one compressed file with the tables, the data, the enums and the sequences.
// Backups contain accounts and password hashes: backups/ is ignored by git, never share these files.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backupDir = path.join(backend, 'backups')

// "auto" is what the Claude Code hook runs on every prompt (.claude/settings.local.json): a backup named
// auto-<time>.dump, keeping only the newest AUTO_KEEP of them so the folder doesn't fill up.
// Backups made by hand (npm run db:backup) are never deleted.
const AUTO_KEEP = 30

const mode = process.argv[2]
const fileArg = process.argv[3]
if (mode !== 'backup' && mode !== 'restore' && mode !== 'auto') {
  console.error('Usage: node scripts/backup.js backup | auto | restore [file]')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL (see backend/.env.example)')
  process.exit(1)
}

// The password goes to the tools in the PGPASSWORD variable instead of the command line.
const url = new URL(process.env.DATABASE_URL)
const env = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) }
url.password = ''
const dbUrl = url.toString()
const dbName = decodeURIComponent(url.pathname.slice(1)) || 'database'

// pg_dump / pg_restore: from PATH, otherwise from the newest "C:\Program Files\PostgreSQL\<version>\bin".
function findTool(name) {
  if (!spawnSync(name, ['--version']).error) return name
  const root = 'C:\\Program Files\\PostgreSQL'
  if (process.platform === 'win32' && existsSync(root)) {
    const versions = readdirSync(root).filter((v) => /^\d+/.test(v)).sort((a, b) => parseFloat(b) - parseFloat(a))
    for (const v of versions) {
      const exe = path.join(root, v, 'bin', `${name}.exe`)
      if (existsSync(exe)) return exe
    }
  }
  console.error(`Could not find ${name}. Install PostgreSQL, or add its bin folder to PATH.`)
  process.exit(1)
}

// A file name with the local date and time, e.g. sonic-2026-12-05_0930.dump
function stamp() {
  const d = new Date()
  const two = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
}

function backup(prefix) {
  mkdirSync(backupDir, { recursive: true })
  const file = path.join(backupDir, `${prefix}-${stamp()}.dump`)
  const run = spawnSync(findTool('pg_dump'), ['-Fc', '-f', file, '--dbname', dbUrl], { env, stdio: 'inherit' })
  if (run.status !== 0) {
    rmSync(file, { force: true }) // don't leave a broken half-written file that a restore could pick later
    console.error('Backup failed (see the message above). Is PostgreSQL running and DATABASE_URL right?')
    process.exit(1)
  }
  console.log(`Saved ${path.relative(backend, file)} (${Math.ceil(statSync(file).size / 1024)} KB)`)
  return file
}

// The newest .dump file in backups/, not counting the automatic "before-restore" copies.
function newestBackup() {
  const files = existsSync(backupDir)
    ? readdirSync(backupDir).filter((f) => f.endsWith('.dump') && !f.startsWith('before-restore'))
    : []
  if (files.length === 0) {
    console.error('There is no backup in backend/backups/ yet. Make one with: npm run db:backup')
    process.exit(1)
  }
  return path.join(backupDir, files.sort((a, b) => statSync(path.join(backupDir, b)).mtimeMs - statSync(path.join(backupDir, a)).mtimeMs)[0])
}

// Deletes the oldest auto-*.dump files, keeping the newest AUTO_KEEP (names sort by time).
function pruneAuto() {
  const autos = readdirSync(backupDir).filter((f) => f.startsWith('auto-') && f.endsWith('.dump')).sort()
  for (const f of autos.slice(0, -AUTO_KEEP)) rmSync(path.join(backupDir, f))
}

if (mode === 'backup') {
  backup(dbName)
} else if (mode === 'auto') {
  backup('auto')
  pruneAuto()
} else {
  const file = fileArg ? path.resolve(backend, fileArg) : newestBackup()
  if (!existsSync(file)) {
    console.error(`File not found: ${file}`)
    process.exit(1)
  }
  console.log('First saving the current data, in case you want it back:')
  backup('before-restore')
  // --clean --if-exists: drop the tables first, then recreate them from the copy.
  // --single-transaction: if anything fails, nothing changes.
  const run = spawnSync(
    findTool('pg_restore'),
    ['--clean', '--if-exists', '--no-owner', '--single-transaction', '--dbname', dbUrl, file],
    { env, stdio: 'inherit' },
  )
  if (run.status !== 0) {
    console.error('Restore failed (see the message above). The database was not changed.')
    process.exit(1)
  }
  console.log(`Restored ${path.relative(backend, file)} into ${dbName}.`)
}
