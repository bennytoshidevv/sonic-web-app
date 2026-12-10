// Rider API tests (module 5). Needs a seeded database: npm run db:reset, then npm test.
// One brand-new rider does a whole shift: start → accept → pick up → store purchase → deliver → end.
// The tests in this file run in order and build on each other.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'
import { deliveryGross, gasAllowanceFor, orderExtraStoreFees } from '../src/utils/calc.js'

let rider // token of the new rider
let riderId
let customer
let customerId
let operator
let orderId // the order this rider delivers
let assignmentId

setup(async () => {
  const stamp = Date.now()
  const email = `rider${stamp}@test.ph`
  await call('POST', '/auth/apply', {
    role: 'rider', full_name: 'Test Rider', email, contact_number: '09181234003', password: 'password123',
    vehicle_type: 'Motorcycle', plate_number: 'TST 123',
  })
  // Approving applications is module 6; here the account is switched on directly.
  const { rows } = await pool.query("UPDATE users SET account_status = 'active' WHERE email = $1 RETURNING user_id", [email])
  riderId = rows[0].user_id
  rider = (await call('POST', '/auth/login', { email, password: 'password123' })).body.token

  const reg = await call('POST', '/auth/register', {
    full_name: 'Rider Test Customer', email: `ridercust${stamp}@test.ph`, contact_number: '09171234004', password: 'password123',
  })
  customer = reg.body.token
  customerId = reg.body.user.user_id
  operator = await loginAs('operator@sonic.ph')
})

const r = (method, path, body) => call(method, `/rider${path}`, body, rider)
const staff = (path, body) => call('POST', `/staff/orders/${orderId}${path}`, body, operator)

async function placeAndConfirm(token = customer) {
  const address = await call('POST', '/addresses', { zone: 'Zone 1', barangay_id: 5, street_address: 'Zone 3' }, token) // ₱250 fee
  const placed = await call('POST', '/orders', {
    address_id: address.body.address_id, payment_method: 'cod', lines: [{ item_id: 1, quantity: 1 }, { item_id: 13, quantity: 1 }],
  }, token)
  const id = placed.body.order.order_id
  await call('POST', `/staff/orders/${id}/advance`, null, operator) // confirmed
  return id
}

