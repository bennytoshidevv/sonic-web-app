// Choices on menu items (utils/menuOptions.js): staff set groups in the item form, customers see them on the menu,
// checkout checks them and copies them into the order.
// Demo data (mock.js): 14 Taro Milk Tea ₱75 (store 3, Sipocot Pearl) has Sugar level (pick 1, required: options 1–3),
// Drink type (pick 1, required: 4 Iced, 5 Hot) and Add-ons (up to 3: 6 Extra pearls +₱10, 7 Nata +₱10,
// 8 Cream cheese +₱20 sold out). 10 Half Lechon Manok has Sides (up to 2: 9 Java rice +₱25, 10 Atchara +₱15).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, loginAs, pool, setup } from './helpers.js'

let customer
let addressId
let operator

setup(async () => {
  const reg = await call('POST', '/auth/register', {
    full_name: 'Options Tester', email: `options${Date.now()}@test.ph`, contact_number: '09171234020', password: 'password123',
  })
  customer = reg.body.token
  addressId = (await call('POST', '/addresses', { zone: 'Zone 1', label: 'Home', barangay_id: 5 }, customer)).body.address_id
  operator = await loginAs('operator@sonic.ph')
})

const place = (lines) => call('POST', '/orders', { address_id: addressId, payment_method: 'cod', lines }, customer)
const itemsOf = (details) => details.stores.flatMap((s) => s.items)
const menuItem = async (restaurantId, itemId) =>
  (await call('GET', `/restaurants/${restaurantId}/menu`)).body.flatMap((c) => c.items).find((i) => i.item_id === itemId)

// Saves the staff item form for item 16 (Cheesy Fries ₱55, store 3) with these groups
async function saveFries(option_groups, token = operator) {
  const { rows } = await pool.query('SELECT * FROM menu_items WHERE item_id = 16')
  const item = rows[0]
  return call('PUT', '/staff/menus/items/16', {
    menu_category_id: item.menu_category_id, name: item.name, description: item.description, price: Number(item.price),
    is_available: item.is_available, option_groups,
  }, token)
}

describe('customers see the choices', () => {
  test('the menu and the cart details carry option_groups in order', async () => {
    const taro = await menuItem(3, 14)
    assert.deepEqual(taro.option_groups.map((g) => [g.name, g.min_choices, g.max_choices]), [
      ['Sugar level', 1, 1], ['Drink type', 1, 1], ['Add-ons', 0, 3],
    ])
    assert.deepEqual(taro.option_groups[2].options.map((o) => [o.name, Number(o.extra_price), o.is_available]), [
      ['Extra pearls', 10, true], ['Nata de coco', 10, true], ['Cream cheese', 20, false],
    ])
    assert.deepEqual((await menuItem(3, 13)).option_groups, []) // no choices

    const { body } = await call('GET', '/menu-items?ids=14')
    assert.equal(body[0].option_groups.length, 3)
  })
})

