// Customers, riders and operators delete their own account from My profile (it becomes inactive; staff can reactivate it).
// Needs a seeded database (npm test rebuilds it). Uses brand-new accounts, so the demo accounts stay as they are.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let admin
let operator
let operatorId
const email = `leaving${Date.now()}@test.ph`

setup(async () => {
  admin = await loginAs('admin@sonic.ph')
  await call('POST', '/auth/apply', { role: 'operator', full_name: 'Leaving Operator', email, contact_number: '09171230009', password: 'password123' })
  const { rows } = await pool.query('SELECT user_id FROM users WHERE email = $1', [email])
  operatorId = rows[0].user_id
  await call('PUT', `/staff/users/${operatorId}/status`, { account_status: 'active' }, admin)
  operator = (await call('POST', '/auth/login', { email, password: 'password123' })).body.token
})

describe('delete own account', () => {
  test('not the admin, and only when logged in', async () => {
    const res = await call('POST', '/auth/delete-account', { password: 'sonic1234' }, admin)
    assert.equal(res.status, 403)
    assert.equal(res.body.error, 'not_allowed')
    assert.equal((await call('POST', '/auth/delete-account', { password: 'x' })).status, 401)
  })

  test('needs the right password', async () => {
    assert.equal((await call('POST', '/auth/delete-account', {}, operator)).body.error, 'missing_fields')
    const wrong = await call('POST', '/auth/delete-account', { password: 'wrongpass1' }, operator)
    assert.equal(wrong.status, 400)
    assert.equal(wrong.body.error, 'wrong_password')
  })

  test('account becomes inactive: old token and login refused, audited, admin told', async () => {
    assert.deepEqual((await call('POST', '/auth/delete-account', { password: 'password123' }, operator)).body, { ok: true })
    const { rows } = await pool.query('SELECT account_status FROM users WHERE user_id = $1', [operatorId])
    assert.equal(rows[0].account_status, 'inactive')
    assert.equal((await call('GET', '/auth/me', null, operator)).status, 403)
    assert.equal((await call('POST', '/auth/login', { email, password: 'password123' })).status, 403)

    const logs = await pool.query("SELECT 1 FROM audit_logs WHERE action = 'delete_own_account' AND target_id = $1", [operatorId])
    assert.equal(logs.rows.length, 1)
    const note = await pool.query(
      "SELECT n.message FROM notifications n JOIN users u USING (user_id) WHERE u.role = 'admin' AND n.message LIKE 'Operator Leaving Operator deleted%'",
    )
    assert.ok(note.rows.length >= 1)
  })

  test('the admin can reactivate it', async () => {
    assert.deepEqual((await call('PUT', `/staff/users/${operatorId}/status`, { account_status: 'active' }, admin)).body, { ok: true })
    assert.equal((await call('POST', '/auth/login', { email, password: 'password123' })).status, 200)
  })
})

describe('customer', () => {
  test('not while an order is in progress; afterwards the account is inactive', async () => {
    const mail = `bye${Date.now()}@test.ph`
    const reg = await call('POST', '/auth/register', { full_name: 'Bye Customer', email: mail, contact_number: '09171230010', password: 'password123' })
    const token = reg.body.token
    const address = await call('POST', '/addresses', { zone: 'Zone 1', barangay_id: 5 }, token)
    const placed = await call('POST', '/orders', { address_id: address.body.address_id, payment_method: 'cod', lines: [{ item_id: 1, quantity: 1 }] }, token)
    const busy = await call('POST', '/auth/delete-account', { password: 'password123' }, token)
    assert.equal(busy.status, 409)
    assert.equal(busy.body.error, 'active_orders')

    await call('POST', `/orders/${placed.body.order.order_id}/cancel`, { reason: 'Changed my mind' }, token)
    assert.deepEqual((await call('POST', '/auth/delete-account', { password: 'password123' }, token)).body, { ok: true })
    assert.equal((await call('POST', '/auth/login', { email: mail, password: 'password123' })).status, 403)
  })
})

describe('rider', () => {
  test('not with an open shift or an unsettled one; staff are told', async () => {
    const mail = `byerider${Date.now()}@test.ph`
    await call('POST', '/auth/apply', {
      role: 'rider', full_name: 'Bye Rider', email: mail, contact_number: '09171230011', password: 'password123', vehicle_type: 'Motorcycle',
    })
    const { rows } = await pool.query('SELECT user_id FROM users WHERE email = $1', [mail])
    const riderId = rows[0].user_id
    await call('PUT', `/staff/users/${riderId}/status`, { account_status: 'active' }, admin)
    const token = (await call('POST', '/auth/login', { email: mail, password: 'password123' })).body.token

    await call('POST', '/rider/shift/start', null, token)
    assert.equal((await call('POST', '/auth/delete-account', { password: 'password123' }, token)).body.error, 'shift_open')
    await pool.query("UPDATE rider_shifts SET status = 'closed', ended_at = now() WHERE rider_id = $1", [riderId])
    assert.equal((await call('POST', '/auth/delete-account', { password: 'password123' }, token)).body.error, 'unsettled_shift')

    // settled (straight in the database: the settlement itself is tested in settlements.test.js)
    await pool.query(
      "INSERT INTO shift_settlements (shift_id, settled_by) SELECT shift_id, (SELECT user_id FROM users WHERE role = 'admin' LIMIT 1) FROM rider_shifts WHERE rider_id = $1",
      [riderId],
    )
    assert.deepEqual((await call('POST', '/auth/delete-account', { password: 'password123' }, token)).body, { ok: true })
    const profile = await pool.query('SELECT availability_status FROM rider_profiles WHERE user_id = $1', [riderId])
    assert.equal(profile.rows[0].availability_status, 'offline')
    const note = await pool.query("SELECT 1 FROM notifications WHERE message LIKE 'Rider Bye Rider deleted%'")
    assert.ok(note.rows.length >= 1)
  })
})