describe('a full shift', () => {
  test('before the shift: empty dashboard, availability needs a shift', async () => {
    const { status, body } = await r('GET', '/dashboard')
    assert.equal(status, 200)
    assert.equal(body.profile.availability_status, 'offline')
    assert.equal(body.shift, null)
    assert.equal(body.hasShiftToday, false)
    assert.deepEqual(body.deliveries, [])
    assert.equal(body.activeDelivery, null)
    assert.equal((await r('PUT', '/availability', { availability_status: 'available' })).body.error, 'no_open_shift')
    assert.equal((await r('PUT', '/availability', { availability_status: 'sleeping' })).body.error, 'invalid_status')
  })

  test('start shift: per-shift deductions are charged and savings deposited', async () => {
    const res = await r('POST', '/shift/start')
    assert.equal(res.status, 201)
    assert.equal(res.body.shift.status, 'open')
    assert.equal((await r('POST', '/shift/start')).body.error, 'already_open')

    const dash = (await r('GET', '/dashboard')).body
    assert.equal(dash.profile.availability_status, 'available')
    assert.equal(dash.hasShiftToday, true)
    assert.deepEqual(dash.deductions.map((d) => [d.name, d.amount]), [['Box rent', 10], ['Rider savings', 10]])
    const wallet = (await r('GET', '/wallet')).body
    assert.deepEqual(wallet.savings.map((e) => [e.entry_type, e.amount, e.shift_date]), [['deposit', 10, dash.shift.shift_date]])
    assert.equal(wallet.savingsPerShift, 10)
  })

  test('a new dispatch shows with the customer, store addresses and pay preview data', async () => {
    orderId = await placeAndConfirm()
    assert.deepEqual((await staff('/assign', { rider_id: riderId })).body, { ok: true })

    const { body } = await r('GET', '/deliveries')
    assert.equal(body.pending.length, 1)
    assert.deepEqual(body.active, [])
    const entry = body.pending[0]
    assignmentId = entry.assignment.assignment_id
    assert.equal(entry.order.order_id, orderId)
    assert.deepEqual(entry.customer, { full_name: 'Rider Test Customer', contact_number: '09171234004' })
    assert.equal(entry.stores[0].address, 'Rizal St., North Centro, Sipocot')
    assert.equal(body.shiftIsOpen, true)
    assert.equal(body.rate.rider_share_pct, 70)
    assert.equal(body.tiers.length, 5)
  })

  test('accept: the rider becomes busy; the dispatch can no longer be rejected', async () => {
    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).body.error, 'not_assigned') // not accepted yet
    assert.deepEqual((await r('POST', `/assignments/${assignmentId}/accept`)).body, { ok: true })
    assert.equal((await r('POST', `/assignments/${assignmentId}/reject`)).status, 404)
    const { body } = await r('GET', '/deliveries')
    assert.equal(body.active.length, 1)
    assert.equal(body.availability, 'busy')
    assert.equal((await r('POST', '/shift/end')).body.error, 'delivery_in_progress')
    // Accepted but not picked up yet: the location is not shared
    assert.equal((await r('POST', `/deliveries/${orderId}/location`, { latitude: 13.77, longitude: 122.98 })).body.error, 'not_on_the_way')
  })

  // Both stores of this order are "to buy": the rider orders and pays at the store, so staff don't mark it
  // preparing or ready. (A to-pickup order still needs ready_for_pickup: test/fulfillment.test.js.)
  test('a to-buy order: the rider buys it and picks it up right after it is confirmed', async () => {
    assert.equal((await staff('/advance')).body.error, 'not_allowed') // staff can't mark it preparing
    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).body.order.order_status, 'picked_up')
  })

  test('store purchase with petty cash, up to what is on hand', async () => {
    assert.equal((await r('POST', `/deliveries/${orderId}/purchases`, { amount: 50 })).body.error, 'not_enough') // nothing issued yet
    const { rows } = await pool.query("SELECT shift_id FROM rider_shifts WHERE rider_id = $1 AND status = 'open'", [riderId])
    await pool.query(
      "INSERT INTO petty_cash_transactions (shift_id, txn_type, amount, processed_by) VALUES ($1, 'cash_issued', 500, 3)",
      [rows[0].shift_id],
    )
    assert.equal((await r('POST', `/deliveries/${orderId}/purchases`, { amount: -5 })).body.error, 'invalid_amount')
    assert.equal((await r('POST', `/deliveries/${orderId}/purchases`, { amount: 600 })).body.error, 'not_enough')
    assert.equal((await r('POST', `/deliveries/${orderId}/purchases`, { amount: 174 })).status, 201)

    const details = (await r('GET', `/deliveries/${orderId}`)).body
    assert.deepEqual(details.orderPurchases.map((t) => t.amount), [174])
    assert.deepEqual(details.shiftPettyCash.map((t) => t.txn_type), ['cash_issued', 'purchase'])
    assert.equal(details.shiftIsOpen, true)
    assert.equal(details.earning, null)
  })

  test("rider's location: shared while picked up / on the way; the customer and staff see the latest point", async () => {
    const customerView = async () => (await call('GET', `/orders/${orderId}`, null, customer)).body
    const staffView = async () => (await call('GET', `/staff/orders/${orderId}`, null, operator)).body
    assert.equal((await customerView()).rider_location, null) // picked up, but the phone sent nothing yet

    // A real point is required
    for (const bad of [{}, { latitude: 13.77 }, { latitude: 'abc', longitude: 122.98 }, { latitude: 91, longitude: 122.98 }, { latitude: 13.77, longitude: 181 }]) {
      const res = await r('POST', `/deliveries/${orderId}/location`, bad)
      assert.equal(res.status, 400, JSON.stringify(bad))
      assert.equal(res.body.error, 'invalid_location')
    }

    const first = await r('POST', `/deliveries/${orderId}/location`, { latitude: 13.7680123, longitude: 122.9774319 })
    assert.equal(first.status, 200)
    assert.equal(first.body.ok, true)
    assert.ok(first.body.rider_location_at)
    // Only the latest point is kept
    await r('POST', `/deliveries/${orderId}/location`, { latitude: 13.771, longitude: 122.981 })
    const seen = (await customerView()).rider_location
    assert.deepEqual([seen.latitude, seen.longitude], [13.771, 122.981])
    assert.ok(seen.updated_at)
    assert.deepEqual((await staffView()).rider_location, seen)

    // Nobody else can send this order's location
    const marcelo = await loginAs('rider@sonic.ph')
    const other = await call('POST', `/rider/deliveries/${orderId}/location`, { latitude: 1, longitude: 1 }, marcelo)
    assert.equal(other.status, 404)
    assert.equal(other.body.error, 'not_assigned')
    assert.equal((await call('POST', `/rider/deliveries/${orderId}/location`, { latitude: 1, longitude: 1 }, customer)).status, 403)
    assert.deepEqual((await customerView()).rider_location, seen) // unchanged
  })

  test("rider's location: saved with the time the phone measured it, never newer than now, never older than the saved one", async () => {
    const send = (body) => r('POST', `/deliveries/${orderId}/location`, body)
    const savedPoint = async () => (await call('GET', `/orders/${orderId}`, null, customer)).body.rider_location
    const near = (a, b, ms = 5000) => Math.abs(new Date(a) - new Date(b)) < ms
    // Start from a point saved 10 minutes ago (the test before saved one "now")
    await pool.query("UPDATE deliveries SET rider_location_at = now() - interval '10 minutes' WHERE order_id = $1", [orderId])

    // A point measured 2 minutes ago, sent now: the customer sees "2 min ago", not "just now"
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString()
    const res = await send({ latitude: 13.775, longitude: 122.985, measured_at: twoMinAgo })
    assert.equal(res.status, 200)
    assert.ok(near(res.body.rider_location_at, twoMinAgo), res.body.rider_location_at)
    assert.ok(near((await savedPoint()).updated_at, twoMinAgo))

    // Sent late: a point measured before the saved one is ignored
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    const late = await send({ latitude: 1.5, longitude: 1.5, measured_at: fiveMinAgo })
    assert.equal(late.status, 200)
    assert.ok(near(late.body.rider_location_at, twoMinAgo)) // the saved time comes back
    assert.equal((await savedPoint()).latitude, 13.775)

    // Phone clock ahead: a time in the future counts as now
    const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const ahead = await send({ latitude: 13.776, longitude: 122.986, measured_at: inOneHour })
    assert.ok(near(ahead.body.rider_location_at, new Date()))
    assert.equal((await savedPoint()).latitude, 13.776)

    // Not a date
    const bad = await send({ latitude: 13.776, longitude: 122.986, measured_at: 'yesterday-ish' })
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error, 'invalid_location')
  })

  test('delivered: COD paid, pay snapshot, per-delivery deduction, rider free again', async () => {
    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).body.order.order_status, 'on_the_way')
    // On the way: still shared
    assert.equal((await r('POST', `/deliveries/${orderId}/location`, { latitude: 13.772, longitude: 122.982 })).status, 200)
    assert.equal((await call('GET', `/orders/${orderId}`, null, customer)).body.rider_location.latitude, 13.772)
    const done = await r('POST', `/deliveries/${orderId}/advance`)
    assert.equal(done.body.order.order_status, 'delivered')
    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).status, 404) // assignment completed
    // Delivered: the location is erased and can't be sent any more
    const { rows: point } = await pool.query('SELECT rider_latitude, rider_longitude, rider_location_at FROM deliveries WHERE order_id = $1', [orderId])
    assert.deepEqual(point[0], { rider_latitude: null, rider_longitude: null, rider_location_at: null })
    assert.equal((await r('POST', `/deliveries/${orderId}/location`, { latitude: 13.77, longitude: 122.98 })).body.error, 'not_assigned')

    const order = (await call('GET', `/orders/${orderId}`, null, customer)).body
    assert.equal(order.rider_location, null)
    assert.equal(order.payment.payment_status, 'paid')
    assert.deepEqual(order.history.slice(-3).map((h) => h.status), ['picked_up', 'on_the_way', 'delivered'])
    assert.equal(order.rider.user_id, riderId)

    const details = (await r('GET', `/deliveries/${orderId}`)).body
    assert.equal(details.assignment.end_reason, 'completed')
    assert.equal(details.earning.gas_allowance_amount, 50) // ₱250 fee → ₱50 tier
    assert.equal(details.earning.rider_share_pct, 70)

    const dash = (await r('GET', '/dashboard')).body
    assert.equal(dash.profile.availability_status, 'available')
    assert.equal(dash.activeDelivery, null)
    assert.equal(dash.deliveries.length, 1)
    const run = dash.deliveries[0]
    // ₱50 allowance + ₱140 share + ₱10 extra store = ₱200
    assert.equal(deliveryGross(run.order.base_delivery_fee, run.earning.gas_allowance_amount, run.earning.rider_share_pct, orderExtraStoreFees(run.stores)), 200)
    assert.deepEqual(dash.deductions.map((d) => d.name), ['Box rent', 'Rider savings', 'Operator fee'])

    const { rows } = await pool.query("SELECT message FROM notifications WHERE user_id = $1 AND order_id = $2 ORDER BY notification_id", [customerId, orderId])
    // "Your order was delivered." then the rating reminder
    assert.match(rows.at(-2).message, /delivered/)
    assert.match(rows.at(-1).message, /Rate your order and rider/)
  })

  test('history and wallet', async () => {
    const history = (await r('GET', '/history')).body
    assert.equal(history.length, 1)
    assert.equal(history[0].runs[0].customer_name, 'Rider Test Customer')
    assert.equal(history[0].settlement, null)
    assert.equal(history[0].deductions.length, 3)
    const wallet = (await r('GET', '/wallet')).body
    assert.equal(wallet.shift.status, 'open')
    assert.equal(wallet.pettyCash.find((t) => t.txn_type === 'purchase').order_number, order_number_of(history))
  })

  test('end the shift; no second shift on the same day', async () => {
    const res = await r('POST', '/shift/end')
    assert.equal(res.body.shift.status, 'closed')
    assert.equal((await r('GET', '/dashboard')).body.profile.availability_status, 'offline')
    assert.equal((await r('POST', '/shift/end')).body.error, 'no_open_shift')
    assert.equal((await r('POST', '/shift/start')).body.error, 'already_today')
  })
})