describe('checkout with choices', () => {
  test('a required group needs a choice; at most max_choices', async () => {
    const missing = await place([{ item_id: 14, quantity: 1, option_ids: [1] }]) // no drink type
    assert.equal(missing.status, 400)
    assert.equal(missing.body.error, 'invalid_options')
    assert.match(missing.body.message, /Drink type/)
    const twoSugars = await place([{ item_id: 14, quantity: 1, option_ids: [1, 2, 4] }])
    assert.equal(twoSugars.body.error, 'invalid_options')
    assert.equal((await place([{ item_id: 14, quantity: 1 }])).body.error, 'invalid_options') // nothing picked
  })

  test('a sold-out or foreign choice is refused (409 unavailable); bad ids are 400', async () => {
    assert.equal((await place([{ item_id: 14, quantity: 1, option_ids: [1, 4, 8] }])).body.error, 'unavailable') // cream cheese
    assert.equal((await place([{ item_id: 14, quantity: 1, option_ids: [1, 4, 9] }])).body.error, 'unavailable') // java rice is another item's
    assert.equal((await place([{ item_id: 14, quantity: 1, option_ids: [1, 4, 4] }])).body.error, 'invalid_options')
    assert.equal((await place([{ item_id: 14, quantity: 1, option_ids: 'x' }])).body.error, 'invalid_options')
  })

  test('the same item twice with different choices = two lines; prices include the choices', async () => {
    const before = await pool.query('SELECT count(*)::int AS n FROM customer_orders')
    const same = await place([{ item_id: 14, quantity: 1, option_ids: [1, 4] }, { item_id: 14, quantity: 1, option_ids: [4, 1] }])
    assert.equal(same.body.error, 'duplicate_item') // same choices in another order = same line
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM customer_orders')).rows[0].n, before.rows[0].n)

    const res = await place([
      { item_id: 14, quantity: 2, option_ids: [2, 4, 6, 7] }, // 50% sweet, iced, pearls + nata: 75 + 20 = 95
      { item_id: 14, quantity: 1, option_ids: [3, 5] }, // 25% sweet, hot: 75
      { item_id: 13, quantity: 1 }, // no choices: 79
    ])
    assert.equal(res.status, 201)
    const orderId = res.body.order.order_id
    const details = (await call('GET', `/orders/${orderId}`, null, customer)).body
    const lines = itemsOf(details)
    assert.deepEqual(lines.map((l) => [l.item_id, l.quantity, Number(l.unit_price)]), [[14, 2, 95], [14, 1, 75], [13, 1, 79]])
    assert.deepEqual(lines[0].options.map((o) => [o.group_name, o.option_name, Number(o.extra_price)]), [
      ['Sugar level', '50% sweet', 0], ['Drink type', 'Iced', 0], ['Add-ons', 'Extra pearls', 10], ['Add-ons', 'Nata de coco', 10],
    ])
    assert.deepEqual(lines[2].options, [])
    // COD amount = 95×2 + 75 + 79 + ₱250 fee
    assert.equal(Number(details.payment.amount), 594)

    // Staff see the same choices
    const staff = (await call('GET', `/staff/orders/${orderId}`, null, operator)).body
    assert.equal(itemsOf(staff)[1].options[1].option_name, 'Hot')
  })

  test('an optional group may be left empty', async () => {
    const res = await place([{ item_id: 10, quantity: 1 }, { item_id: 10, quantity: 1, option_ids: [9, 10] }])
    assert.equal(res.status, 201)
    const lines = itemsOf((await call('GET', `/orders/${res.body.order.order_id}`, null, customer)).body)
    assert.deepEqual(lines.map((l) => Number(l.unit_price)), [165, 205])
  })
})

