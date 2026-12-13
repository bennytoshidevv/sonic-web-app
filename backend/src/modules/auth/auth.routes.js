import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query, withTransaction } from '../../db.js'
import { requireAuth, signToken } from '../../middleware/auth.js'
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../middleware/errors.js'
import { checkContactNumber, checkPassword, cleanEmail, requireFields } from '../../utils/validate.js'
import { audit } from '../../utils/audit.js'
import { notifyStaff } from '../../utils/notify.js'
import { verifyGoogleCredential } from './google.js'
import { loginLimit } from '../../middleware/loginLimit.js'

// Auth: login, customer sign-up, rider/operator applications, own profile and password.
// Responses keep the same shape as the mock functions ({ user }, { ok: true }, { error }).

const router = Router()
const BCRYPT_ROUNDS = 10
const ROLES = ['customer', 'rider', 'operator', 'admin'] // the four login pages

// Columns safe to send to the browser (never password_hash or google_id).
// has_password = false for an account made with Google (My profile then offers "Set a password").
const USER_COLUMNS = `user_id, full_name, email, contact_number, role, account_status, created_at, updated_at,
  (password_hash IS NOT NULL) AS has_password, (google_id IS NOT NULL) AS google_linked`
// "Continue with Google" is for these login pages only (decision Dec 14, 2026); staff keep email + password.
const GOOGLE_ROLES = ['customer', 'rider']

async function emailTaken(email, exceptUserId = 0) {
  const { rows } = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND user_id <> $2', [email, exceptUserId])
  return rows.length > 0
}

