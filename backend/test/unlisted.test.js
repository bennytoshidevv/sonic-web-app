// A barangay that is not on the list: the customer types it and can't order to it until staff set its fee
// (/api/staff/fee-requests), which adds the place to the list; the customer sees the fee and decides whether to order.
// Older orders to an unlisted place: staff set the fee while pending, and confirming adds the place to the list.
// Needs a seeded database (npm test rebuilds it). The tests in this file run in order and build on each other.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let operator
let customer
let customerId
let addressId // the typed (unlisted) address
let orderId

setup(async () => {
  operator = await loginAs('operator@sonic.ph')
  const reg = await call('POST', '/auth/register', {
    full_name: 'Unlisted Customer', email: `unlisted${Date.now()}@test.ph`, contact_number: '09171230003', password: 'password123',
  })
  customer = reg.body.token
  customerId = reg.body.user.user_id
})

const asCustomer = (method, path, body) => call(method, path, body, customer)
const staff = (path, body) => call('POST', `/staff/orders/${orderId}${path}`, body, operator)
const LINES = [{ item_id: 1, quantity: 2 }] // Kusina ni Aling Rosa (to buy)

describe('typed address', () => {
  test('needs the barangay and the town when no barangay is chosen from the list', async () => {
    const missing = await asCustomer('POST', '/addresses', { zone: 'Zone 1', barangay_id: null, other_barangay: '', other_city: 'Sipocot', street_address: 'Purok 1' })
    assert.equal(missing.status, 400)
    const noTown = await asCustomer('POST', '/addresses', { zone: 'Zone 1', barangay_id: null, other_barangay: 'Tara', other_city: ' ', street_address: 'Purok 1' })
    assert.equal(noTown.status, 400)
  })

  test('saved with unlisted = true and no fee', async () => {
    const res = await asCustomer('POST', '/addresses', {
      barangay_id: null, other_barangay: 'Bulan', other_city: 'Sipocot', zone: 'Purok 1', landmark: 'Across the chapel',
    })
    assert.equal(res.status, 201)
    addressId = res.body.address_id
    assert.equal(res.body.barangay_name, 'Bulan')
    assert.equal(res.body.city_municipality, 'Sipocot')
    assert.equal(res.body.delivery_fee, null)
    assert.equal(res.body.unlisted, true)
    assert.equal(res.body.barangay_id, null)
  })

  test('can be changed to a listed barangay and back', async () => {
    assert.deepEqual((await asCustomer('PUT', `/addresses/${addressId}`, { zone: 'Zone 1', barangay_id: 5, street_address: 'Purok 1' })).body, { ok: true })
    let list = (await asCustomer('GET', '/addresses')).body
    assert.equal(list[0].unlisted, false)
    assert.equal(list[0].other_barangay, null)
    assert.equal(list[0].delivery_fee, 250)
    await asCustomer('PUT', `/addresses/${addressId}`, { zone: 'Zone 1', barangay_id: null, other_barangay: 'Bulan', other_city: 'Sipocot', street_address: 'Purok 1' })
    list = (await asCustomer('GET', '/addresses')).body
    assert.equal(list[0].unlisted, true)
  })

  test('typed names of a listed place are saved as that place, with its fee', async () => {
    const res = await asCustomer('POST', '/addresses', { barangay_id: null, other_barangay: ' tara ', other_city: 'SIPOCOT', zone: 'Zone 4' })
    assert.equal(res.body.unlisted, false)
    assert.equal(res.body.barangay_id, 4)
    assert.equal(res.body.delivery_fee, 150)
  })
})

