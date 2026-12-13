// Notification API tests. Needs a seeded database: npm run db:reset, then npm test.
// Uses two brand-new customers, so the demo accounts' notifications are not touched.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'
import { notify } from '../src/utils/notify.js'

let me // { token, id }
let other

async function newCustomer(name) {
  const { body } = await call('POST', '/auth/register', {
    full_name: name,
    email: `${name.toLowerCase()}${Date.now()}@test.ph`,
    contact_number: '09171234000',
    password: 'password123',
  })
  return { token: body.token, id: body.user.user_id }
}

const list = async (user, search = '') => (await call('GET', `/notifications${search}`, null, user.token)).body
const count = async (user) => (await call('GET', '/notifications/unread-count', null, user.token)).body
const markRead = (user, id) => call('PUT', `/notifications/${id}/read`, null, user.token)

setup(async () => {
  me = await newCustomer('Notifyme')
  other = await newCustomer('Notifyother')
})

describe('no notifications yet', () => {
  test('empty list, count 0, read-all changes nothing', async () => {
    assert.deepEqual(await list(me), [])
    assert.deepEqual(await count(me), { count: 0 })
    assert.deepEqual((await call('PUT', '/notifications/read-all', null, me.token)).body, { ok: true, updated: 0 })
  })
})

describe('list, count and mark as read', () => {
  test('newest first, with the order number, and only my own', async () => {
    await notify(pool, { user_id: me.id, order_id: 1001, type: 'order_status', message: 'first' })
    await notify(pool, { user_id: me.id, type: 'order_status', message: 'second' }) // no order
    await notify(pool, { user_id: me.id, type: 'order_status', message: 'third' })
    await notify(pool, { user_id: other.id, type: 'order_status', message: 'not yours' })

    const rows = await list(me)
    assert.deepEqual(rows.map((n) => n.message), ['third', 'second', 'first'])
    assert.match(rows[2].order_number, /^SSD-\d{8}-1001$/)
    assert.equal(rows[1].order_number, null)
    assert.equal(rows[0].is_read, false)
    assert.equal(rows[0].read_at, null)
    assert.equal(rows[0].user_id, undefined)
    assert.deepEqual(await count(me), { count: 3 })
    assert.deepEqual(await count(other), { count: 1 })
  })

  test('mark one as read; repeating it keeps the first read time', async () => {
    const [third] = await list(me)
    const res = await markRead(me, third.notification_id)
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { ok: true })
    const [first] = await list(me)
    assert.equal(first.is_read, true)
    assert.ok(first.read_at)
    assert.deepEqual(await count(me), { count: 2 })

    assert.equal((await markRead(me, third.notification_id)).status, 200)
    assert.equal((await list(me))[0].read_at, first.read_at)
  })

  test('unread filter', async () => {
    assert.deepEqual((await list(me, '?unread=true')).map((n) => n.message), ['second', 'first'])
    assert.equal((await list(me, '?unread=false')).length, 3) // false = no filter
    const bad = await call('GET', '/notifications?unread=maybe', null, me.token)
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error, 'invalid')
  })

  test("someone else's notification answers 404 and stays unread", async () => {
    const [theirs] = await list(other)
    const res = await markRead(me, theirs.notification_id)
    assert.equal(res.status, 404)
    assert.equal(res.body.error, 'not_found')
    assert.deepEqual(await count(other), { count: 1 })
  })

  test('unknown id gives 404, a bad id gives 400', async () => {
    assert.equal((await markRead(me, 99999999)).status, 404)
    const bad = await markRead(me, 'abc')
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error, 'invalid_id')
  })

  test('read-all marks only mine and keeps earlier read times', async () => {
    const before = (await list(me))[0].read_at
    assert.deepEqual((await call('PUT', '/notifications/read-all', null, me.token)).body, { ok: true, updated: 2 })
    assert.deepEqual(await count(me), { count: 0 })
    assert.equal((await list(me))[0].read_at, before)
    assert.deepEqual(await count(other), { count: 1 })
  })

  test('the list stops at 50, the count does not', async () => {
    await pool.query(
      "INSERT INTO notifications (user_id, type, message) SELECT $1, 'order_status', 'n' || g FROM generate_series(1, 55) g",
      [other.id],
    )
    assert.equal((await list(other)).length, 50)
    assert.deepEqual(await count(other), { count: 56 })
  })
})

