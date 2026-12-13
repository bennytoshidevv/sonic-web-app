// "Item not available" (items.service.js): staff or the order's rider report that the store doesn't have an item, the
// customer chooses (continue without it, another item of the same store, or cancel the order), or staff choose for them.
// Demo stores: 1 Kusina ni Aling Rosa (to buy: 1 Tapsilog ₱95, 2 Longsilog ₱85, 3 Bangsilog sold out, 4 Tocilog ₱85,
// 6 Bicol Express ₱105), 3 Sipocot Pearl (to buy: 13 Brown Sugar Milk Tea ₱79). Barangay 5 = ₱250 fee, extra store ₱10.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let customer
let addressId
let operator
let other // another customer
let rider
let riderId

setup(async () => {
  const stamp = Date.now()
  const reg = await call('POST', '/auth/register', {
    full_name: 'Items Tester', email: `items${stamp}@test.ph`, contact_number: '09171234010', password: 'password123',
  })
  customer = reg.body.token
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Home', barangay_id: 5 }, customer)).body.address_id
  operator = await loginAs('operator@sonic.ph')
  other = await loginAs('customer@sonic.ph')

  const email = `itemsrider${stamp}@test.ph`
  await call('POST', '/auth/apply', {
    role: 'rider', full_name: 'Items Rider', email, contact_number: '09181234010', password: 'password123', vehicle_type: 'Motorcycle', plate_number: 'ITM 123',
  })
  const { rows } = await pool.query("UPDATE users SET account_status = 'active' WHERE email = $1 RETURNING user_id", [email])
  riderId = rows[0].user_id
  rider = (await call('POST', '/auth/login', { email, password: 'password123' })).body.token
})

const place = async (lines, payment_method = 'cod') =>
  (await call('POST', '/orders', { address_id: addressId, payment_method, lines }, customer)).body.order.order_id
const mine = async (orderId) => (await call('GET', `/orders/${orderId}`, null, customer)).body
const itemsOf = (details) => details.stores.flatMap((s) => s.items)
const itemId = async (orderId, menuItemId) => itemsOf(await mine(orderId)).find((i) => i.item_id === menuItemId).order_item_id
const staffPost = (path, body) => call('POST', `/staff/orders${path}`, body, operator)
const resolve = (orderId, orderItemId, body, token = customer) => call('POST', `/orders/${orderId}/items/${orderItemId}/resolve`, body, token)
const total = (d) =>
  itemsOf(d).reduce((sum, i) => sum + i.unit_price * i.quantity, 0) + d.order.base_delivery_fee + d.stores.reduce((sum, s) => sum + s.extra_store_fee, 0)
async function lastNotification(token) {
  const { body } = await call('GET', '/notifications', null, token)
  return (body.notifications ?? body)[0].message
}

