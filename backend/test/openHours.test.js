// "Is this store open right now?" (src/utils/openHours.js): the staff switch AND the store's hours (Sonic's service
// hours when it has none). The clock is moved with setTestClock; the app runs in this same process.
// 2026-12-09 is a Wednesday, 2026-12-06 a Sunday (Philippine time).
import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'
import { setTestClock } from '../src/utils/openHours.js'

const NOON = '2026-12-09T12:00:00+08:00'
const at = (dateTime) => setTestClock(`${dateTime}+08:00`)

let customer
let addressId
let operator

setup(async () => {
  const reg = await call('POST', '/auth/register', {
    full_name: 'Hours Tester',
    email: `hours${Date.now()}@test.ph`,
    contact_number: '09171234009',
    password: 'password123',
  })
  customer = reg.body.token
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Home', barangay_id: 5 }, customer)).body.address_id
  operator = await loginAs('operator@sonic.ph')
})

afterEach(() => setTestClock(NOON))

const store = async (id) => (await call('GET', `/restaurants/${id}`)).body
const statusOf = async (id) => {
  const r = await store(id)
  return [r.open_status, r.closed_reason]
}

// Replaces a store's hours for one test and puts the old ones back afterwards.
async function withHours(restaurantId, rows, run) {
  const { rows: old } = await pool.query('SELECT day_of_week, open_time, close_time FROM restaurant_hours WHERE restaurant_id = $1', [restaurantId])
  await pool.query('DELETE FROM restaurant_hours WHERE restaurant_id = $1', [restaurantId])
  for (const [day, open, close] of rows) {
    await pool.query('INSERT INTO restaurant_hours (restaurant_id, day_of_week, open_time, close_time) VALUES ($1, $2, $3, $4)', [restaurantId, day, open, close])
  }
  try {
    await run()
  } finally {
    await pool.query('DELETE FROM restaurant_hours WHERE restaurant_id = $1', [restaurantId])
    for (const h of old) {
      await pool.query('INSERT INTO restaurant_hours (restaurant_id, day_of_week, open_time, close_time) VALUES ($1, $2, $3, $4)', [restaurantId, h.day_of_week, h.open_time, h.close_time])
    }
  }
}

describe('store open right now = the switch AND its hours', () => {
  test('within its hours and switched on: open', async () => {
    assert.deepEqual(await statusOf(1), ['open', null]) // Kusina ni Aling Rosa, 7:30 AM – 8:00 PM daily
  })

  test('switched on but past its hours: closed for customers everywhere, and checkout refuses it', async () => {
    at('2026-12-09T21:00:00')
    assert.deepEqual(await statusOf(1), ['closed', 'outside_hours'])
    const list = (await call('GET', '/restaurants')).body
    assert.equal(list.find((r) => r.restaurant_id === 1).open_status, 'closed')
    const [item] = (await call('GET', '/menu-items?ids=1')).body
    assert.equal(item.restaurant.open_status, 'closed')
    assert.equal(item.restaurant.closed_reason, 'outside_hours')

    const order = await call('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines: [{ item_id: 1, quantity: 1 }] }, customer)
    assert.equal(order.status, 409)
    assert.equal(order.body.error, 'unavailable')

    // Staff keep seeing their switch, plus open_now
    const staffRow = (await call('GET', '/staff/restaurants', null, operator)).body.find((r) => r.restaurant_id === 1)
    assert.equal(staffRow.open_status, 'open')
    assert.equal(staffRow.open_now, false)
  })

  test('opening and closing minute: open from its opening time, closed at its closing time', async () => {
    at('2026-12-09T07:29:59')
    assert.deepEqual(await statusOf(1), ['closed', 'outside_hours'])
    at('2026-12-09T07:30:00')
    assert.deepEqual(await statusOf(1), ['open', null])
    at('2026-12-09T19:59:59')
    assert.deepEqual(await statusOf(1), ['open', null])
    at('2026-12-09T20:00:00')
    assert.deepEqual(await statusOf(1), ['closed', 'outside_hours'])
  })

  test('a day without hours is closed (Lola Nena closes on Sundays)', async () => {
    at('2026-12-06T12:00:00')
    assert.deepEqual(await statusOf(4), ['closed', 'outside_hours'])
    at('2026-12-07T12:00:00') // Monday
    assert.deepEqual(await statusOf(4), ['open', null])
  })

  test('switched off by staff: closed even within its hours, and it never opens by itself', async () => {
    assert.deepEqual(await statusOf(5), ['closed', 'closed']) // Crispy Crust, within 10 AM – 8:30 PM
    const staffRow = (await call('GET', '/staff/restaurants', null, operator)).body.find((r) => r.restaurant_id === 5)
    assert.equal(staffRow.open_now, false)
  })

  test("no hours saved: Sonic's service hours (7:30 AM – 8:30 PM)", async () => {
    await withHours(3, [], async () => {
      at('2026-12-09T07:29:00')
      assert.deepEqual(await statusOf(3), ['closed', 'outside_hours'])
      at('2026-12-09T07:30:00')
      assert.deepEqual(await statusOf(3), ['open', null])
      at('2026-12-09T20:29:00')
      assert.deepEqual(await statusOf(3), ['open', null])
      at('2026-12-09T20:30:00')
      assert.deepEqual(await statusOf(3), ['closed', 'outside_hours'])
    })
  })

  test('hours past midnight (6 PM – 2 AM) and open all day (same opening and closing time)', async () => {
    await withHours(3, [[3, '18:00', '02:00']], async () => {
      at('2026-12-09T17:59:00')
      assert.deepEqual(await statusOf(3), ['closed', 'outside_hours'])
      at('2026-12-09T23:00:00')
      assert.deepEqual(await statusOf(3), ['open', null])
      at('2026-12-10T01:30:00') // Thursday night, still Wednesday's hours
      assert.deepEqual(await statusOf(3), ['open', null])
      at('2026-12-10T02:00:00')
      assert.deepEqual(await statusOf(3), ['closed', 'outside_hours'])
    })
    await withHours(3, [[3, '00:00', '00:00']], async () => {
      at('2026-12-09T03:00:00')
      assert.deepEqual(await statusOf(3), ['open', null])
    })
  })
})