describe('real order flow', () => {
  test('confirming an order notifies its customer and nobody else', async () => {
    const address = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Home', barangay_id: 1, street_address: '1 Test St', landmark: '', is_default: true }, me.token)).body
    const { order } = (await call('POST', '/orders', { address_id: address.address_id, lines: [{ item_id: 1, quantity: 1 }], payment_method: 'cod' }, me.token)).body
    const beforeOther = await count(other)

    const operator = { token: await loginAs('operator@sonic.ph') }
    const res = await call('POST', `/staff/orders/${order.order_id}/advance`, {}, operator.token)
    assert.equal(res.status, 200)

    const [latest] = await list(me, '?unread=true')
    assert.equal(latest.order_id, order.order_id)
    assert.equal(latest.order_number, order.order_number)
    assert.match(latest.message, /confirmed your order/)
    assert.deepEqual(await count(other), beforeOther)

    // Leave no live test order behind.
    await call('POST', `/staff/orders/${order.order_id}/reject`, { reason: 'Test order' }, operator.token)
  })
})

describe('who may use it', () => {
  test('every role can open their own list', async () => {
    for (const role of ['customer', 'rider', 'operator', 'admin']) {
      const token = await loginAs(`${role}@sonic.ph`)
      const res = await call('GET', '/notifications', null, token)
      assert.equal(res.status, 200)
      assert.ok(Array.isArray(res.body))
    }
  })

  test('not logged in gives 401 on every route', async () => {
    const routes = [
      ['GET', '/notifications'],
      ['GET', '/notifications/unread-count'],
      ['PUT', '/notifications/read-all'],
      ['PUT', '/notifications/1/read'],
      ['GET', '/notifications/reminders'],
      ['GET', '/notifications/summary'],
    ]
    for (const [method, path] of routes) {
      const res = await call(method, path)
      assert.equal(res.status, 401)
      assert.equal(res.body.error, 'no_token')
    }
  })
})

// ======================================================================
// Events: who is told what (the event table in README.md)
// ======================================================================
// Staff = every active operator and the admin, minus whoever did the action. Ana (operator) and Jose (admin)
// stand for "staff". Each check looks only at notifications created after a mark, so older rows don't matter.

const TO_BUY = [{ item_id: 1, quantity: 1 }] // Kusina ni Aling Rosa (to buy), ₱95.00
const TO_PICKUP = [{ item_id: 9, quantity: 1 }] // Golden Roast Express (to pickup)

const ev = {} // shared state for the event tests: tokens, ids, orders
const lastId = async () => (await pool.query('SELECT COALESCE(max(notification_id), 0) AS id FROM notifications')).rows[0].id
// Messages one user received after the mark (oldest first)
async function received(userId, mark, orderId = null) {
  const { rows } = await pool.query(
    'SELECT type, message, order_id FROM notifications WHERE user_id = $1 AND notification_id > $2 AND ($3::int IS NULL OR order_id = $3) ORDER BY notification_id',
    [userId, mark, orderId],
  )
  return rows
}
const texts = (rows) => rows.map((r) => r.message)
const userIdOf = async (email) => (await pool.query('SELECT user_id FROM users WHERE email = $1', [email])).rows[0].user_id
const staffCall = (method, path, body, token = ev.ana) => call(method, `/staff${path}`, body, token)
const reminders = async (token) => (await call('GET', '/notifications/reminders', null, token)).body
const reminder = async (token, key) => (await reminders(token)).find((r) => r.key === key)

async function placeOrder(lines, payment_method = 'cod') {
  const res = await call('POST', '/orders', { address_id: ev.addressId, lines, payment_method }, me.token)
  assert.equal(res.status, 201)
  return res.body.order
}

