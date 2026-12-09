import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { query, withTransaction } from '../../db.js'
import { requireAuth, signToken } from '../../middleware/auth.js'
import { badRequest, conflict, forbidden, unauthorized } from '../../middleware/errors.js'
import { checkContactNumber, checkPassword, cleanEmail, requireFields } from '../../utils/validate.js'
import { audit } from '../../utils/audit.js'
import { notifyStaff } from '../../utils/notify.js'

// Auth: login, customer sign-up, rider/operator applications, own profile and password.
// Responses keep the same shape as the mock functions ({ user }, { ok: true }, { error }).

const router = Router()
const BCRYPT_ROUNDS = 10
const ROLES = ['customer', 'rider', 'operator', 'admin'] // the four login pages

// Columns safe to send to the browser (never password_hash).
const USER_COLUMNS = 'user_id, full_name, email, contact_number, role, account_status, created_at, updated_at'

async function emailTaken(email, exceptUserId = 0) {
  const { rows } = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND user_id <> $2', [email, exceptUserId])
  return rows.length > 0
}

// POST /api/auth/login  { email, password, role? } -> { token, user }
// Errors: 401 invalid, 403 wrong_login_page (+ the account's role), 403 suspended, 403 inactive, 400 invalid_role
router.post('/login', async (req, res) => {
  requireFields(req.body, ['email', 'password'])
  const email = String(req.body.email).trim().toLowerCase()

  const { rows } = await query(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(email) = $1`, [email])
  const found = rows[0]
  // Same message for "no such email" and "wrong password", so attackers can't
  // find out which emails have accounts.
  if (!found || !(await bcrypt.compare(req.body.password, found.password_hash))) {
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
// Creates an inactive account that staff must approve (rider -> operator, operator -> admin).
router.post('/apply', async (req, res) => {
  const { role } = req.body ?? {}
  if (!['rider', 'operator'].includes(role)) throw badRequest('invalid_role', 'Only riders and operators can apply')
  requireFields(req.body, ['full_name', 'email', 'contact_number', 'password', ...(role === 'rider' ? ['vehicle_type'] : [])])
  const email = cleanEmail(req.body.email)
  const contact = checkContactNumber(req.body.contact_number)
  checkPassword(req.body.password)
  if (await emailTaken(email)) throw conflict('email_taken', 'This email already has an account')

  const hash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS)
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO users (full_name, email, contact_number, password_hash, role, account_status)
       VALUES ($1, $2, $3, $4, $5, 'inactive') RETURNING user_id`,
      [req.body.full_name.trim(), email, contact, hash, role],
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
      message: `New ${role} application: ${req.body.full_name.trim()}.`,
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
router.post('/change-password', requireAuth, async (req, res) => {
  requireFields(req.body, ['current_password', 'new_password'])
  checkPassword(req.body.new_password)

  const { rows } = await query('SELECT password_hash FROM users WHERE user_id = $1', [req.user.user_id])
  if (!(await bcrypt.compare(req.body.current_password, rows[0].password_hash))) {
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
  requireFields(req.body, ['password'])
  const { rows } = await query('SELECT password_hash FROM users WHERE user_id = $1', [user.user_id])
  if (!(await bcrypt.compare(req.body.password, rows[0].password_hash))) throw badRequest('wrong_password', 'Password is wrong')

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
