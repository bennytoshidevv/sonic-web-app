// Undo after a misclick, and the customer's "Did you get your order?" (received / not received).
// Needs a seeded database (npm test rebuilds it). The tests in this file run in order and build on each other:
// one new rider on shift (the seeded available riders are set offline meanwhile, so the to-buy order is
// auto-assigned to this rider), one customer.
// Demo stores: item 1 = Kusina ni Aling Rosa (to buy), item 9 = Golden Roast Express (restaurant 2, to pickup).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let operator
let rider
let riderId
let customer
let customerId
let addressId
let orderId // the to-buy order this rider delivers
let parkedRiders = []

setup(async () => {
  operator = await loginAs('operator@sonic.ph')
  const stamp = Date.now()
  const email = `undo${stamp}@test.ph`
  const created = await call('POST', '/staff/users/riders', { full_name: 'Undo Rider', email, contact_number: '09181230001', password: 'temp12345', vehicle_type: 'Motorcycle' }, operator)
  riderId = created.body.user.user_id
  rider = (await call('POST', '/auth/login', { email, password: 'temp12345' })).body.token

  const reg = await call('POST', '/auth/register', {
    full_name: 'Undo Customer', email: `undocust${stamp}@test.ph`, contact_number: '09171230002', password: 'password123',
  })
  customer = reg.body.token
  customerId = reg.body.user.user_id
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', barangay_id: 5, street_address: 'Zone 3' }, customer)).body.address_id // ₱250 fee

  const { rows } = await pool.query("UPDATE rider_profiles SET availability_status = 'offline' WHERE availability_status = 'available' RETURNING user_id")
  parkedRiders = rows.map((r) => r.user_id)
})

const r = (method, path, body) => call(method, `/rider${path}`, body, rider)
const staffUndo = (id) => call('POST', `/staff/orders/${id}/undo`, null, operator)
const riderUndo = (id) => r('POST', `/deliveries/${id}/undo`)
const advance = (id) => r('POST', `/deliveries/${id}/advance`)
const customerOrder = async (id) => (await call('GET', `/orders/${id}`, null, customer)).body

