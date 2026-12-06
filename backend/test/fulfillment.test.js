// "To buy" and "to pickup" stores: snapshot at checkout, auto-assign of to-buy orders, send to store by Messenger.
// Needs a seeded database: npm run db:reset, then npm test.
// Demo stores: 1 Kusina ni Aling Rosa (to buy), 2 Golden Roast Express (to pickup), 3 Sipocot Pearl (to buy).
//
// The tests in this file run in order and build on each other, like one afternoon of dispatch:
// fresh riders A–E start shifts at different times, so who gets each order is predictable. The seeded riders
// who are available are set offline while this file runs (and put back at the end), so they don't take orders.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

const TO_BUY = [{ item_id: 1, quantity: 2 }] // Kusina ni Aling Rosa (to buy)
const TO_PICKUP = [{ item_id: 9, quantity: 1 }] // Golden Roast Express (to pickup)
const MIXED = [{ item_id: 1, quantity: 1 }, { item_id: 9, quantity: 1 }]

let operator
let customer
let customerId
let addressId
let parkedRiders = [] // seeded riders set offline for this file
const riders = {} // A..E → { id, token, name }
const orders = {} // name → order row

setup(async () => {
  operator = await loginAs('operator@sonic.ph')
  const stamp = Date.now()
  const reg = await call('POST', '/auth/register', {
    full_name: 'Fulfillment Tester', email: `fulfil${stamp}@test.ph`, contact_number: '09171239999', password: 'password123',
  })
  customer = reg.body.token
  customerId = reg.body.user.user_id
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', barangay_id: 3, street_address: 'Purok 7 Secret St.', landmark: 'Blue gate' }, customer)).body.address_id

  const { rows } = await pool.query("UPDATE rider_profiles SET availability_status = 'offline' WHERE availability_status = 'available' RETURNING user_id")
  parkedRiders = rows.map((r) => r.user_id)
})

const staff = (method, path, body) => call(method, `/staff${path}`, body, operator)
const staffOrder = async (id) => (await staff('GET', `/orders/${id}`)).body
const advance = (id) => staff('POST', `/orders/${id}/advance`)
const asRider = (letter, method, path, body) => call(method, `/rider${path}`, body, riders[letter].token)

async function newRider(letter) {
  const email = `fr${letter.toLowerCase()}${Date.now()}@test.ph`
  const name = `Rider ${letter} Fulfil`
  const created = await staff('POST', '/users/riders', { full_name: name, email, contact_number: '09181235555', password: 'temp12345', vehicle_type: 'Motorcycle' })
  const token = (await call('POST', '/auth/login', { email, password: 'temp12345' })).body.token
  riders[letter] = { id: created.body.user.user_id, token, name }
  return riders[letter]
}

async function startShift(letter) {
  if (!riders[letter]) await newRider(letter)
  assert.equal((await asRider(letter, 'POST', '/shift/start')).status, 201)
}