describe('a place waiting for its delivery fee', () => {
  test('staff were told when the address was saved', async () => {
    const { rows } = await pool.query("SELECT 1 FROM notifications WHERE message LIKE '%Bulan, Sipocot, which is not on the list%'")
    assert.ok(rows.length > 0)
  })

  test("can't be ordered to yet: the customer must see the fee first", async () => {
    const res = await asCustomer('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines: LINES })
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'fee_not_set')
  })

  test('"Tell Sonic I am ready to order" tells the staff, at most once every 5 minutes', async () => {
    const ready = (id, body = { item_count: 3, total: 385 }) => asCustomer('POST', `/addresses/${id}/ready-to-order`, body)
    assert.equal((await ready(addressId, { item_count: 0, total: 385 })).status, 400)
    assert.deepEqual((await ready(addressId)).body, { ok: true })
    const { rows } = await pool.query("SELECT 1 FROM notifications WHERE message LIKE '%is waiting to order (3 items, ₱385.00) to Bulan, Sipocot%'")
    assert.ok(rows.length > 0)
    const again = await ready(addressId)
    assert.equal(again.status, 429)
    assert.equal(again.body.error, 'too_soon')
    // an address with a fee is not waiting; someone else's address is not found
    const listed = await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Zone 1' })
    assert.equal((await ready(listed.body.address_id)).body.error, 'not_waiting')
    const other = await call('POST', `/addresses/${addressId}/ready-to-order`, { item_count: 1, total: 100 }, await loginAs('customer@sonic.ph'))
    assert.equal(other.status, 404)
  })

  test('staff see it in the list of places waiting for a fee, waiting customers first (customers may not)', async () => {
    const list = (await call('GET', '/staff/fee-requests', null, operator)).body
    assert.equal(list[0].other_barangay, 'Bulan')
    assert.equal(list[0].other_city, 'Sipocot')
    assert.equal(list[0].address_count, 1)
    assert.deepEqual(list[0].customers, ['Unlisted'])
    assert.ok(list[0].waiting_since)
    assert.equal((await call('GET', '/staff/fee-requests', null, customer)).status, 403)
  })

  test('staff set the fee: the place is added to the list, the customer sees the fee and may order', async () => {
    const body = { other_barangay: 'bulan ', other_city: 'Sipocot', barangay_name: 'Bulan', city_municipality: 'Sipocot', delivery_fee: 80 }
    assert.equal((await call('POST', '/staff/fee-requests', { ...body, delivery_fee: -5 }, operator)).status, 400)
    const res = await call('POST', '/staff/fee-requests', body, operator)
    assert.equal(res.status, 200)
    assert.equal(res.body.barangay.delivery_fee, 80)
    assert.equal(res.body.address_count, 1)
    assert.equal((await call('POST', '/staff/fee-requests', body, operator)).status, 404) // nothing waiting any more

    const address = (await asCustomer('GET', '/addresses')).body.find((x) => x.address_id === addressId)
    assert.equal(address.unlisted, false)
    assert.equal(address.delivery_fee, 80)
    const { rows } = await pool.query('SELECT message FROM notifications WHERE user_id = $1 ORDER BY notification_id DESC LIMIT 1', [customerId])
    assert.match(rows[0].message, /Bulan, Sipocot: ₱80\.00/)
    const { rows: logs } = await pool.query("SELECT 1 FROM audit_logs WHERE action = 'create_barangay' AND target_id = $1", [res.body.barangay.barangay_id])
    assert.equal(logs.length, 1)

    const order = await asCustomer('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines: LINES })
    assert.equal(order.status, 201)
    assert.equal(order.body.order.base_delivery_fee, 80)
    assert.equal(order.body.order.unlisted_area, false)
  })
})

describe('an older order to an unlisted place (placed before the fee-first rule)', () => {
  test('starts with a ₱0.00 fee to be set', async () => {
    // Such an order can't be placed any more, so a normal order is turned into one like it (typed place: Malubago).
    const saved = await asCustomer('POST', '/addresses', { barangay_id: null, other_barangay: 'Malubago', other_city: 'Sipocot', zone: 'Zone 2' })
    const listedAddress = await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Zone 1' })
    const placed = await asCustomer('POST', '/orders', { address_id: listedAddress.body.address_id, payment_method: 'cod', lines: LINES })
    orderId = placed.body.order.order_id
    await pool.query(
      `UPDATE customer_orders SET unlisted_area = true, base_delivery_fee = 0, fee_set_at = NULL,
              dropoff_barangay = 'Malubago', dropoff_city = 'Sipocot' WHERE order_id = $1`,
      [orderId],
    )
    assert.equal(saved.body.unlisted, true)
  })

  test("can't be confirmed before the fee is set", async () => {
    const res = await staff('/advance')
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'fee_required')
  })

  test('staff set the fee: payment amount follows, customer is told; it can be changed until confirmed', async () => {
    assert.equal((await staff('/delivery-fee', { delivery_fee: -5 })).status, 400)
    assert.equal((await call('POST', `/staff/orders/${orderId}/delivery-fee`, { delivery_fee: 60 }, customer)).status, 403)

    const res = await staff('/delivery-fee', { delivery_fee: 60 })
    assert.equal(res.status, 200)
    assert.equal(res.body.order.base_delivery_fee, 60)
    assert.ok(res.body.order.fee_set_at)
    const order = (await asCustomer('GET', `/orders/${orderId}`)).body
    const subtotal = order.stores.flatMap((s) => s.items).reduce((sum, i) => sum + i.unit_price * i.quantity, 0)
    assert.equal(order.payment.amount, subtotal + 60)
    const { rows } = await pool.query('SELECT message FROM notifications WHERE user_id = $1 AND order_id = $2 ORDER BY notification_id DESC LIMIT 1', [customerId, orderId])
    assert.match(rows[0].message, /Delivery fee to Malubago: ₱60\.00/)

    assert.equal((await staff('/delivery-fee', { delivery_fee: 70 })).body.order.base_delivery_fee, 70)
    const { rows: logs } = await pool.query("SELECT 1 FROM audit_logs WHERE action = 'set_delivery_fee' AND target_id = $1", [orderId])
    assert.equal(logs.length, 2)
  })

  test('confirming fixes the fee and adds the place to the list', async () => {
    assert.equal((await staff('/advance')).body.order.order_status, 'confirmed')
    assert.equal((await staff('/delivery-fee', { delivery_fee: 80 })).body.error, 'not_allowed')
    const { rows } = await pool.query("SELECT delivery_fee FROM barangays WHERE barangay_name = 'Malubago' AND city_municipality = 'Sipocot'")
    assert.equal(rows[0].delivery_fee, 70)
    const waiting = (await asCustomer('GET', '/addresses')).body.filter((x) => x.barangay_name === 'Malubago')
    assert.ok(waiting.every((x) => !x.unlisted && x.delivery_fee === 70))
  })

  test('zone / purok and sitio are saved and copied into the order address', async () => {
    const saved = await asCustomer('POST', '/addresses', { barangay_id: 5, street_address: '12 Rizal St.', zone: 'Zone 3', sitio: 'Sitio Malinao' })
    assert.equal(saved.body.zone, 'Zone 3')
    assert.equal(saved.body.sitio, 'Sitio Malinao')
    const placed = await asCustomer('POST', '/orders', { address_id: saved.body.address_id, payment_method: 'cod', lines: LINES })
    assert.equal(placed.body.order.dropoff_street, '12 Rizal St., Zone 3, Sitio Malinao')
    // the zone is required; the house no. / street and the sitio are optional
    assert.equal((await asCustomer('POST', '/addresses', { barangay_id: 5, street_address: 'Blk 3 Lot 7' })).status, 400)
    const zoneOnly = await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Purok 5' })
    assert.equal(zoneOnly.status, 201)
    assert.equal(zoneOnly.body.street_address, null)
    const order = await asCustomer('POST', '/orders', { address_id: zoneOnly.body.address_id, payment_method: 'cod', lines: LINES })
    assert.equal(order.body.order.dropoff_street, 'Purok 5')
  })

  test('the GPS point ("Use my current location") is saved, checked and copied into the order', async () => {
    const pinned = await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Zone 2', latitude: 13.7712345678, longitude: 122.9876543, house_description: 'Pink roof, orange gate' })
    assert.equal(pinned.status, 201)
    assert.equal(pinned.body.latitude, 13.771235) // rounded to 6 decimals
    assert.equal(pinned.body.longitude, 122.987654)
    const order = await asCustomer('POST', '/orders', { address_id: pinned.body.address_id, payment_method: 'cod', lines: LINES })
    assert.equal(order.body.order.dropoff_latitude, 13.771235)
    assert.equal(order.body.order.dropoff_longitude, 122.987654)
    assert.equal(order.body.order.dropoff_house_description, 'Pink roof, orange gate')

    // both or none, and inside the world
    assert.equal((await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Zone 2', latitude: 13.7 })).body.error, 'invalid_location')
    assert.equal((await asCustomer('POST', '/addresses', { barangay_id: 5, zone: 'Zone 2', latitude: 95, longitude: 10 })).body.error, 'invalid_location')
    // removing the pin
    assert.deepEqual((await asCustomer('PUT', `/addresses/${pinned.body.address_id}`, { barangay_id: 5, zone: 'Zone 2', latitude: null, longitude: null })).body, { ok: true })
    const list = (await asCustomer('GET', '/addresses')).body
    assert.equal(list.find((x) => x.address_id === pinned.body.address_id).latitude, null)
  })

  test('a listed barangay has no fee to set', async () => {
    const listed = await asCustomer('POST', '/addresses', { zone: 'Zone 1', barangay_id: 5, street_address: 'Zone 3' })
    const placed = await asCustomer('POST', '/orders', { address_id: listed.body.address_id, payment_method: 'cod', lines: LINES })
    assert.equal(placed.body.order.unlisted_area, false)
    const res = await call('POST', `/staff/orders/${placed.body.order.order_id}/delivery-fee`, { delivery_fee: 10 }, operator)
    assert.equal(res.body.error, 'not_allowed')
  })
})
