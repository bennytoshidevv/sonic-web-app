// Auth API tests. Needs a seeded database: npm run db:reset, then npm test.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../src/app.js'
import { pool } from '../src/db.js'

let server
let base

before(async () => {
  server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://localhost:${server.address().port}/api`
})

after(async () => {
  server.close()
  await pool.end()
})

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

const login = (email, password = 'sonic1234') => call('POST', '/auth/login', { email, password })

describe('login', () => {
  test('demo customer logs in and gets a token, without password_hash', async () => {
    const { status, body } = await login('Customer@Sonic.ph')
    assert.equal(status, 200)
    assert.ok(body.token)
    assert.equal(body.user.role, 'customer')
    assert.equal(body.user.password_hash, undefined)
  })

  test('wrong password and unknown email give the same error', async () => {
    const a = await login('customer@sonic.ph', 'wrong-password')
    const b = await login('nobody@sonic.ph')
    assert.equal(a.status, 401)
    assert.deepEqual(a.body, b.body)
    assert.equal(a.body.error, 'invalid')
  })

  test('suspended and inactive accounts are blocked', async () => {
    assert.equal((await login('suspended@sonic.ph')).body.error, 'suspended')
    assert.equal((await login('ramon@sonic.ph')).body.error, 'inactive')
  })

  test('each login page accepts only its own role', async () => {
    const onPage = (email, role, password = 'sonic1234') => call('POST', '/auth/login', { email, password, role })
    // The right page: logged in
    for (const [email, role] of [['customer@sonic.ph', 'customer'], ['rider@sonic.ph', 'rider'], ['operator@sonic.ph', 'operator'], ['admin@sonic.ph', 'admin']]) {
      const { status, body } = await onPage(email, role)
      assert.equal(status, 200, `${email} on the ${role} page`)
      assert.equal(body.user.role, role)
    }
    // A rider on the customer page (and the admin on the operator page): refused, no token, told which page to use
    const rider = await onPage('rider@sonic.ph', 'customer')
    assert.equal(rider.status, 403)
    assert.deepEqual(Object.keys(rider.body).sort(), ['error', 'message', 'role'])
    assert.equal(rider.body.error, 'wrong_login_page')
    assert.equal(rider.body.role, 'rider')
    const admin = await onPage('admin@sonic.ph', 'operator')
    assert.equal(admin.body.error, 'wrong_login_page')
    assert.equal(admin.body.role, 'admin')
    // A wrong password never reveals the role
    const guess = await onPage('rider@sonic.ph', 'customer', 'wrong-password')
    assert.equal(guess.status, 401)
    assert.deepEqual(guess.body, (await login('nobody@sonic.ph')).body)
    // An unknown page name
    assert.equal((await onPage('customer@sonic.ph', 'boss')).body.error, 'invalid_role')
  })

  test('after 5 wrong passwords for one email, logins with it are refused for 15 minutes (429)', async () => {
    const email = `guess${Date.now()}@test.ph`
    const reg = await call('POST', '/auth/register', {
      full_name: 'Guess Test', email, contact_number: '09170000001', password: 'password123',
    })
    assert.equal(reg.status, 201)
    // Correct logins don't use up attempts
    for (let i = 0; i < 3; i++) assert.equal((await login(email, 'password123')).status, 200)
    // 5 wrong passwords (any capitals: the same email) are answered normally
    for (let i = 0; i < 5; i++) {
      const wrong = await login(i === 0 ? email.toUpperCase() : email, `wrong${i}`)
      assert.equal(wrong.status, 401)
    }
    // Then even the right password is refused
    for (const password of ['wrong5', 'password123']) {
      const res = await login(email, password)
      assert.equal(res.status, 429)
      assert.equal(res.body.error, 'too_many_attempts')
      assert.equal(res.body.retry_after_minutes, 15)
    }
    // Other accounts are not affected
    assert.equal((await login('customer@sonic.ph')).status, 200)
  })
})

describe('register and apply', () => {
  const stamp = Date.now()

  test('customer sign-up is active right away and can call /me', async () => {
    const email = `new${stamp}@test.ph`
    const reg = await call('POST', '/auth/register', {
      full_name: 'Test Customer', email, contact_number: '09170000000', password: 'password123',
    })
    assert.equal(reg.status, 201)
    assert.equal(reg.body.user.account_status, 'active')
    const me = await call('GET', '/auth/me', null, reg.body.token)
    assert.equal(me.body.user.email, email)
  })

  test('duplicate email is rejected (case-insensitive)', async () => {
    const reg = await call('POST', '/auth/register', {
      full_name: 'Dup', email: 'CUSTOMER@sonic.ph', contact_number: '09170000000', password: 'password123',
    })
    assert.equal(reg.status, 409)
    assert.equal(reg.body.error, 'email_taken')
  })

  test('bad input is rejected', async () => {
    const short = await call('POST', '/auth/register', {
      full_name: 'X', email: `x${stamp}@test.ph`, contact_number: '09170000000', password: 'short',
    })
    assert.equal(short.body.error, 'weak_password')
    const phone = await call('POST', '/auth/register', {
      full_name: 'X', email: `x${stamp}@test.ph`, contact_number: '12345', password: 'password123',
    })
    assert.equal(phone.body.error, 'invalid_contact_number')
  })

  test('rider application creates an inactive account with a rider profile', async () => {
    const email = `rider${stamp}@test.ph`
    const res = await call('POST', '/auth/apply', {
      role: 'rider', full_name: 'New Rider', email, contact_number: '09181112222', password: 'password123',
      vehicle_type: 'Motorcycle', plate_number: 'ABC 123',
    })
    assert.equal(res.status, 201)
    assert.equal((await login(email, 'password123')).body.error, 'inactive')
    const { rows } = await pool.query(
      'SELECT p.vehicle_type FROM rider_profiles p JOIN users u USING (user_id) WHERE u.email = $1', [email])
    assert.equal(rows[0].vehicle_type, 'Motorcycle')
  })

  test('nobody can apply as admin', async () => {
    const res = await call('POST', '/auth/apply', {
      role: 'admin', full_name: 'X', email: `a${stamp}@test.ph`, contact_number: '09170000000', password: 'password123',
    })
    assert.equal(res.body.error, 'invalid_role')
  })
})

describe('tokens and roles', () => {
  test('no token or a fake token is refused', async () => {
    assert.equal((await call('GET', '/auth/me')).status, 401)
    assert.equal((await call('GET', '/auth/me', null, 'not.a.token')).body.error, 'invalid_token')
  })

  test('customers cannot upload photos (operator only)', async () => {
    const { body } = await login('customer@sonic.ph')
    const res = await call('POST', '/uploads/restaurants', {}, body.token)
    assert.equal(res.status, 403)
  })

  test('profile update and password change', async () => {
    const email = `pw${Date.now()}@test.ph`
    const reg = await call('POST', '/auth/register', {
      full_name: 'PW Test', email, contact_number: '09170000000', password: 'password123',
    })
    const token = reg.body.token
    const upd = await call('PATCH', '/auth/me', { full_name: 'PW Renamed', email, contact_number: '09179999999' }, token)
    assert.equal(upd.body.user.full_name, 'PW Renamed')

    const wrong = await call('POST', '/auth/change-password', { current_password: 'nope', new_password: 'newpass123' }, token)
    assert.equal(wrong.body.error, 'wrong_password')
    const ok = await call('POST', '/auth/change-password', { current_password: 'password123', new_password: 'newpass123' }, token)
    assert.equal(ok.status, 200)
    assert.equal((await login(email, 'newpass123')).status, 200)
  })
})