async function newRider(name) {
  const email = `${name.toLowerCase().replace(/\s+/g, '')}${Date.now()}@test.ph`
  const created = await staffCall('POST', '/users/riders', { full_name: name, email, contact_number: '09181230000', password: 'temp12345', vehicle_type: 'Motorcycle', plate_number: 'ABC 123' })
  assert.equal(created.status, 201)
  const token = (await call('POST', '/auth/login', { email, password: 'temp12345' })).body.token
  return { id: created.body.user.user_id, token, name }
}

describe('events: orders', () => {
  test('setup: staff accounts and an address', async () => {
    ev.ana = await loginAs('operator@sonic.ph')
    ev.admin = await loginAs('admin@sonic.ph')
    ev.anaId = await userIdOf('operator@sonic.ph')
    ev.adminId = await userIdOf('admin@sonic.ph')
    ev.addressId = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Work', barangay_id: 1, street_address: '2 Test St' }, me.token)).body.address_id
  })

  test('1: a new order goes to every operator and the admin, not to customers', async () => {
    const mark = await lastId()
    const order = await placeOrder(TO_BUY)
    for (const staffId of [ev.anaId, ev.adminId]) {
      const [note] = await received(staffId, mark, order.order_id)
      assert.equal(note.type, 'new_order')
      assert.match(note.message, new RegExp(`^New order ${order.order_number} from Notifyme – ₱135\\.00, COD, 1 store$`))
    }
    assert.deepEqual(await received(me.id, mark), [])
    assert.deepEqual(await received(other.id, mark), [])
    ev.cancelled = order
  })

  test('3: a customer cancel tells staff', async () => {
    const mark = await lastId()
    assert.equal((await call('POST', `/orders/${ev.cancelled.order_id}/cancel`, { reason: 'Changed my mind' }, me.token)).status, 200)
    assert.deepEqual(texts(await received(ev.anaId, mark)), [`${ev.cancelled.order_number} was cancelled by the customer.`])
    assert.equal((await received(ev.adminId, mark)).length, 1)
  })

  test('a failed action creates no notification (reject without a reason)', async () => {
    const order = await placeOrder(TO_PICKUP)
    const mark = await lastId()
    const res = await staffCall('POST', `/orders/${order.order_id}/reject`, { reason: '' })
    assert.equal(res.body.error, 'reason_required')
    assert.equal(await lastId(), mark)
    ev.pickup = order
  })

  test('4 + 22: confirming a to-pickup order tells the customer, and the OTHER staff to send it by Messenger', async () => {
    const mark = await lastId()
    assert.equal((await staffCall('POST', `/orders/${ev.pickup.order_id}/advance`)).status, 200)
    assert.match(texts(await received(me.id, mark)).join(), /confirmed your order/)
    assert.deepEqual(await received(ev.anaId, mark), []) // Ana did it herself
    const [admin] = await received(ev.adminId, mark)
    assert.equal(admin.type, 'store')
    assert.equal(admin.message, `Send ${ev.pickup.order_number} to Golden Roast Express on Messenger.`)
  })

  test('21: a to-buy order with no free rider tells the other staff', async () => {
    // Nobody may be free for this one: available riders are parked offline for a moment.
    const { rows } = await pool.query("UPDATE rider_profiles SET availability_status = 'offline' WHERE availability_status = 'available' RETURNING user_id")
    try {
      const order = await placeOrder(TO_BUY)
      const mark = await lastId()
      assert.equal((await staffCall('POST', `/orders/${order.order_id}/advance`)).status, 200)
      assert.deepEqual(texts(await received(ev.adminId, mark, order.order_id)), [`${order.order_number} is waiting for a free rider.`])
      assert.deepEqual(await received(ev.anaId, mark), [])
      await staffCall('POST', `/orders/${order.order_id}/reject`, { reason: 'Test order' })
    } finally {
      await pool.query("UPDATE rider_profiles SET availability_status = 'available' WHERE user_id = ANY($1::int[])", [rows.map((r) => r.user_id)])
    }
  })
})