describe('a COD order: report, replace, continue without, last item', () => {
  let orderId

  test('report: the customer is told, the item is flagged, the order waits', async () => {
    orderId = await place([{ item_id: 1, quantity: 2 }, { item_id: 2, quantity: 1 }, { item_id: 13, quantity: 1 }])
    const tapsilog = await itemId(orderId, 1)
    assert.deepEqual((await staffPost(`/${orderId}/items/${tapsilog}/unavailable`)).body, { ok: true })

    const d = await mine(orderId)
    assert.equal(d.order.waiting_for_customer, true)
    assert.ok(itemsOf(d).find((i) => i.item_id === 1).unavailable_at)
    assert.deepEqual(d.item_changes.map((c) => [c.action, c.item_name, c.quantity, c.changed_by_role]), [['unavailable', 'Tapsilog', 2, 'operator']])
    assert.match(await lastNotification(customer), /Kusina ni Aling Rosa doesn't have Tapsilog ×2 right now\. Open your order to choose/)

    // Staff can't move it on until the customer chose; reporting twice is refused
    assert.equal((await staffPost(`/${orderId}/advance`)).body.error, 'waiting_for_customer')
    assert.equal((await staffPost(`/${orderId}/items/${tapsilog}/unavailable`)).body.error, 'already_reported')
    assert.equal((await staffPost(`/${orderId}/items/99999/unavailable`)).status, 404)
  })

  test('replace: only another available item of the same store; the COD amount follows the new total', async () => {
    const tapsilog = await itemId(orderId, 1)
    for (const [replacement, error] of [
      [{ item_id: 13, quantity: 1 }, 'invalid_item'], // another store
      [{ item_id: 3, quantity: 1 }, 'invalid_item'], // sold out
      [{ item_id: 1, quantity: 1 }, 'invalid_item'], // the same item
      [{ item_id: 4, quantity: 0 }, 'invalid_quantity'],
      [undefined, 'invalid_item'],
    ]) {
      const res = await resolve(orderId, tapsilog, { action: 'replace', replacement })
      assert.equal(res.status, 400, JSON.stringify(replacement))
      assert.equal(res.body.error, error)
    }
    assert.equal((await resolve(orderId, tapsilog, { action: 'available' })).body.error, 'invalid_action') // staff / rider only

    const res = await resolve(orderId, tapsilog, { action: 'replace', replacement: { item_id: 4, quantity: 1 } })
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { ok: true, total: 85 + 85 + 79 + 250 + 10, refund: 0 })
    const d = await mine(orderId)
    assert.equal(d.order.waiting_for_customer, false)
    assert.deepEqual(itemsOf(d).map((i) => [i.item_name, i.quantity, i.unit_price]), [['Tocilog', 1, 85], ['Longsilog', 1, 85], ['Brown Sugar Milk Tea', 1, 79]])
    assert.equal(d.payment.amount, total(d))
    assert.deepEqual(d.item_changes.at(-1), { ...d.item_changes.at(-1), action: 'replaced', item_name: 'Tapsilog', new_item_name: 'Tocilog', new_quantity: 1, changed_by_role: 'customer' })
    assert.match(await lastNotification(operator), /the customer chose to replace Tapsilog ×2 with Tocilog ×1\. New total ₱509\.00\./)
    assert.equal((await resolve(orderId, tapsilog, { action: 'remove' })).body.error, 'not_unavailable') // already decided
  })

  test('continue without it: a store with no items left leaves the order (and its extra-store fee)', async () => {
    const milkTea = await itemId(orderId, 13)
    await staffPost(`/${orderId}/items/${milkTea}/unavailable`)
    assert.deepEqual((await resolve(orderId, milkTea, { action: 'remove' })).body, { ok: true, total: 85 + 85 + 250, refund: 0 })
    const d = await mine(orderId)
    assert.deepEqual(d.stores.map((s) => [s.name, s.is_primary, s.extra_store_fee]), [['Kusina ni Aling Rosa', true, 0]])
    assert.equal(d.payment.amount, 420)
  })

  test('replacing with an item already in the order adds to it', async () => {
    const longsilog = await itemId(orderId, 2)
    await staffPost(`/${orderId}/items/${longsilog}/unavailable`)
    await resolve(orderId, longsilog, { action: 'replace', replacement: { item_id: 4, quantity: 1 } })
    assert.deepEqual(itemsOf(await mine(orderId)).map((i) => [i.item_name, i.quantity]), [['Tocilog', 2]])
  })

  test('the last item can only be cancelled; someone else gets 404, customers can not use staff routes', async () => {
    const tocilog = await itemId(orderId, 4)
    await staffPost(`/${orderId}/items/${tocilog}/unavailable`)
    assert.equal((await resolve(orderId, tocilog, { action: 'remove' })).body.error, 'last_item')
    assert.equal((await resolve(orderId, tocilog, { action: 'remove' }, other)).status, 404)
    assert.equal((await call('POST', `/staff/orders/${orderId}/items/${tocilog}/unavailable`, null, customer)).status, 403)

    const cancelled = await call('POST', `/orders/${orderId}/cancel`, { reason: 'They did not have it' }, customer)
    assert.equal(cancelled.body.order.order_status, 'cancelled')
    assert.equal((await mine(orderId)).order.waiting_for_customer, false)
  })
})

describe('a paid online order', () => {
  let orderId
  let paid

  test('a confirmed paid order: a too expensive replacement is refused, a cheaper one refunds the difference', async () => {
    orderId = await place([{ item_id: 1, quantity: 1 }, { item_id: 2, quantity: 1 }], 'gcash')
    await pool.query("UPDATE payments SET payment_status = 'paid', paid_at = now() WHERE order_id = $1", [orderId])
    assert.equal((await staffPost(`/${orderId}/advance`)).body.order.order_status, 'confirmed')
    paid = (await mine(orderId)).payment.amount // 95 + 85 + 250 = 430

    const tapsilog = await itemId(orderId, 1)
    await staffPost(`/${orderId}/items/${tapsilog}/unavailable`)
    const tooMuch = await resolve(orderId, tapsilog, { action: 'replace', replacement: { item_id: 6, quantity: 1 } }) // ₱105 > ₱95
    assert.equal(tooMuch.status, 409)
    assert.equal(tooMuch.body.error, 'over_paid_amount')
    assert.equal((await mine(orderId)).order.waiting_for_customer, true) // nothing changed

    const res = await resolve(orderId, tapsilog, { action: 'replace', replacement: { item_id: 4, quantity: 1 } }) // ₱85
    assert.deepEqual(res.body, { ok: true, total: paid - 10, refund: 10 })
    const { rows } = await pool.query('SELECT r.amount, r.refund_status FROM refunds r JOIN payments p USING (payment_id) WHERE p.order_id = $1', [orderId])
    assert.deepEqual(rows.map((r) => [Number(r.amount), r.refund_status]), [[10, 'pending']])
  })

  test('cancelling while waiting (after confirm) refunds only what is left', async () => {
    const longsilog = await itemId(orderId, 2)
    await staffPost(`/${orderId}/items/${longsilog}/unavailable`)
    const res = await call('POST', `/orders/${orderId}/cancel`, { reason: 'Not what I wanted' }, customer)
    assert.equal(res.body.order.order_status, 'cancelled')
    const { rows } = await pool.query('SELECT sum(r.amount)::numeric AS refunded FROM refunds r JOIN payments p USING (payment_id) WHERE p.order_id = $1', [orderId])
    assert.equal(Number(rows[0].refunded), paid) // 10 + the rest
  })

  test('without a missing item, a confirmed order still can not be cancelled by the customer', async () => {
    const id = await place([{ item_id: 1, quantity: 1 }])
    await staffPost(`/${id}/advance`)
    assert.equal((await call('POST', `/orders/${id}/cancel`, { reason: 'Changed my mind' }, customer)).body.error, 'not_cancellable')
    await staffPost(`/${id}/reject`, { reason: 'Test cleanup' })
  })
})