// POST /api/auth/login  { email, password, role? } -> { token, user }
// Errors: 401 invalid, 403 wrong_login_page (+ the account's role), 403 suspended, 403 inactive, 400 invalid_role
// loginLimit: after 5 wrong passwords for one email in 15 minutes, 429 too_many_attempts (middleware/loginLimit.js)
router.post('/login', loginLimit, async (req, res) => {
  requireFields(req.body, ['email', 'password'])
  const email = String(req.body.email).trim().toLowerCase()

  const { rows } = await query(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(email) = $1`, [email])
  const found = rows[0]
  // Same message for "no such email" and "wrong password", so attackers can't
  // find out which emails have accounts.
  // An account made with Google has no password (null): same answer, the page suggests "Continue with Google".
  if (!found || !found.password_hash || !(await bcrypt.compare(req.body.password, found.password_hash))) {
    throw unauthorized('invalid', 'Wrong email or password')
  }
  // Each login page only accepts its own role (role = the page: customer, rider, operator or admin).
  // Checked AFTER the password, so nobody can find out an email's role without knowing its password.
  // No token is given; `role` tells the page which login page this account should use.
  // Without `role` (scripts like import-api.js) any account may log in, as before.
  if (req.body.role !== undefined) {
    if (!ROLES.includes(req.body.role)) throw badRequest('invalid_role', 'role must be customer, rider, operator or admin')
    if (found.role !== req.body.role) {
      return res.status(403).json({ error: 'wrong_login_page', message: `This is a ${found.role} account: log in on the ${found.role} login page`, role: found.role })
    }
  }
  if (found.account_status === 'suspended') throw forbidden('suspended', 'Account suspended')
  if (found.account_status === 'inactive') throw forbidden('inactive', 'Account not active yet')

  const { password_hash: _hidden, ...user } = found
  res.json({ token: signToken(user), user })
})

// POST /api/auth/google  { credential, role: 'customer'|'rider', contact_number? } -> { token, user }
// "Continue with Google" on the customer and rider login / sign-up pages. credential = Google's signed ID token.
//   - an account with this Google id, or with this (Google-verified) email: logged in; the first time, the Google id is
//     saved on it, so a customer who signed up with a password can also use Google from now on
//   - no account, customer page: first answers { needs_contact: true, profile: { full_name, email } } (nothing saved).
//     The page asks for the mobile number once and sends the same credential again with contact_number: the customer
//     account is made (active, no password) -> 201 { token, user }
//   - no account, rider page: 404 no_account (riders apply first, staff approve; the application may use Google)
// Same rules as the password login: 403 wrong_login_page (+ role), suspended, inactive.
// 409 google_mismatch: this email belongs to an account linked to a different Google account.
router.post('/google', async (req, res) => {
  const role = req.body?.role
  if (!GOOGLE_ROLES.includes(role)) throw badRequest('invalid_role', 'Google sign-in is for customers and riders')
  const google = await verifyGoogleCredential(req.body.credential)

  const { rows } = await query(
    `SELECT ${USER_COLUMNS}, google_id FROM users WHERE google_id = $1 OR lower(email) = $2
      ORDER BY (google_id = $1) DESC NULLS LAST LIMIT 1`,
    [google.googleId, google.email],
  )
  const found = rows[0]
  if (found) {
    if (found.google_id && found.google_id !== google.googleId) {
      throw conflict('google_mismatch', 'This email is linked to a different Google account')
    }
    if (found.role !== role) {
      return res.status(403).json({ error: 'wrong_login_page', message: `This is a ${found.role} account: log in on the ${found.role} login page`, role: found.role })
    }
    if (found.account_status === 'suspended') throw forbidden('suspended', 'Account suspended')
    if (found.account_status === 'inactive') throw forbidden('inactive', 'Account not active yet')
    if (!found.google_id) await query('UPDATE users SET google_id = $1, updated_at = now() WHERE user_id = $2', [google.googleId, found.user_id])
    const { google_id: _hidden, ...user } = found
    return res.json({ token: signToken(user), user: { ...user, google_linked: true } })
  }

  if (role === 'rider') throw notFound('no_account', 'No rider account uses this Google account. Apply as a rider first.')
  if (req.body.contact_number === undefined) {
    return res.json({ needs_contact: true, profile: { full_name: google.fullName, email: google.email } })
  }
  const contact = checkContactNumber(req.body.contact_number)
  const created = await query(
    `INSERT INTO users (full_name, email, contact_number, google_id, role, account_status)
     VALUES ($1, $2, $3, $4, 'customer', 'active')
     RETURNING ${USER_COLUMNS}`,
    [google.fullName, google.email, contact, google.googleId],
  )
  res.status(201).json({ token: signToken(created.rows[0]), user: created.rows[0] })
})

// POST /api/auth/register  { full_name, email, contact_number, password } -> { token, user }
// Customers only; the account is active right away.
router.post('/register', async (req, res) => {
  requireFields(req.body, ['full_name', 'email', 'contact_number', 'password'])
  const email = cleanEmail(req.body.email)
  const contact = checkContactNumber(req.body.contact_number)
  checkPassword(req.body.password)
  if (await emailTaken(email)) throw conflict('email_taken', 'This email already has an account')

  const hash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS)
  const { rows } = await query(
    `INSERT INTO users (full_name, email, contact_number, password_hash, role, account_status)
     VALUES ($1, $2, $3, $4, 'customer', 'active')
     RETURNING ${USER_COLUMNS}`,
    [req.body.full_name.trim(), email, contact, hash],
  )
  res.status(201).json({ token: signToken(rows[0]), user: rows[0] })
})

// POST /api/auth/apply  { role: 'rider'|'operator', full_name, email, contact_number, password,
//                         vehicle_type?, plate_number? } -> { ok: true }
// Riders may apply with Google instead: { role: 'rider', google_credential, contact_number, vehicle_type, plate_number? }
// (name and email come from Google, no password; after approval they log in with "Continue with Google").
// Creates an inactive account that staff must approve (rider -> operator, operator -> admin).
router.post('/apply', async (req, res) => {
  const { role } = req.body ?? {}
  if (!['rider', 'operator'].includes(role)) throw badRequest('invalid_role', 'Only riders and operators can apply')
  const withGoogle = req.body.google_credential !== undefined
  if (withGoogle && role !== 'rider') throw badRequest('invalid_role', 'Only riders can apply with Google')
  const google = withGoogle ? await verifyGoogleCredential(req.body.google_credential) : null
  requireFields(req.body, [...(withGoogle ? [] : ['full_name', 'email', 'password']), 'contact_number', ...(role === 'rider' ? ['vehicle_type'] : [])])
  const email = google ? google.email : cleanEmail(req.body.email)
  const fullName = google ? google.fullName : req.body.full_name.trim()
  const contact = checkContactNumber(req.body.contact_number)
  if (!google) checkPassword(req.body.password)
  if (await emailTaken(email)) throw conflict('email_taken', 'This email already has an account')
  if (google && (await query('SELECT 1 FROM users WHERE google_id = $1', [google.googleId])).rows[0]) {
    throw conflict('email_taken', 'This Google account already has an account')
  }

  const hash = google ? null : await bcrypt.hash(req.body.password, BCRYPT_ROUNDS)
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO users (full_name, email, contact_number, password_hash, google_id, role, account_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'inactive') RETURNING user_id`,
      [fullName, email, contact, hash, google?.googleId ?? null, role],
    )
    if (role === 'rider') {
      await db.query(
        `INSERT INTO rider_profiles (user_id, vehicle_type, plate_number, availability_status)
         VALUES ($1, $2, $3, 'offline')`,
        [rows[0].user_id, req.body.vehicle_type.trim(), req.body.plate_number?.trim() || null],
      )
    }
    // Events 17 and 18: whoever approves applications is told. Operators approve riders; only the admin approves operators.
    await notifyStaff(db, {
      type: 'application',
      message: `New ${role} application: ${fullName}.`,
      adminOnly: role === 'operator',
    })
  })
  res.status(201).json({ ok: true })
})