function order_number_of(history) {
  return history[0].runs[0].order.order_number
}

describe('pay rule and the open-shift rule', () => {
  test('pay examples with the tiers and rate the API uses: ₱250 → ₱190, +₱10 per extra store', async () => {
    const marcelo = await loginAs('rider@sonic.ph')
    const { tiers, rate } = (await call('GET', '/rider/deliveries', null, marcelo)).body
    const allowance = gasAllowanceFor(250, tiers) // from the BARANGAY fee only
    assert.equal(allowance, 50)
    assert.equal(deliveryGross(250, allowance, rate.rider_share_pct, 0), 190) // ₱50 + ₱140
    assert.equal(deliveryGross(250, allowance, rate.rider_share_pct, 10), 200) // 1 extra store
    assert.equal(deliveryGross(250, allowance, rate.rider_share_pct, 20), 210) // 2 extra stores
  })

  test('a delivery cannot be moved without an open shift', async () => {
    // Carlo (8) has an open shift today. He accepts a delivery, then his shift is closed behind his back
    // (the rider app itself blocks "end shift" during a delivery, so this can only happen in the database).
    orderId = await placeAndConfirm()
    await staff('/assign', { rider_id: 8 })
    const carlo = await loginAs('carlo@sonic.ph')
    const pending = (await call('GET', '/rider/deliveries', null, carlo)).body.pending.find((e) => e.order.order_id === orderId)
    await call('POST', `/rider/assignments/${pending.assignment.assignment_id}/accept`, null, carlo)

    const { rows } = await pool.query("UPDATE rider_shifts SET status = 'closed', ended_at = now() WHERE rider_id = 8 AND status = 'open' RETURNING shift_id", [])
    try {
      const res = await call('POST', `/rider/deliveries/${orderId}/advance`, null, carlo)
      assert.equal(res.status, 409)
      assert.equal(res.body.error, 'no_open_shift')
      assert.equal((await call('GET', `/orders/${orderId}`, null, customer)).body.order.order_status, 'confirmed') // unchanged
    } finally {
      await pool.query("UPDATE rider_shifts SET status = 'open', ended_at = NULL WHERE shift_id = $1", [rows[0].shift_id])
    }
    // With the shift open again, Carlo finishes the delivery (so the demo state stays clean)
    for (let i = 0; i < 3; i++) await call('POST', `/rider/deliveries/${orderId}/advance`, null, carlo)
    assert.equal((await call('GET', `/orders/${orderId}`, null, customer)).body.order.order_status, 'delivered')
  })
})