describe('staff edit the choices', () => {
  let groups

  test('add groups in the item form', async () => {
    const res = await saveFries([
      { name: 'Flavor', min_choices: 1, max_choices: 1, options: [{ name: 'Cheese' }, { name: 'Sour cream', extra_price: 5 }] },
      { name: 'Dip', min_choices: 0, max_choices: 2, options: [{ name: 'Ketchup' }, { name: 'Gravy', extra_price: 10, is_available: false }] },
    ])
    assert.equal(res.status, 200)
    groups = res.body.item.option_groups
    assert.deepEqual(groups.map((g) => [g.name, g.options.length]), [['Flavor', 2], ['Dip', 2]])
    assert.equal((await menuItem(3, 16)).option_groups[1].options[1].is_available, false)
    const { rows } = await pool.query("SELECT new_value FROM audit_logs WHERE action = 'update_menu_item' AND target_id = 16 ORDER BY audit_id DESC LIMIT 1")
    assert.equal(rows[0].new_value.option_groups.length, 2)
  })

  test('edit keeps the ids, removing a choice or group deletes it; past orders keep their copy', async () => {
    const sourCream = groups[0].options[1].option_id
    const placed = await place([{ item_id: 16, quantity: 1, option_ids: [sourCream] }])
    assert.equal(placed.status, 201)

    const res = await saveFries([
      { group_id: groups[0].group_id, name: 'Flavor', min_choices: 1, max_choices: 1,
        options: [{ option_id: groups[0].options[0].option_id, name: 'Cheese' }, { name: 'BBQ' }] },
    ])
    const saved = res.body.item.option_groups
    assert.equal(saved.length, 1)
    assert.equal(saved[0].group_id, groups[0].group_id)
    assert.equal(saved[0].options[0].option_id, groups[0].options[0].option_id)
    assert.deepEqual(saved[0].options.map((o) => o.name), ['Cheese', 'BBQ'])
    const { rows } = await pool.query('SELECT 1 FROM menu_option_groups WHERE group_id = $1', [groups[1].group_id])
    assert.equal(rows.length, 0)

    // The order still says Sour cream (+₱5), the deleted choice's id is now empty
    const line = itemsOf((await call('GET', `/orders/${placed.body.order.order_id}`, null, customer)).body)[0]
    assert.deepEqual([line.options[0].option_name, Number(line.options[0].extra_price), line.options[0].option_id], ['Sour cream', 5, null])
    assert.equal(Number(line.unit_price), 60)
    // A cart that still has the deleted choice is refused
    assert.equal((await place([{ item_id: 16, quantity: 1, option_ids: [sourCream] }])).body.error, 'unavailable')
  })

  test('leaving option_groups out keeps them; an empty list removes them', async () => {
    const { rows } = await pool.query('SELECT * FROM menu_items WHERE item_id = 16')
    const kept = await call('PUT', '/staff/menus/items/16', {
      menu_category_id: rows[0].menu_category_id, name: rows[0].name, description: rows[0].description, price: 55, is_available: true,
    }, operator)
    assert.equal(kept.body.item.option_groups.length, 1)
    assert.deepEqual((await saveFries([])).body.item.option_groups, [])
  })

  test('bad groups are refused (400 invalid_options); customers can\'t edit', async () => {
    const bad = [
      [{ name: '', options: [{ name: 'A' }] }],
      [{ name: 'Flavor', options: [] }],
      [{ name: 'Flavor', min_choices: 2, max_choices: 1, options: [{ name: 'A' }, { name: 'B' }] }],
      [{ name: 'Flavor', min_choices: 0, max_choices: 3, options: [{ name: 'A' }, { name: 'B' }] }], // more than the choices
      [{ name: 'Flavor', options: [{ name: 'A' }, { name: 'a' }] }],
      [{ name: 'Flavor', options: [{ name: 'A', extra_price: -1 }] }],
      'Flavor',
    ]
    for (const groupsSent of bad) {
      const res = await saveFries(groupsSent)
      assert.equal(res.status, 400, JSON.stringify(groupsSent))
    }
    assert.equal((await saveFries([], customer)).status, 403)
  })

  test('a new item can be created with choices', async () => {
    const res = await call('POST', '/staff/menus/items', {
      menu_category_id: 7, name: `Fishball ${Date.now()}`, description: '', price: 20, is_available: true,
      option_groups: [{ name: 'Sauce', min_choices: 1, max_choices: 1, options: [{ name: 'Sweet' }, { name: 'Spicy' }] }],
    }, operator)
    assert.equal(res.status, 201)
    assert.deepEqual(res.body.item.option_groups[0].options.map((o) => o.name), ['Sweet', 'Spicy'])
    await pool.query('UPDATE menu_items SET is_active = false WHERE item_id = $1', [res.body.item.item_id])
  })
})

describe('item not available on a line with choices', () => {
  test('replacing it drops the old choices; the history names the choices', async () => {
    const res = await place([{ item_id: 14, quantity: 1, option_ids: [1, 4, 6] }, { item_id: 13, quantity: 1 }])
    const orderId = res.body.order.order_id
    const taroLine = itemsOf((await call('GET', `/orders/${orderId}`, null, customer)).body)[0]
    assert.equal((await call('POST', `/staff/orders/${orderId}/items/${taroLine.order_item_id}/unavailable`, null, operator)).status, 200)
    const replaced = await call('POST', `/orders/${orderId}/items/${taroLine.order_item_id}/resolve`, { action: 'replace', replacement: { item_id: 13, quantity: 1 } }, customer)
    assert.equal(replaced.status, 200)

    const details = (await call('GET', `/orders/${orderId}`, null, customer)).body
    // Joins the plain Brown Sugar Milk Tea line (no choices on either)
    assert.deepEqual(itemsOf(details).map((l) => [l.item_id, l.quantity, l.options.length]), [[13, 2, 0]])
    assert.equal(details.item_changes[0].item_name, 'Taro Milk Tea (100% sweet, Iced, Extra pearls)')
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM order_item_options WHERE order_item_id = $1', [taroLine.order_item_id])
    assert.equal(rows[0].n, 0)
  })
})