// GET /api/auth/me -> { user }   (used on page refresh to check the saved token)
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})

// PATCH /api/auth/me  { full_name, email, contact_number } -> { user }
router.patch('/me', requireAuth, async (req, res) => {
  requireFields(req.body, ['full_name', 'email', 'contact_number'])
  const email = cleanEmail(req.body.email)
  const contact = checkContactNumber(req.body.contact_number)
  if (await emailTaken(email, req.user.user_id)) throw conflict('email_taken', 'This email already has an account')

  const { rows } = await query(
    `UPDATE users SET full_name = $1, email = $2, contact_number = $3, updated_at = now()
      WHERE user_id = $4 RETURNING ${USER_COLUMNS}`,
    [req.body.full_name.trim(), email, contact, req.user.user_id],
  )
  res.json({ user: rows[0] })
})

// POST /api/auth/change-password  { current_password, new_password } -> { ok: true }
// An account made with Google has no password yet: "Set a password" sends only new_password (then email + password
// works too). Anyone who already has a password must give the current one.
router.post('/change-password', requireAuth, async (req, res) => {
  const { rows } = await query('SELECT password_hash FROM users WHERE user_id = $1', [req.user.user_id])
  const hasPassword = Boolean(rows[0].password_hash)
  requireFields(req.body, [...(hasPassword ? ['current_password'] : []), 'new_password'])
  checkPassword(req.body.new_password)
  if (hasPassword && !(await bcrypt.compare(req.body.current_password, rows[0].password_hash))) {
    throw badRequest('wrong_password', 'Current password is wrong')
  }
  const hash = await bcrypt.hash(req.body.new_password, BCRYPT_ROUNDS)
  await query('UPDATE users SET password_hash = $1, updated_at = now() WHERE user_id = $2', [hash, req.user.user_id])
  res.json({ ok: true })
})