describe('the rider at the store', () => {
  let orderId
  const r = (method, path, body) => call(method, `/rider${path}`, body, rider)

  test('the accepted rider reports; pickup waits; "available after all" lets it go on', async () => {
    assert.equal((await r('POST', '/shift/start')).status, 201)
    orderId = await place([{ item_id: 1, quantity: 1 }, { item_id: 13, quantity: 1 }])
    await staffPost(`/${orderId}/advance`) // confirmed (may auto-assign someone)
    await staffPost(`/${orderId}/assign`, { rider_id: riderId })
    const assignment = (await r('GET', '/deliveries')).body.pending.find((e) => e.order.order_id === orderId).assignment
    await r('POST', `/assignments/${assignment.assignment_id}/accept`)

    const milkTea = await itemId(orderId, 13)
    const marcelo = await loginAs('rider@sonic.ph')
    assert.equal((await call('POST', `/rider/deliveries/${orderId}/items/${milkTea}/unavailable`, null, marcelo)).body.error, 'not_assigned')
    assert.deepEqual((await r('POST', `/deliveries/${orderId}/items/${milkTea}/unavailable`)).body, { ok: true })
    assert.equal((await mine(orderId)).item_changes[0].changed_by_role, 'rider')
    assert.match(await lastNotification(operator), /Brown Sugar Milk Tea ×1 isn't available at Sipocot Pearl Milk Tea & Snacks\. Waiting for the customer/)
    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).body.error, 'waiting_for_customer')

    assert.deepEqual((await r('POST', `/deliveries/${orderId}/items/${milkTea}/available`)).body, { ok: true })
    assert.match(await lastNotification(customer), /has Brown Sugar Milk Tea ×1 after all/)
    assert.equal((await mine(orderId)).order.waiting_for_customer, false)
  })

  test('staff choose for the customer after calling; then the rider can pick it up, and items are locked', async () => {
    const milkTea = await itemId(orderId, 13)
    await r('POST', `/deliveries/${orderId}/items/${milkTea}/unavailable`)
    const res = await staffPost(`/${orderId}/items/${milkTea}/resolve`, { action: 'remove' })
    assert.deepEqual(res.body, { ok: true, total: 95 + 250, refund: 0 })
    assert.match(await lastNotification(customer), /Sonic updated your order: continue without Brown Sugar Milk Tea ×1\. New total ₱345\.00\./)
    assert.match(await lastNotification(rider), /continue without Brown Sugar Milk Tea ×1 \(for the customer\)/)

    assert.equal((await r('POST', `/deliveries/${orderId}/advance`)).body.order.order_status, 'picked_up')
    const tapsilog = await itemId(orderId, 1)
    assert.equal((await r('POST', `/deliveries/${orderId}/items/${tapsilog}/unavailable`)).body.error, 'not_allowed')
    // Finish the delivery and the shift so later test files find this rider off duty
    await r('POST', `/deliveries/${orderId}/advance`)
    await r('POST', `/deliveries/${orderId}/advance`)
    assert.equal((await r('POST', '/shift/end')).status, 200)
  })
})

test('staff are reminded to call when the customer has not answered for 5 minutes', async () => {
  const orderId = await place([{ item_id: 1, quantity: 1 }, { item_id: 2, quantity: 1 }])
  const tapsilog = await itemId(orderId, 1)
  await staffPost(`/${orderId}/items/${tapsilog}/unavailable`)
  const reminder = async () => (await call('GET', '/notifications/summary', null, operator)).body.reminders.find((x) => x.key === 'item_unavailable')
  assert.equal(await reminder(), undefined) // just reported
  await pool.query("UPDATE order_items SET unavailable_at = now() - interval '6 minutes' WHERE order_item_id = $1", [tapsilog])
  const r = await reminder()
  assert.equal(r.level, 'urgent')
  assert.match(r.message, /answered about an item the store didn't have for more than 5 minutes: call and choose for them/)
  assert.equal(r.link, `/operator/orders/${orderId}`)
  await staffPost(`/${orderId}/reject`, { reason: 'Test cleanup' })
  assert.equal(await reminder(), undefined)
})