async function place(lines) {
  const res = await call('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines }, customer)
  assert.equal(res.status, 201)
  return res.body.order.order_id
}

async function lastHistory(id) {
  const { rows } = await pool.query('SELECT status, remarks FROM order_status_history WHERE order_id = $1 ORDER BY history_id DESC LIMIT 1', [id])
  return rows[0]
}

async function latestMessage(userId, id) {
  const { rows } = await pool.query('SELECT message FROM notifications WHERE user_id = $1 AND order_id = $2 ORDER BY notification_id DESC LIMIT 1', [userId, id])
  return rows[0]?.message
}

async function riderState() {
  const dash = (await r('GET', '/dashboard')).body
  const details = (await r('GET', `/deliveries/${orderId}`)).body
  return { dash, details }
}

describe('rider undo', () => {
  test('the to-buy order is auto-assigned to the rider, who accepts it', async () => {
    assert.equal((await r('POST', '/shift/start')).status, 201)
    orderId = await place([{ item_id: 1, quantity: 1 }])
    await call('POST', `/staff/orders/${orderId}/advance`, null, operator) // confirmed → auto-assigned
    const pending = (await r('GET', '/deliveries')).body.pending
    assert.equal(pending.length, 1)
    assert.deepEqual((await r('POST', `/assignments/${pending[0].assignment.assignment_id}/accept`)).body, { ok: true })
  })

  test('nothing to undo before the rider moved it; the customer and other roles are refused', async () => {
    assert.equal((await riderUndo(orderId)).body.error, 'nothing_to_undo') // confirmed is the operator's step
    assert.equal((await call('POST', `/rider/deliveries/${orderId}/undo`, null, customer)).status, 403)
    assert.equal((await staffUndo(orderId)).body.error, 'nothing_to_undo') // confirmed can't be undone
  })

  test('picked up → back to confirmed, and picked up again', async () => {
    assert.equal((await advance(orderId)).body.order.order_status, 'picked_up')
    const res = await riderUndo(orderId)
    assert.equal(res.status, 200)
    assert.equal(res.body.order.order_status, 'confirmed')
    assert.deepEqual(await lastHistory(orderId), { status: 'confirmed', remarks: 'Undo: Picked Up' })
    const { rows } = await pool.query('SELECT delivery_status, picked_up_at FROM deliveries WHERE order_id = $1', [orderId])
    assert.deepEqual(rows[0], { delivery_status: 'assigned', picked_up_at: null })
    assert.equal((await advance(orderId)).body.order.order_status, 'picked_up')
  })

  test('on the way → back to picked up', async () => {
    assert.equal((await advance(orderId)).body.order.order_status, 'on_the_way')
    assert.equal((await riderUndo(orderId)).body.order.order_status, 'picked_up')
    assert.equal((await advance(orderId)).body.order.order_status, 'on_the_way')
  })

  test('delivered → back to on the way: COD unpaid, pay and per-delivery deduction removed, rider busy', async () => {
    assert.equal((await advance(orderId)).body.order.order_status, 'delivered')
    let { dash, details } = await riderState()
    assert.equal(details.earning.gas_allowance_amount, 50)
    assert.equal(dash.profile.availability_status, 'available')
    assert.deepEqual(dash.deductions.map((d) => d.name), ['Box rent', 'Rider savings', 'Operator fee'])

    const res = await riderUndo(orderId)
    assert.equal(res.body.order.order_status, 'on_the_way')
    ;({ dash, details } = await riderState())
    assert.equal(details.earning, null)
    assert.equal(details.assignment.ended_at, null)
    assert.equal(dash.profile.availability_status, 'busy')
    assert.equal(dash.deliveries.length, 0)
    assert.deepEqual(dash.deductions.map((d) => d.name), ['Box rent', 'Rider savings'])
    assert.equal((await customerOrder(orderId)).payment.payment_status, 'pending')
    assert.deepEqual(await lastHistory(orderId), { status: 'on_the_way', remarks: 'Undo: Delivered' })
    assert.match(await latestMessage(customerId, orderId), /on the way/)
  })
})

describe('customer: received or not', () => {
  test('only after delivered', async () => {
    assert.equal((await call('POST', `/orders/${orderId}/received`, null, customer)).body.error, 'not_delivered')
    assert.equal((await call('POST', `/orders/${orderId}/not-received`, null, customer)).body.error, 'not_delivered')
  })

  test('"not yet" tells the rider and staff; staff undo delivered and the rider is told', async () => {
    assert.equal((await advance(orderId)).body.order.order_status, 'delivered')
    assert.deepEqual((await call('POST', `/orders/${orderId}/not-received`, null, customer)).body, { ok: true })
    assert.match(await latestMessage(riderId, orderId), /NOT received/)
    const { rows: staffRows } = await pool.query("SELECT 1 FROM notifications WHERE order_id = $1 AND message LIKE '%NOT received%' AND user_id <> $2", [orderId, riderId])
    assert.ok(staffRows.length > 0)

    const res = await staffUndo(orderId)
    assert.equal(res.body.order.order_status, 'on_the_way')
    assert.match(await latestMessage(riderId, orderId), /staff undid "Delivered"/)
    assert.equal((await riderState()).details.assignment.ended_at, null)
  })

  test('"yes, I got it" saves received_at; after that nobody can undo delivered', async () => {
    assert.equal((await advance(orderId)).body.order.order_status, 'delivered')
    const res = await call('POST', `/orders/${orderId}/received`, null, customer)
    assert.equal(res.status, 200)
    assert.ok(res.body.order.received_at)
    assert.match(await latestMessage(riderId, orderId), /confirmed they received/)
    // Twice is harmless and keeps the first time
    assert.equal((await call('POST', `/orders/${orderId}/received`, null, customer)).body.order.received_at, res.body.order.received_at)

    assert.equal((await riderUndo(orderId)).body.error, 'already_received')
    assert.equal((await staffUndo(orderId)).body.error, 'already_received')
    assert.equal((await call('POST', `/orders/${orderId}/not-received`, null, customer)).body.error, 'already_received')
    // Same moment, written two ways ("…22:24+08:00" from the order details, "…14:24Z" from "yes, I got it"):
    // compare the times, not the text.
    const savedAt = (await customerOrder(orderId)).order.received_at
    assert.equal(new Date(savedAt).getTime(), new Date(res.body.order.received_at).getTime())
  })

  test("someone else's order answers 404", async () => {
    const other = await loginAs('customer@sonic.ph')
    assert.equal((await call('POST', `/orders/${orderId}/received`, null, other)).status, 404)
  })
})

describe('staff undo', () => {
  test('to pickup: preparing → confirmed, ready → preparing', async () => {
    const id = await place([{ item_id: 9, quantity: 1 }])
    await call('POST', `/staff/orders/${id}/advance`, null, operator) // confirmed
    await call('POST', `/staff/orders/${id}/stores/2/sent`, null, operator)
    assert.equal((await call('POST', `/staff/orders/${id}/advance`, null, operator)).body.order.order_status, 'preparing')
    assert.equal((await staffUndo(id)).body.order.order_status, 'confirmed')
    await call('POST', `/staff/orders/${id}/advance`, null, operator) // preparing
    assert.equal((await call('POST', `/staff/orders/${id}/advance`, null, operator)).body.order.order_status, 'ready_for_pickup')
    assert.equal((await staffUndo(id)).body.order.order_status, 'preparing')
    assert.deepEqual(await lastHistory(id), { status: 'preparing', remarks: 'Undo: Ready for Pickup' })
    // the rider can't undo a step that isn't theirs
    assert.equal((await riderUndo(id)).body.error, 'nothing_to_undo')
    assert.equal((await call('POST', `/staff/orders/${id}/undo`, null, customer)).status, 403)
  })

  test("a delivery in a closed shift can't be undone (it may already be settled)", async () => {
    const id = await place([{ item_id: 1, quantity: 1 }])
    await call('POST', `/staff/orders/${id}/advance`, null, operator) // auto-assigned to the rider
    const pending = (await r('GET', '/deliveries')).body.pending
    await r('POST', `/assignments/${pending[0].assignment.assignment_id}/accept`)
    for (const step of ['picked_up', 'on_the_way', 'delivered']) assert.equal((await advance(id)).body.order.order_status, step)
    assert.equal((await r('POST', '/shift/end')).status, 200)
    assert.equal((await staffUndo(id)).body.error, 'shift_closed')
    assert.equal((await riderUndo(id)).body.error, 'shift_closed')
  })

  test('rating the order counts as received', async () => {
    const { rows } = await pool.query("SELECT order_id FROM customer_orders WHERE customer_id = $1 AND order_status = 'delivered' AND received_at IS NULL", [customerId])
    const id = rows[0].order_id
    const rated = await call('POST', `/orders/${id}/reviews`, { restaurantRatings: [{ restaurant_id: 1, rating: 5 }] }, customer)
    assert.equal(rated.status, 201)
    assert.ok((await customerOrder(id)).order.received_at)
  })

  test('put the seeded riders back', async () => {
    await pool.query("UPDATE rider_profiles SET availability_status = 'available' WHERE user_id = ANY($1)", [parkedRiders])
  })
})