describe('rejecting a dispatch and privacy', () => {
  test('Carlo rejects a dispatch: it ends and the operator can reassign', async () => {
    orderId = await placeAndConfirm()
    await staff('/assign', { rider_id: 8 })
    const carlo = await loginAs('carlo@sonic.ph')
    const pending = (await call('GET', '/rider/deliveries', null, carlo)).body.pending.find((e) => e.order.order_id === orderId)
    assert.deepEqual((await call('POST', `/rider/assignments/${pending.assignment.assignment_id}/reject`, null, carlo)).body, { ok: true })
    const order = (await call('GET', `/staff/orders/${orderId}`, null, operator)).body
    assert.equal(order.assignments.at(-1).rider_id, 8)
    assert.equal(order.assignments.at(-1).end_reason, 'rejected')
    // A to-buy order goes to the next free rider; nobody else is free here, so it waits for a rider.
    assert.equal(order.currentAssignment, null)
    assert.equal(order.order.waiting_for_rider, true)
    // Cancel it, so a rider who starts a shift in a later test file doesn't receive it.
    await staff('/reject', { reason: 'Test order' })
  })

  test("another rider's delivery answers 404", async () => {
    const marcelo = await loginAs('rider@sonic.ph')
    assert.equal((await call('GET', `/rider/deliveries/${orderId}`, null, marcelo)).status, 404)
    assert.equal((await call('POST', '/rider/deliveries/1001/advance', null, rider)).body.error, 'not_assigned')
    assert.equal((await call('GET', '/rider/deliveries/1001', null, marcelo)).body.order.order_id, 1001)
  })

  test('riders only', async () => {
    assert.equal((await call('GET', '/rider/dashboard')).status, 401)
    assert.equal((await call('GET', '/rider/dashboard', null, customer)).status, 403)
    assert.equal((await call('GET', '/rider/dashboard', null, operator)).status, 403)
  })
})