// POST /api/auth/delete-account  { password } -> { ok: true }   (deleteOwnAccount; customers, riders and operators)
// Someone deletes their own account from My profile. Users are never really deleted (orders, shifts, history and audit
// logs point to them), so the account becomes inactive: they can no longer log in, and every request with their old
// token is refused (requireAuth). Staff can reactivate it in Users (operators by the admin).
// The password is asked again so nobody can do this on a phone or computer someone left logged in.
// Not allowed while something is unfinished (409), so no order, cash or pay is left hanging:
//   customer: an order that is not delivered or cancelled yet (active_orders)
//   rider:    an open shift (shift_open) or a closed shift Sonic has not settled yet (unsettled_shift)
// The admin can't delete their own account: the system would have no admin left to run it.
const SELF_DELETE_ROLES = ['customer', 'rider', 'operator']

async function checkNothingUnfinished(db, user) {
  if (user.role === 'customer') {
    const { rows } = await db.query(
      "SELECT 1 FROM customer_orders WHERE customer_id = $1 AND order_status NOT IN ('delivered', 'cancelled') LIMIT 1",
      [user.user_id],
    )
    if (rows[0]) throw conflict('active_orders', 'You still have an order in progress. Wait until it is delivered or cancelled.')
  }
  if (user.role === 'rider') {
    const { rows } = await db.query(
      `SELECT s.status FROM rider_shifts s
         LEFT JOIN shift_settlements st ON st.shift_id = s.shift_id
        WHERE s.rider_id = $1 AND (s.status = 'open' OR st.shift_id IS NULL)
        ORDER BY s.status = 'open' DESC LIMIT 1`,
      [user.user_id],
    )
    if (rows[0]?.status === 'open') throw conflict('shift_open', 'End your shift first.')
    if (rows[0]) throw conflict('unsettled_shift', 'Sonic has not settled one of your shifts yet. Ask an operator to settle it first.')
  }
}

router.post('/delete-account', requireAuth, async (req, res) => {
  const user = req.user
  if (!SELF_DELETE_ROLES.includes(user.role)) throw forbidden('not_allowed', 'The admin account cannot be deleted')
  // Confirm it is really them: the password, or (an account without one) "Continue with Google" again with the same
  // Google account: { google_credential }.
  const { rows } = await query('SELECT password_hash, google_id FROM users WHERE user_id = $1', [user.user_id])
  if (rows[0].password_hash) {
    requireFields(req.body, ['password'])
    if (!(await bcrypt.compare(req.body.password, rows[0].password_hash))) throw badRequest('wrong_password', 'Password is wrong')
  } else {
    const google = await verifyGoogleCredential(req.body?.google_credential)
    if (google.googleId !== rows[0].google_id) throw badRequest('wrong_google', 'Choose the Google account you log in with')
  }

  await withTransaction(async (db) => {
    await db.query('SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE', [user.user_id]) // no new order or shift meanwhile
    await checkNothingUnfinished(db, user)
    await db.query("UPDATE users SET account_status = 'inactive', updated_at = now() WHERE user_id = $1", [user.user_id])
    if (user.role === 'rider') {
      await db.query("UPDATE rider_profiles SET availability_status = 'offline' WHERE user_id = $1", [user.user_id])
    }
    await audit(db, {
      user_id: user.user_id,
      action: 'delete_own_account',
      target_entity: 'users',
      target_id: user.user_id,
      old_value: { account_status: 'active' },
      new_value: { account_status: 'inactive' },
    })
    // Whoever can reactivate the account is told: the admin for an operator, operators and the admin for a rider.
    // A customer leaving needs nobody's action, so only the audit log keeps it.
    if (user.role === 'operator') {
      await notifyStaff(db, {
        type: 'account',
        message: `Operator ${user.full_name} deleted their account. You can reactivate it in Users > Operators.`,
        adminOnly: true,
      })
    }
    if (user.role === 'rider') {
      await notifyStaff(db, { type: 'account', message: `Rider ${user.full_name} deleted their account. You can reactivate it in Users > Riders.` })
    }
  })
  res.json({ ok: true })
})

export default router