async function place(name, lines, orderNotes = null) {
  const res = await call('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines, order_notes: orderNotes }, customer)
  assert.equal(res.status, 201)
  orders[name] = res.body.order
  return res.body.order
}

// The rider who currently holds the order (pending or accepted), or null.
async function currentRider(orderId) {
  return (await staffOrder(orderId)).currentAssignment?.rider_id ?? null
}

async function pendingAssignment(letter, orderId) {
  const { body } = await asRider(letter, 'GET', '/deliveries')
  return body.pending.find((e) => e.order.order_id === orderId)?.assignment
}

async function respond(letter, orderId, answer) {
  const assignment = await pendingAssignment(letter, orderId)
  assert.ok(assignment, `rider ${letter} has no pending dispatch for order ${orderId}`)
  assert.deepEqual((await asRider(letter, 'POST', `/assignments/${assignment.assignment_id}/${answer}`)).body, { ok: true })
}

describe('to buy and to pickup', () => {
  test('checkout copies each store type; changing the store later does not change the order', async () => {
    const order = await place('mixedEarly', MIXED)
    const details = (await call('GET', `/orders/${order.order_id}`, null, customer)).body
    assert.equal(details.order.fulfillment_type, 'to_pickup') // one to-pickup store → the whole order is to pickup
    assert.deepEqual(details.stores.map((s) => [s.restaurant_id, s.fulfillment_type, s.sent_to_store_at]), [[1, 'to_buy', null], [2, 'to_pickup', null]])
    assert.equal(details.stores[0].messenger_link, undefined) // customers don't get the Messenger link

    // Golden Roast becomes "to buy" …
    const list = (await staff('GET', '/restaurants')).body
    const golden = list.find((r) => r.restaurant_id === 2)
    const form = {
      name: golden.name, description: golden.description, address: golden.address, contact_number: golden.contact_number,
      cuisine_ids: golden.cuisine_ids, hours: golden.hours.map(({ day_of_week, open_time, close_time }) => ({ day_of_week, open_time, close_time })),
    }
    assert.equal((await staff('PUT', '/restaurants/2', { ...form, fulfillment_type: 'teleport' })).body.error, 'invalid')
    assert.equal((await staff('PUT', '/restaurants/2', { ...form, messenger_link: 'http://m.me/x' })).body.error, 'invalid')
    const saved = await staff('PUT', '/restaurants/2', { ...form, fulfillment_type: 'to_buy', messenger_link: 'https://m.me/golden.test' })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.restaurant.fulfillment_type, 'to_buy')
    assert.equal(saved.body.restaurant.messenger_link, 'https://m.me/golden.test')
    const { rows: audits } = await pool.query(
      "SELECT old_value, new_value FROM audit_logs WHERE action = 'update_restaurant' AND target_id = 2 ORDER BY audit_id DESC LIMIT 1",
    )
    assert.equal(audits[0].old_value.fulfillment_type, 'to_pickup')
    assert.equal(audits[0].new_value.fulfillment_type, 'to_buy')
    assert.equal(audits[0].new_value.messenger_link, 'https://m.me/golden.test')

    // … the old order keeps its copy, a new order gets the new type
    assert.equal((await call('GET', `/orders/${order.order_id}`, null, customer)).body.order.fulfillment_type, 'to_pickup')
    const later = await place('goldenWhileToBuy', TO_PICKUP)
    assert.equal((await call('GET', `/orders/${later.order_id}`, null, customer)).body.order.fulfillment_type, 'to_buy')

    // Put Golden Roast back (and check the public catalog hides the link)
    await staff('PUT', '/restaurants/2', { ...form, fulfillment_type: 'to_pickup', messenger_link: golden.messenger_link })
    const publicStore = (await call('GET', '/restaurants/2')).body
    assert.equal(publicStore.fulfillment_type, 'to_pickup')
    assert.equal('messenger_link' in publicStore, false)
  })

  test('confirming a to-buy order auto-assigns a free rider, who is notified; the rider buys it and picks it up', async () => {
    await startShift('A')
    const order = await place('o1', TO_BUY)
    assert.equal((await advance(order.order_id)).body.order.order_status, 'confirmed')

    const details = await staffOrder(order.order_id)
    assert.equal(details.order.fulfillment_type, 'to_buy')
    assert.equal(details.order.waiting_for_rider, false)
    assert.equal(details.currentAssignment.rider_id, riders.A.id)
    assert.equal(details.currentAssignment.response_status, 'pending')
    assert.equal(details.currentAssignment.assigned_by, 3) // the operator who confirmed
    assert.equal(details.order.order_status, 'confirmed') // auto-assign doesn't change the status
    assert.equal(details.history.at(-1).remarks, `Rider auto-assigned: ${riders.A.name}`)
    assert.equal(details.history.at(-1).changed_by_name, 'System')

    const { rows } = await pool.query("SELECT type, message FROM notifications WHERE user_id = $1 AND order_id = $2", [riders.A.id, order.order_id])
    assert.deepEqual(rows, [{
      type: 'rider_assignment',
      message: `New delivery to buy: ${order.order_number} from Kusina ni Aling Rosa to Impig. Please accept or reject it.`,
    }])

    // Staff can't move a to-buy order on: preparing belongs to the rider, who buys the food
    const refused = await advance(order.order_id)
    assert.equal(refused.status, 409)
    assert.equal(refused.body.error, 'not_allowed')

    // Rider A: confirmed → picked_up ("Bought and picked up") → on_the_way → delivered
    await respond('A', order.order_id, 'accept')
    const steps = []
    for (let i = 0; i < 3; i++) steps.push((await asRider('A', 'POST', `/deliveries/${order.order_id}/advance`)).body.order.order_status)
    assert.deepEqual(steps, ['picked_up', 'on_the_way', 'delivered'])
  })

  test('the rider with the fewest deliveries this shift wins, even if another rider is free longer', async () => {
    await startShift('B') // A has 1 delivery and has been free since before B started
    const order = await place('o2', TO_BUY)
    await advance(order.order_id)
    assert.equal(await currentRider(order.order_id), riders.B.id)
  })

  test('a rider with an unanswered dispatch is not picked; on a tie the rider free the longest wins', async () => {
    await startShift('C')
    await startShift('D') // C and D: 0 deliveries, C started first. B (0, earlier) still has order o2 unanswered.
    const order = await place('o3', TO_BUY)
    await advance(order.order_id)
    assert.equal(await currentRider(order.order_id), riders.C.id)
  })

  test('a rider rejects: the order goes to the next free rider, never back; nobody left → it waits', async () => {
    const id = orders.o2.order_id
    await respond('B', id, 'reject') // free: A (1 delivery), D (0) → D
    assert.equal(await currentRider(id), riders.D.id)
    await respond('D', id, 'reject') // free: A, B (rejected), D (rejected) → A
    assert.equal(await currentRider(id), riders.A.id)
    await respond('A', id, 'reject') // free: A, B, D all rejected it; C still has o3 unanswered → nobody

    const details = await staffOrder(id)
    assert.equal(details.currentAssignment, null)
    assert.equal(details.order.waiting_for_rider, true)
    assert.deepEqual(details.assignments.map((a) => [a.rider_id, a.end_reason]), [
      [riders.B.id, 'rejected'], [riders.D.id, 'rejected'], [riders.A.id, 'rejected'],
    ])
  })

  test('no free rider: the order waits; a rider who starts a shift or becomes available gets the oldest waiting order', async () => {
    for (const letter of ['A', 'B', 'D']) await asRider(letter, 'PUT', '/availability', { availability_status: 'offline' })
    const order = await place('o4', TO_BUY)
    await advance(order.order_id)
    assert.equal(await currentRider(order.order_id), null)
    assert.equal((await staffOrder(order.order_id)).order.waiting_for_rider, true)

    await startShift('E') // waiting: o2 (older) and o4 → E gets o2
    assert.equal(await currentRider(orders.o2.order_id), riders.E.id)
    assert.equal(await currentRider(order.order_id), null) // one order per rider

    await asRider('A', 'PUT', '/availability', { availability_status: 'available' }) // A rejected o2, not o4
    assert.equal(await currentRider(order.order_id), riders.A.id)
  })

  test('confirming a to-pickup or a mixed order does not auto-assign', async () => {
    await asRider('D', 'PUT', '/availability', { availability_status: 'available' }) // D is free
    const pickup = await place('o5', TO_PICKUP, 'Extra gravy please')
    const mixed = await place('o6', MIXED)
    for (const order of [pickup, mixed]) {
      await advance(order.order_id)
      const details = await staffOrder(order.order_id)
      assert.equal(details.order.fulfillment_type, 'to_pickup')
      assert.equal(details.currentAssignment, null)
      assert.equal(details.order.waiting_for_rider, false) // waiting for the operator, not for a free rider
    }
  })

  test('to pickup: preparing only after every to-pickup store is sent; the message; sending twice keeps the first time', async () => {
    const id = orders.o5.order_id
    const { rows: [goldenItem] } = await pool.query('SELECT name FROM menu_items WHERE item_id = 9')

    const blocked = await advance(id)
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.error, 'not_sent_to_store')
    assert.equal(blocked.body.message, 'Send the order to Golden Roast Express first')

    const messages = (await staff('GET', `/orders/${id}/store-messages`)).body
    assert.equal(messages.length, 1)
    assert.deepEqual(
      { ...messages[0], message: undefined },
      { restaurant_id: 2, name: 'Golden Roast Express', messenger_link: 'https://m.me/sonic.demo.store', message: undefined, sent_to_store_at: null, sent_by_name: null },
    )
    assert.equal(messages[0].message, [
      'Hi Golden Roast Express! New order from Super Sonic Delivery',
      `Order: ${orders.o5.order_number}`,
      `- 1 x ${goldenItem.name}`,
      'Notes: Extra gravy please',
      'Rider: to follow',
      "Please reply when it's ready for pickup. Thank you!",
    ].join('\n'))
    for (const secret of ['09171239999', 'Purok 7', 'Secret St.', 'Blue gate', 'Fulfillment Tester']) {
      assert.equal(messages[0].message.includes(secret), false, `message must not contain ${secret}`)
    }

    assert.deepEqual((await staff('POST', `/orders/${id}/stores/2/sent`)).body, { ok: true })
    const first = (await staff('GET', `/orders/${id}/store-messages`)).body[0]
    assert.equal(first.sent_by_name, 'Ana Villanueva')
    assert.ok(first.sent_to_store_at)
    assert.deepEqual((await staff('POST', `/orders/${id}/stores/2/sent`)).body, { ok: true }) // again: no error
    assert.equal((await staff('GET', `/orders/${id}/store-messages`)).body[0].sent_to_store_at, first.sent_to_store_at)

    const details = await staffOrder(id)
    assert.equal(details.history.filter((h) => h.remarks === 'Sent to Golden Roast Express via Messenger').length, 1)
    assert.equal(details.stores[0].sent_by_name, 'Ana Villanueva')
    const { rows: audits } = await pool.query("SELECT new_value FROM audit_logs WHERE action = 'send_to_store' AND target_id = $1", [id])
    assert.equal(audits.length, 1)
    assert.equal(audits[0].new_value.restaurant_id, 2)

    assert.equal((await advance(id)).body.order.order_status, 'preparing')
  })

  test('mixed order: only the to-pickup store gets a message, with only its own items; send-to-store rules', async () => {
    const id = orders.o6.order_id
    const messages = (await staff('GET', `/orders/${id}/store-messages`)).body
    assert.deepEqual(messages.map((m) => m.restaurant_id), [2])
    assert.equal(messages[0].message.includes('Tapsilog'), false) // Kusina's item is bought by the rider

    assert.equal((await staff('POST', `/orders/${id}/stores/1/sent`)).body.error, 'not_allowed') // a to-buy store
    assert.equal((await staff('POST', `/orders/${id}/stores/99/sent`)).status, 404)
    assert.equal((await staff('POST', `/orders/${orders.mixedEarly.order_id}/stores/2/sent`)).body.error, 'not_allowed') // still pending
    assert.equal((await staff('GET', '/orders/999999/store-messages')).status, 404)
    assert.equal((await advance(id)).body.error, 'not_sent_to_store')
  })

  test('to pickup: the rider needs ready_for_pickup; the operator still assigns by hand', async () => {
    const id = orders.o5.order_id // preparing, sent to the store
    assert.deepEqual((await staff('POST', `/orders/${id}/assign`, { rider_id: riders.D.id })).body, { ok: true })
    await respond('D', id, 'accept')
    const early = await asRider('D', 'POST', `/deliveries/${id}/advance`)
    assert.equal(early.status, 409)
    assert.equal(early.body.error, 'not_ready')
    assert.equal((await advance(id)).body.order.order_status, 'ready_for_pickup')
    assert.equal((await asRider('D', 'POST', `/deliveries/${id}/advance`)).body.order.order_status, 'picked_up')

    // The rider's view shows the store's Messenger link and type
    const view = (await asRider('D', 'GET', `/deliveries/${id}`)).body
    assert.equal(view.order.fulfillment_type, 'to_pickup')
    assert.equal(view.stores[0].messenger_link, 'https://m.me/sonic.demo.store')
  })

  test('customers and riders get 403 on the new staff endpoints', async () => {
    const id = orders.o5.order_id
    for (const token of [customer, riders.A.token]) {
      assert.equal((await call('GET', `/staff/orders/${id}/store-messages`, null, token)).status, 403)
      assert.equal((await call('POST', `/staff/orders/${id}/stores/2/sent`, null, token)).status, 403)
    }
    assert.equal((await call('GET', `/staff/orders/${id}/store-messages`)).status, 401)
  })

  // Not a check: puts the demo data back so the next test files start from the seeded state.
  test('clean up', async () => {
    if (riders.D) for (let i = 0; i < 2; i++) await asRider('D', 'POST', `/deliveries/${orders.o5.order_id}/advance`)
    const { rows: open } = await pool.query(
      "SELECT order_id FROM customer_orders WHERE customer_id = $1 AND order_status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup')",
      [customerId],
    )
    for (const { order_id } of open) await staff('POST', `/orders/${order_id}/reject`, { reason: 'Test order' })
    const ids = Object.values(riders).map((r) => r.id)
    await pool.query(
      "UPDATE delivery_assignments SET ended_at = now(), end_reason = 'cancelled' WHERE rider_id = ANY($1::int[]) AND ended_at IS NULL",
      [ids],
    )
    await pool.query("UPDATE rider_shifts SET status = 'closed', ended_at = now() WHERE rider_id = ANY($1::int[]) AND status = 'open'", [ids])
    await pool.query("UPDATE rider_profiles SET availability_status = 'offline' WHERE user_id = ANY($1::int[])", [ids])
    await pool.query("UPDATE rider_profiles SET availability_status = 'available' WHERE user_id = ANY($1::int[])", [parkedRiders])
  })
})
