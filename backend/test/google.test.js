// "Continue with Google" (auth.routes.js /google, /apply with google_credential, passwordless accounts).
// Real Google tokens can't be made in a test, so a fake checker reads tokens like "google:<id>:<email>:<name>".
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { config } from '../src/config.js'
import { setGoogleVerifier } from '../src/modules/auth/google.js'
import { call, loginAs, pool, setup } from './helpers.js'

setup()
const stamp = Date.now()
const token = (id, email, name = 'Juan Google') => `google:${id}:${email}:${name}`
const google = (body) => call('POST', '/auth/google', body)

before(() => {
  config.googleClientId = 'test-client.apps.googleusercontent.com'
  setGoogleVerifier(async (credential) => {
    const [kind, sub, email, name] = credential.split(':')
    if (kind !== 'google') throw new Error('bad token')
    return { sub, email, name, email_verified: !email.startsWith('unverified') }
  })
})
after(() => {
  setGoogleVerifier(null)
  config.googleClientId = ''
})

describe('a new customer with Google', () => {
  test('first asks for the mobile number (nothing saved), then makes an active account without a password', async () => {
    const email = `juan${stamp}@gmail.com`
    const first = await google({ credential: token(`g1-${stamp}`, email), role: 'customer' })
    assert.equal(first.status, 200)
    assert.deepEqual(first.body, { needs_contact: true, profile: { full_name: 'Juan Google', email } })
    assert.equal((await pool.query('SELECT 1 FROM users WHERE email = $1', [email])).rows.length, 0)

    assert.equal((await google({ credential: token(`g1-${stamp}`, email), role: 'customer', contact_number: '123' })).body.error, 'invalid_contact_number')
    const made = await google({ credential: token(`g1-${stamp}`, email), role: 'customer', contact_number: '09171234567' })
    assert.equal(made.status, 201)
    assert.equal(made.body.user.role, 'customer')
    assert.equal(made.body.user.has_password, false)
    assert.equal(made.body.user.google_linked, true)
    assert.equal(made.body.user.google_id, undefined) // never sent to the browser
    const me = await call('GET', '/auth/me', null, made.body.token)
    assert.equal(me.body.user.email, email)

    // Next time: straight in
    const again = await google({ credential: token(`g1-${stamp}`, email), role: 'customer' })
    assert.equal(again.status, 200)
    assert.ok(again.body.token)
    // No password: the email + password login says "wrong" (no crash), Google still works
    assert.equal((await call('POST', '/auth/login', { email, password: 'anything123', role: 'customer' })).status, 401)
  })

  test('a Google account without a password can set one, then confirm deleting with Google', async () => {
    const email = `setpw${stamp}@gmail.com`
    const { token: jwt } = (await google({ credential: token(`g2-${stamp}`, email), role: 'customer', contact_number: '09171234568' })).body
    assert.equal((await call('POST', '/auth/delete-account', { google_credential: token(`other-${stamp}`, email) }, jwt)).body.error, 'wrong_google')
    assert.equal((await call('POST', '/auth/change-password', { new_password: 'newpass123' }, jwt)).status, 200)
    assert.equal((await call('GET', '/auth/me', null, jwt)).body.user.has_password, true)
    assert.equal((await call('POST', '/auth/login', { email, password: 'newpass123', role: 'customer' })).status, 200)
    // Now that there is a password, changing it needs the current one
    assert.equal((await call('POST', '/auth/change-password', { new_password: 'another123' }, jwt)).status, 400)
  })

  test('deleting a Google-only account is confirmed with the same Google account', async () => {
    const email = `bye${stamp}@gmail.com`
    const { token: jwt } = (await google({ credential: token(`g3-${stamp}`, email), role: 'customer', contact_number: '09171234569' })).body
    assert.equal((await call('POST', '/auth/delete-account', {}, jwt)).body.error, 'missing_fields')
    assert.equal((await call('POST', '/auth/delete-account', { google_credential: token(`g3-${stamp}`, email) }, jwt)).status, 200)
    assert.equal((await google({ credential: token(`g3-${stamp}`, email), role: 'customer' })).body.error, 'inactive')
  })
})

