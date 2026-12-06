// Food categories (the Home page tabs): operators and the admin add, rename and delete them.
// Needs a seeded database (npm test rebuilds it). The tests in this file run in order and build on each other.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let operator
let admin
let customer
let cuisineId // the category these tests add

setup(async () => {
  operator = await loginAs('operator@sonic.ph')
  admin = await loginAs('admin@sonic.ph')
  customer = await loginAs('customer@sonic.ph')
})

const staff = (method, path, body, token = operator) => call(method, `/staff/cuisine-types${path}`, body, token)
const auditCount = async (action) =>
  (await pool.query('SELECT 1 FROM audit_logs WHERE action = $1 AND target_id = $2', [action, cuisineId])).rows.length

describe('food categories', () => {
  test('only staff may manage them', async () => {
    assert.equal((await staff('GET', '', null, customer)).status, 403)
    assert.equal((await staff('POST', '', { cuisine_name: 'Pasta' }, customer)).status, 403)
    assert.equal((await call('GET', '/staff/cuisine-types')).status, 401)
  })

  test('list shows how many restaurants have each one', async () => {
    const { body } = await staff('GET', '')
    const pizza = body.find((c) => c.cuisine_name === 'Pizza')
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM restaurant_cuisines JOIN cuisine_types USING (cuisine_id) WHERE cuisine_name = 'Pizza'")
    assert.equal(pizza.restaurant_count, rows[0].n)
  })

  test('add: name required, unique whatever the case, audited, shows on the public list', async () => {
    assert.equal((await staff('POST', '', { cuisine_name: '  ' })).body.error, 'missing_fields')
    assert.equal((await staff('POST', '', { cuisine_name: 'x'.repeat(51) })).body.error, 'too_long')
    const dup = await staff('POST', '', { cuisine_name: 'pizza' })
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error, 'name_taken')

    const res = await staff('POST', '', { cuisine_name: ' Pasta ' })
    assert.equal(res.status, 201)
    assert.deepEqual({ ...res.body.cuisine, cuisine_id: 0 }, { cuisine_id: 0, cuisine_name: 'Pasta', image_url: null, restaurant_count: 0 })
    cuisineId = res.body.cuisine.cuisine_id
    assert.equal(await auditCount('create_cuisine'), 1)
    assert.ok((await call('GET', '/cuisine-types')).body.some((c) => c.cuisine_id === cuisineId))
  })

  test('rename (the admin too): restaurants keep the tag under the new name', async () => {
    await pool.query('INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id) VALUES (1, $1)', [cuisineId])
    assert.equal((await staff('PUT', `/${cuisineId}`, { cuisine_name: 'PIZZA' })).body.error, 'name_taken')
    assert.equal((await staff('PUT', '/99999', { cuisine_name: 'Noodles' })).status, 404)

    const res = await staff('PUT', `/${cuisineId}`, { cuisine_name: 'Pasta & Noodles' }, admin)
    assert.equal(res.status, 200)
    assert.equal(res.body.cuisine.cuisine_name, 'Pasta & Noodles')
    assert.equal(await auditCount('update_cuisine'), 1)
    const restaurant = (await call('GET', '/restaurants/1')).body
    assert.ok(restaurant.cuisines.includes('Pasta & Noodles'))
  })

  test('photo: set, kept when left out, removed with null; the public list has it', async () => {
    const url = 'https://example.com/uploads/cuisines/pasta.jpg'
    assert.equal((await staff('PUT', `/${cuisineId}`, { cuisine_name: 'Pasta & Noodles', image_url: url })).body.cuisine.image_url, url)
    assert.equal((await staff('PUT', `/${cuisineId}`, { cuisine_name: 'Pasta & Noodles' })).body.cuisine.image_url, url)
    assert.equal((await call('GET', '/cuisine-types')).body.find((c) => c.cuisine_id === cuisineId).image_url, url)
    assert.equal((await staff('PUT', `/${cuisineId}`, { cuisine_name: 'Pasta & Noodles', image_url: null })).body.cuisine.image_url, null)
  })

  test('delete: removed from the restaurants, which stay', async () => {
    assert.deepEqual((await staff('DELETE', `/${cuisineId}`)).body, { ok: true })
    const { rows } = await pool.query('SELECT 1 FROM restaurant_cuisines WHERE cuisine_id = $1', [cuisineId])
    assert.equal(rows.length, 0)
    assert.equal((await call('GET', '/restaurants/1')).status, 200)
    assert.equal(await auditCount('delete_cuisine'), 1)
    assert.equal((await staff('DELETE', `/${cuisineId}`)).status, 404)
  })
})