describe('events: riders and delivery', () => {
  test('13: starting a shift tells staff', async () => {
    ev.r1 = await newRider('Notif Rider One')
    ev.r2 = await newRider('Notif Rider Two')
    const mark = await lastId()
    assert.equal((await call('POST', '/rider/shift/start', null, ev.r1.token)).status, 201)
    assert.ok(texts(await received(ev.anaId, mark)).includes('Notif Rider One started a shift.'))
    assert.ok(texts(await received(ev.adminId, mark)).includes('Notif Rider One started a shift.'))
    assert.equal((await call('POST', '/rider/shift/start', null, ev.r2.token)).status, 201)
  })

  test('6 + 7: assigned rider is told; a rider moved away is told too', async () => {
    const id = ev.pickup.order_id
    await staffCall('POST', `/orders/${id}/assign`, { rider_id: ev.r1.id })
    const mark = await lastId()
    await staffCall('POST', `/orders/${id}/assign`, { rider_id: ev.r2.id })
    assert.deepEqual(texts(await received(ev.r1.id, mark, id)), [`${ev.pickup.order_number} was moved to another rider.`])
    assert.match(texts(await received(ev.r2.id, mark, id))[0], /^New delivery: /)
    assert.deepEqual(await received(me.id, mark), []) // the customer hears about the rider only on accept
  })

  test('9: a reject tells staff what to do next', async () => {
    const id = ev.pickup.order_id
    const pending = (await call('GET', '/rider/deliveries', null, ev.r2.token)).body.pending.find((e) => e.order.order_id === id)
    const mark = await lastId()
    await call('POST', `/rider/assignments/${pending.assignment.assignment_id}/reject`, null, ev.r2.token)
    assert.deepEqual(texts(await received(ev.anaId, mark, id)), [`Notif Rider Two rejected ${ev.pickup.order_number} – assign another rider.`])
  })

  test('8 + 6: an accept tells staff, and the customer who their rider is', async () => {
    const id = ev.pickup.order_id
    await staffCall('POST', `/orders/${id}/assign`, { rider_id: ev.r1.id })
    const pending = (await call('GET', '/rider/deliveries', null, ev.r1.token)).body.pending.find((e) => e.order.order_id === id)
    const mark = await lastId()
    await call('POST', `/rider/assignments/${pending.assignment.assignment_id}/accept`, null, ev.r1.token)
    assert.deepEqual(texts(await received(ev.anaId, mark)), [`Notif Rider One accepted ${ev.pickup.order_number}.`])
    assert.deepEqual(texts(await received(me.id, mark)), [`${ev.pickup.order_number}: Your rider is Notif Rider One (Motorcycle, ABC 123).`])
  })

  test('opening an order marks only MY notifications about it as read', async () => {
    const id = ev.pickup.order_id
    const unread = async (userId) =>
      (await pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND order_id = $2 AND NOT is_read', [userId, id])).rows[0].n
    assert.ok((await unread(me.id)) > 0)
    assert.ok((await unread(ev.anaId)) > 0)
    const adminBefore = await unread(ev.adminId)
    assert.ok(adminBefore > 0)

    await call('GET', `/orders/${id}`, null, me.token)
    assert.equal(await unread(me.id), 0)
    assert.ok((await unread(ev.anaId)) > 0)

    await staffCall('GET', `/orders/${id}`)
    assert.equal(await unread(ev.anaId), 0)
    assert.equal(await unread(ev.adminId), adminBefore) // the admin hasn't opened it

    await call('GET', `/rider/deliveries/${id}`, null, ev.r1.token)
    assert.equal(await unread(ev.r1.id), 0)
  })

  test('10 + 11: delivered tells staff and asks the customer for a rating', async () => {
    const id = ev.pickup.order_id
    await staffCall('POST', `/orders/${id}/stores/2/sent`)
    await staffCall('POST', `/orders/${id}/advance`) // preparing
    await staffCall('POST', `/orders/${id}/advance`) // ready for pickup
    await call('POST', `/rider/deliveries/${id}/advance`, null, ev.r1.token) // picked up
    await call('POST', `/rider/deliveries/${id}/advance`, null, ev.r1.token) // on the way
    const mark = await lastId()
    assert.equal((await call('POST', `/rider/deliveries/${id}/advance`, null, ev.r1.token)).body.order.order_status, 'delivered')
    assert.deepEqual(texts(await received(ev.anaId, mark)), [`${ev.pickup.order_number} was delivered by Notif Rider One.`])
    assert.deepEqual(texts(await received(me.id, mark)), [
      `${ev.pickup.order_number}: Your order was delivered.`,
      `${ev.pickup.order_number}: Enjoy! Rate your order and rider.`,
    ])
  })

  test('customer reminder: rate the delivered order; gone after rating', async () => {
    const r = await reminder(me.token, 'rate_order')
    assert.equal(r.link, `/customer/orders/${ev.pickup.order_id}/rate`)
    assert.equal(await reminder(other.token, 'rate_order'), undefined)
    assert.equal(r.ignorable, true)
  })

  test('"Not now" hides the rating reminder (the order can still be rated); other reminders cannot be ignored', async () => {
    assert.equal((await call('POST', '/notifications/reminders/pay_now/ignore', {}, me.token)).body.error, 'not_ignorable')
    assert.equal((await call('POST', '/notifications/reminders/rate_order/ignore', {}, ev.r1.token)).body.error, 'not_ignorable')
    const res = await call('POST', '/notifications/reminders/rate_order/ignore', {}, me.token)
    assert.equal(res.status, 200)
    assert.equal(await reminder(me.token, 'rate_order'), undefined)
    assert.equal((await call('POST', '/notifications/reminders/rate_order/ignore', {}, me.token)).status, 200) // twice is fine
  })

  test('12: only low ratings (2 stars or less) reach staff', async () => {
    const mark = await lastId()
    const res = await call('POST', `/orders/${ev.pickup.order_id}/reviews`, { restaurantRatings: [{ restaurant_id: 2, rating: 2, comment: 'Cold' }], riderRating: { rating: 5 } }, me.token)
    assert.equal(res.status, 201)
    const notes = await received(ev.anaId, mark)
    assert.deepEqual(texts(notes), [`New 2★ review for Golden Roast Express on ${ev.pickup.order_number}`])
    assert.equal(notes[0].type, 'review')
    assert.equal(await reminder(me.token, 'rate_order'), undefined)
  })
})

describe('events: money and accounts', () => {
  test('14: petty cash entries tell the rider', async () => {
    const shiftId = (await pool.query("SELECT shift_id FROM rider_shifts WHERE rider_id = $1 AND status = 'open'", [ev.r1.id])).rows[0].shift_id
    ev.r1Shift = shiftId
    const mark = await lastId()
    await call('POST', `/staff/shifts/${shiftId}/petty-cash`, { txn_type: 'cash_issued', amount: 500 }, ev.ana)
    await call('POST', `/staff/shifts/${shiftId}/petty-cash`, { txn_type: 'gcash_topup', amount: 200, gcash_reference_id: '987654' }, ev.ana)
    assert.deepEqual(texts(await received(ev.r1.id, mark)), ['Sonic issued ₱500.00 petty cash.', 'GCash top-up of ₱200.00 received (ref 987654).'])
    assert.deepEqual(await received(ev.anaId, mark), [])
  })

  test('13 + reminder: ending a shift tells staff; the unsettled shift reminder shows until it is settled', async () => {
    const before = (await reminder(ev.ana, 'unsettled_shifts'))?.count ?? 0
    const mark = await lastId()
    assert.equal((await call('POST', '/rider/shift/end', null, ev.r1.token)).status, 200)
    assert.deepEqual(texts(await received(ev.anaId, mark)), ['Notif Rider One ended a shift – ready to settle.'])
    const r = await reminder(ev.ana, 'unsettled_shifts')
    assert.equal(r.count, before + 1)
    assert.equal(r.link, '/operator/settlements')
    assert.equal((await reminder(ev.admin, 'unsettled_shifts')).link, '/admin/settlements')
  })

  test('15: settling tells the rider; the reminder count drops', async () => {
    const before = (await reminder(ev.ana, 'unsettled_shifts')).count
    const { rows } = await pool.query('SELECT shift_date::text AS day FROM rider_shifts WHERE shift_id = $1', [ev.r1Shift])
    const view = (await call('GET', `/staff/shifts?date=${rows[0].day}`, null, ev.ana)).body.find((v) => v.shift.shift_id === ev.r1Shift)
    const mark = await lastId()
    const res = await call('POST', `/staff/shifts/${ev.r1Shift}/settlement`, { cash_received: view.money.toRemit, payout_method: 'cash', return_petty_cash: true }, ev.ana)
    assert.equal(res.status, 201)
    const [note] = await received(ev.r1.id, mark)
    assert.equal(note.type, 'settlement')
    assert.match(note.message, /^Your shift on [A-Z][a-z]{2} \d{1,2} was settled(: (you remitted|Sonic paid you) ₱[\d,]+\.\d{2}( by cash)?)?\.$/)
    assert.equal((await reminder(ev.ana, 'unsettled_shifts'))?.count ?? 0, before - 1)
  })

  test('16: a savings withdrawal tells the rider with the new balance', async () => {
    const mark = await lastId()
    const res = await call('POST', `/admin/savings/${ev.r1.id}/withdrawals`, { amount: 4, note: 'Test' }, ev.admin)
    assert.equal(res.status, 201)
    assert.deepEqual(texts(await received(ev.r1.id, mark)), ['₱4.00 was withdrawn from your savings. Balance ₱6.00.'])
  })

  test('20: new rates go to every active rider, not to customers or staff', async () => {
    const mark = await lastId()
    const res = await call('POST', '/admin/rate-settings', { extra_store_fee: 15, rider_share_pct: 75, effective_from: '2031-03-10T00:00' }, ev.admin)
    assert.equal(res.status, 201)
    assert.deepEqual(texts(await received(ev.r1.id, mark)), ['New rates from Mar 10: rider share 75%, extra store ₱15.00.'])
    assert.deepEqual(await received(me.id, mark), [])
    assert.deepEqual(await received(ev.adminId, mark), [])
    await pool.query('DELETE FROM rate_settings WHERE setting_id = $1', [res.body.rate.setting_id]) // keep other tests' rates
  })

  test('17 + 18 + 19: applications reach the right staff; approval welcomes the user', async () => {
    const stamp = Date.now()
    const ridersBefore = (await reminder(ev.ana, 'applications'))?.count ?? 0
    const mark = await lastId()
    await call('POST', '/auth/apply', { role: 'rider', full_name: 'Juan Applicant', email: `juan${stamp}@test.ph`, contact_number: '09170000001', password: 'password123', vehicle_type: 'Motorcycle' })
    await call('POST', '/auth/apply', { role: 'operator', full_name: 'Ana Applicant', email: `anaapp${stamp}@test.ph`, contact_number: '09170000002', password: 'password123' })
    assert.deepEqual(texts(await received(ev.anaId, mark)), ['New rider application: Juan Applicant.'])
    assert.deepEqual(texts(await received(ev.adminId, mark)), ['New rider application: Juan Applicant.', 'New operator application: Ana Applicant.'])
    assert.equal((await reminder(ev.ana, 'applications')).count, ridersBefore + 1) // operators: rider applications only
    assert.equal((await reminder(ev.ana, 'applications')).link, '/operator/users')

    const juanId = await userIdOf(`juan${stamp}@test.ph`)
    const approveMark = await lastId()
    assert.equal((await staffCall('PUT', `/users/${juanId}/status`, { account_status: 'active', reason: 'Approved' })).status, 200)
    assert.deepEqual(texts(await received(juanId, approveMark)), ['Welcome! Your account was approved.'])
    assert.equal((await reminder(ev.ana, 'applications'))?.count ?? 0, ridersBefore)
  })
})

// ======================================================================
// Reminders (calculated, never stored)
// ======================================================================
describe('reminders', () => {
  test('a COD order pending for 6 minutes shows for staff; confirming it removes it', async () => {
    const before = (await reminder(ev.ana, 'pending_orders'))?.count ?? 0
    const order = await placeOrder(TO_PICKUP)
    assert.equal((await reminder(ev.ana, 'pending_orders'))?.count ?? 0, before) // new orders don't nag yet
    await pool.query("UPDATE customer_orders SET placed_at = now() - interval '6 minutes' WHERE order_id = $1", [order.order_id])
    const r = await reminder(ev.ana, 'pending_orders')
    assert.equal(r.count, before + 1)
    assert.ok(['warning', 'urgent'].includes(r.level))
    assert.match(r.message, /pending for more than 5 minutes$/)
    if (r.count === 1) assert.equal(r.link, `/operator/orders/${order.order_id}`)

    await staffCall('POST', `/orders/${order.order_id}/advance`)
    assert.equal((await reminder(ev.ana, 'pending_orders'))?.count ?? 0, before)
    ev.reminderOrder = order
  })

  test('an unanswered dispatch: staff after 3 minutes, the rider right away; accepting removes both', async () => {
    const id = ev.reminderOrder.order_id
    const before = (await reminder(ev.ana, 'unanswered_dispatch'))?.count ?? 0
    await staffCall('POST', `/orders/${id}/assign`, { rider_id: ev.r2.id })
    assert.equal((await reminder(ev.r2.token, 'answer_dispatch')).link, '/rider/deliveries')
    assert.equal((await reminder(ev.ana, 'unanswered_dispatch'))?.count ?? 0, before)
    await pool.query(
      "UPDATE delivery_assignments SET assigned_at = now() - interval '4 minutes' WHERE rider_id = $1 AND ended_at IS NULL",
      [ev.r2.id],
    )
    assert.equal((await reminder(ev.ana, 'unanswered_dispatch')).count, before + 1)

    const pending = (await call('GET', '/rider/deliveries', null, ev.r2.token)).body.pending.find((e) => e.order.order_id === id)
    await call('POST', `/rider/assignments/${pending.assignment.assignment_id}/accept`, null, ev.r2.token)
    assert.equal(await reminder(ev.r2.token, 'answer_dispatch'), undefined)
    assert.equal((await reminder(ev.ana, 'unanswered_dispatch'))?.count ?? 0, before)
  })

  test('the to-pickup store not sent yet shows for staff', async () => {
    // reminderOrder is confirmed but Golden Roast was never marked as sent
    const r = await reminder(ev.ana, 'not_sent_to_store')
    assert.ok(r.count >= 1)
    await staffCall('POST', `/orders/${ev.reminderOrder.order_id}/stores/2/sent`)
    assert.equal((await reminder(ev.ana, 'not_sent_to_store'))?.count ?? 0, r.count - 1)
  })

  test('a customer with an unpaid online order is reminded to pay; nobody else is', async () => {
    const order = await placeOrder(TO_PICKUP, 'gcash')
    const r = await reminder(me.token, 'pay_now')
    assert.equal(r.level, 'urgent')
    assert.equal(r.link, `/customer/orders/${order.order_id}`)
    assert.equal(await reminder(other.token, 'pay_now'), undefined)
    await call('POST', `/orders/${order.order_id}/cancel`, { reason: 'Test order' }, me.token)
    assert.equal(await reminder(me.token, 'pay_now'), undefined)
  })

  test('each role gets only its own kind of reminder', async () => {
    const staffKeys = ['pending_orders', 'paid_pending', 'no_rider', 'unanswered_dispatch', 'not_sent_to_store', 'unsettled_shifts', 'applications', 'pending_refunds']
    for (const token of [me.token, other.token, ev.r1.token, ev.r2.token]) {
      for (const r of await reminders(token)) assert.ok(!staffKeys.includes(r.key), r.key)
    }
    for (const r of await reminders(ev.r2.token)) assert.match(r.link, /^\/rider/)
    for (const r of await reminders(me.token)) assert.match(r.link, /^\/customer/)
  })

  test('summary: unread count, newest id and reminders in one call', async () => {
    const { status, body } = await call('GET', '/notifications/summary', null, ev.ana)
    assert.equal(status, 200)
    assert.deepEqual(Object.keys(body).sort(), ['latest_id', 'order_counts', 'reminders', 'unread'])
    const { rows } = await pool.query(
      'SELECT count(*) FILTER (WHERE NOT is_read)::int AS unread, max(notification_id) AS latest FROM notifications WHERE user_id = $1',
      [ev.anaId],
    )
    assert.equal(body.unread, rows[0].unread)
    assert.equal(body.latest_id, rows[0].latest)
    assert.ok(Array.isArray(body.reminders))
    assert.deepEqual(await call('GET', '/notifications/summary', null, (await newCustomer('Summaryempty')).token).then((r) => r.body), { unread: 0, latest_id: 0, reminders: [], order_counts: null })
  })

  test('summary: order counts for the menu badges (staff: live orders, rider: my deliveries)', async () => {
    const counts = async (token) => (await call('GET', '/notifications/summary', null, token)).body.order_counts
    const live = async () =>
      (
        await pool.query(
          `SELECT count(*)::int AS total, count(*) FILTER (WHERE order_status = 'pending')::int AS needs_action
             FROM customer_orders WHERE order_status NOT IN ('delivered', 'cancelled')`,
        )
      ).rows[0]

    // Staff: operator and admin see the same numbers as the Active filter of Live Orders
    const before = await counts(ev.ana)
    assert.deepEqual(before, await live())
    assert.deepEqual(await counts(ev.admin), before)

    // A new order is live and waits for confirmation; cancelling it takes it off the badge
    const order = await placeOrder(TO_BUY)
    assert.deepEqual(await counts(ev.ana), { total: before.total + 1, needs_action: before.needs_action + 1 })
    await call('POST', `/orders/${order.order_id}/cancel`, { reason: 'Test order' }, me.token)
    assert.deepEqual(await counts(ev.ana), before)

    // Rider R2 accepted the reminder order (still in transit): 1 delivery, nothing to answer
    assert.deepEqual(await counts(ev.r2.token), { total: 1, needs_action: 0 })
    // Customers get no badge
    assert.equal(await counts(me.token), null)
  })

  test('clean up: deliver the reminder order', async () => {
    const id = ev.reminderOrder.order_id
    await staffCall('POST', `/orders/${id}/advance`)
    await staffCall('POST', `/orders/${id}/advance`)
    for (let i = 0; i < 3; i++) await call('POST', `/rider/deliveries/${id}/advance`, null, ev.r2.token)
    for (const r of [ev.r1, ev.r2]) await call('POST', '/rider/shift/end', null, r.token)
  })
})

// ======================================================================
// Links
// ======================================================================
describe('links point to the right page for each role', () => {
  const linkOf = async (token, filter) => (await list({ token })).find(filter)?.link

  test('orders: customer, operator, admin and rider pages', async () => {
    const id = ev.pickup.order_id
    assert.equal(await linkOf(me.token, (n) => n.order_id === id), `/customer/orders/${id}`)
    assert.equal(await linkOf(ev.ana, (n) => n.order_id === id), `/operator/orders/${id}`)
    assert.equal(await linkOf(ev.admin, (n) => n.order_id === id), `/admin/orders/${id}`)
    // R1 delivered it: the delivery page. R2 rejected it: only the deliveries list (the details page would be 404).
    assert.equal(await linkOf(ev.r1.token, (n) => n.order_id === id), `/rider/deliveries/${id}`)
    assert.equal(await linkOf(ev.r2.token, (n) => n.order_id === id), '/rider/deliveries')
  })

  test('without an order: wallet, history, settlements, users', async () => {
    assert.equal(await linkOf(ev.r1.token, (n) => n.type === 'petty_cash'), '/rider/wallet')
    assert.equal(await linkOf(ev.r1.token, (n) => n.type === 'savings'), '/rider/wallet')
    assert.equal(await linkOf(ev.r1.token, (n) => n.type === 'settlement'), '/rider/history')
    assert.equal(await linkOf(ev.ana, (n) => n.type === 'shift'), '/operator/settlements')
    assert.equal(await linkOf(ev.admin, (n) => n.type === 'application'), '/admin/users')
  })
})