describe('an existing account', () => {
  test('a customer who signed up with a password can use Google with the same email (linked the first time)', async () => {
    const email = `linked${stamp}@gmail.com`
    await call('POST', '/auth/register', { full_name: 'Pass Word', email, contact_number: '09171234570', password: 'password123' })
    const res = await google({ credential: token(`g4-${stamp}`, email), role: 'customer' })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.full_name, 'Pass Word') // their own account, not a new one
    assert.equal((await pool.query('SELECT google_id FROM users WHERE email = $1', [email])).rows[0].google_id, `g4-${stamp}`)
    // Another Google account with the same email can't take it over
    assert.equal((await google({ credential: token(`g5-${stamp}`, email), role: 'customer' })).body.error, 'google_mismatch')
    // The password still works
    assert.equal((await call('POST', '/auth/login', { email, password: 'password123', role: 'customer' })).status, 200)
  })

  test('each login page only takes its own role; operators and admins have no Google login', async () => {
    const res = await google({ credential: token(`g6-${stamp}`, 'rider@sonic.ph'), role: 'customer' })
    assert.equal(res.status, 403)
    assert.equal(res.body.error, 'wrong_login_page')
    assert.equal(res.body.role, 'rider')
    assert.equal((await google({ credential: token(`g7-${stamp}`, 'operator@sonic.ph'), role: 'operator' })).body.error, 'invalid_role')
  })

  test('the demo rider logs in on the rider page with Google; no rider account = apply first', async () => {
    const res = await google({ credential: token(`g8-${stamp}`, 'rider@sonic.ph'), role: 'rider' })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.role, 'rider')
    const none = await google({ credential: token(`g9-${stamp}`, `nobody${stamp}@gmail.com`), role: 'rider' })
    assert.equal(none.status, 404)
    assert.equal(none.body.error, 'no_account')
  })
})

describe('a rider applying with Google', () => {
  test('name and email come from Google; inactive until approved; then Google logs them in', async () => {
    const email = `newrider${stamp}@gmail.com`
    const apply = (body) => call('POST', '/auth/apply', { role: 'rider', google_credential: token(`g10-${stamp}`, email, 'Rico Rider'), ...body })
    assert.equal((await apply({ contact_number: '09171234571' })).body.error, 'missing_fields') // vehicle
    assert.equal((await apply({ contact_number: '09171234571', vehicle_type: 'Motorcycle', plate_number: 'ABC 123' })).status, 201)
    const { rows } = await pool.query('SELECT user_id, full_name, password_hash, account_status FROM users WHERE email = $1', [email])
    assert.deepEqual([rows[0].full_name, rows[0].password_hash, rows[0].account_status], ['Rico Rider', null, 'inactive'])
    assert.equal((await google({ credential: token(`g10-${stamp}`, email), role: 'rider' })).body.error, 'inactive')
    assert.equal((await apply({ contact_number: '09171234571', vehicle_type: 'Motorcycle' })).body.error, 'email_taken')

    const operator = await loginAs('operator@sonic.ph')
    assert.equal((await call('PUT', `/staff/users/${rows[0].user_id}/status`, { account_status: 'active', reason: 'Approved' }, operator)).status, 200)
    assert.equal((await google({ credential: token(`g10-${stamp}`, email), role: 'rider' })).status, 200)
  })

  test('operators can not apply with Google', async () => {
    const res = await call('POST', '/auth/apply', { role: 'operator', google_credential: token(`g11-${stamp}`, `op${stamp}@gmail.com`), contact_number: '09171234572' })
    assert.equal(res.body.error, 'invalid_role')
  })
})

describe('bad or missing Google sign-in', () => {
  test('fake, unverified, missing credential, wrong page, not set up', async () => {
    assert.equal((await google({ credential: 'forged', role: 'customer' })).body.error, 'invalid_google')
    assert.equal((await google({ credential: token(`g12-${stamp}`, `unverified${stamp}@gmail.com`), role: 'customer' })).body.error, 'invalid_google')
    assert.equal((await google({ role: 'customer' })).body.error, 'missing_fields')
    assert.equal((await google({ credential: token(`g13-${stamp}`, 'x@gmail.com') })).body.error, 'invalid_role')
    config.googleClientId = ''
    const off = await google({ credential: token(`g14-${stamp}`, 'x@gmail.com'), role: 'customer' })
    assert.equal(off.status, 409)
    assert.equal(off.body.error, 'google_unavailable')
    config.googleClientId = 'test-client.apps.googleusercontent.com'
  })
})
