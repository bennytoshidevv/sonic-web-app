import { query, withTransaction } from '../../db.js'
import { badRequest, conflict } from '../../middleware/errors.js'
import { orderTotal } from '../../utils/calc.js'
import { openNowSql } from '../../utils/openHours.js'
import { PAYMENT_METHOD_NAMES, firstName, formatMoney, notifyStaff } from '../../utils/notify.js'
import { checkLineOptions, lineOptionsSql, readOptionIds } from '../../utils/menuOptions.js'

// Order logic shared by the customer, operator and rider routes.

// ---------- Reading orders ----------

// One JSON object per order, shaped like the mock's getOrderDetails():
//   { order, stores, history, payment, rider }
//   order   = customer_orders row + fulfillment_type ('to_buy' | 'to_pickup', calculated)
//   stores  = order_restaurants (primary first) + restaurant name + that store's order_items, each with its
//             picked choices (options: [{ group_name, option_name, extra_price }], already in unit_price)
//   history = order_status_history, oldest first
//   refunds = money going back to the customer, oldest first
//   item_changes = order_item_changes (items the store didn't have), oldest first; order.waiting_for_customer
//   payment = the latest payments row
//   rider   = the current rider who accepted, else the rider who completed it, else null
// These are SQL expressions used as `SELECT ${ORDER_DETAILS} FROM customer_orders o`.
// Everything is built inside one SQL query with jsonb sub-queries, so a list of 20 orders is
// still one trip to the database.

// How Sonic handles an order, calculated (never stored), same rule as orderFulfillmentType() in calc.js:
// any to-pickup store makes the whole order 'to_pickup' (Sonic messages the store); otherwise 'to_buy'
// (the rider orders and pays at the store). `alias` is the customer_orders alias in the query.
export function orderTypeSql(alias = 'o') {
  return `(CASE WHEN EXISTS (SELECT 1 FROM order_restaurants ft
                             WHERE ft.order_id = ${alias}.order_id AND ft.fulfillment_type = 'to_pickup')
              THEN 'to_pickup' ELSE 'to_buy' END)`
}

// "Waiting for rider" (staff only, calculated): a to-buy order that is confirmed but not picked up yet and has no
// current rider assignment, because no rider was free when the system tried to auto-assign it.
const WAITING_FOR_RIDER = `(o.order_status IN ('confirmed', 'preparing', 'ready_for_pickup')
    AND ${orderTypeSql('o')} = 'to_buy'
    AND NOT EXISTS (SELECT 1 FROM deliveries wd JOIN delivery_assignments wa ON wa.delivery_id = wd.delivery_id
                     WHERE wd.order_id = o.order_id AND wa.ended_at IS NULL))`

// The order's stores, each with its fulfillment_type snapshot and sent_to_store_at / sent_to_store_by (to_jsonb(orr)).
// Staff and riders also see each store's address, phone number and Messenger link (where the rider buys the food),
// and who sent the order to the store.
function storesSql(withContacts) {
  return `COALESCE((
      SELECT jsonb_agg(to_jsonb(orr) || jsonb_build_object(
               'name', r.name,
               ${withContacts
                 ? `'address', r.address, 'contact_number', r.contact_number, 'messenger_link', r.messenger_link,
                   'sent_by_name', (SELECT su.full_name FROM users su WHERE su.user_id = orr.sent_to_store_by),`
                 : ''}
               'items', COALESCE((
                 SELECT jsonb_agg(to_jsonb(oi) || jsonb_build_object('options', ${lineOptionsSql('oi')}) ORDER BY oi.order_item_id)
                   FROM order_items oi
                   JOIN menu_items mi ON mi.item_id = oi.item_id
                   JOIN menu_categories mc ON mc.menu_category_id = mi.menu_category_id
                  WHERE oi.order_id = o.order_id AND mc.restaurant_id = orr.restaurant_id), '[]'))
             ORDER BY orr.is_primary DESC, orr.restaurant_id)
        FROM order_restaurants orr
        JOIN restaurants r ON r.restaurant_id = orr.restaurant_id
       WHERE orr.order_id = o.order_id), '[]')`
}

// Items the store didn't have and what was decided (order_item_changes), oldest first, with the role of who did it
// ('customer' | 'rider' | 'operator' | 'admin'). Staff also see the name.
function itemChangesSql(withNames) {
  return `COALESCE((
      SELECT jsonb_agg(to_jsonb(c) || jsonb_build_object('changed_by_role', cu.role${withNames ? ", 'changed_by_name', cu.full_name" : ''})
                       ORDER BY c.changed_at, c.change_id)
        FROM order_item_changes c
        JOIN users cu ON cu.user_id = c.changed_by
       WHERE c.order_id = o.order_id), '[]')`
}

// The status history, oldest first. Staff also see who made each change ('System' = no user, e.g. a payment webhook).
function historySql(withNames) {
  return `COALESCE((
      SELECT jsonb_agg(to_jsonb(h)${withNames ? " || jsonb_build_object('changed_by_name', COALESCE(hu.full_name, 'System'))" : ''}
                       ORDER BY h.changed_at, h.history_id)
        FROM order_status_history h
        LEFT JOIN users hu ON hu.user_id = h.changed_by
       WHERE h.order_id = o.order_id), '[]')`
}

function orderDetailsSql({ storeContacts = false, historyNames = false, waitingFlag = false } = {}) {
  return `
  jsonb_build_object(
    'order', to_jsonb(o) || jsonb_build_object('fulfillment_type', ${orderTypeSql('o')},
                                               -- an item the store didn't have waits for the customer's choice (items.service.js)
                                               'waiting_for_customer', EXISTS (SELECT 1 FROM order_items wi
                                                                                WHERE wi.order_id = o.order_id AND wi.unavailable_at IS NOT NULL)
                                               ${waitingFlag ? `, 'waiting_for_rider', ${WAITING_FOR_RIDER}` : ''}),
    'stores', ${storesSql(storeContacts)},
    'history', ${historySql(historyNames)},
    'item_changes', ${itemChangesSql(historyNames)},
    'payment', (
      SELECT to_jsonb(p) FROM payments p
       WHERE p.order_id = o.order_id
       ORDER BY p.payment_id DESC LIMIT 1),
    -- Money going back to the customer (refunds.service.js), oldest first. transfer_link: QR Ph, where they claim it.
    'refunds', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('refund_id', r.refund_id, 'amount', r.amount, 'reason', r.reason,
                                          'refund_status', r.refund_status, 'refund_method', r.refund_method,
                                          'provider_status', r.provider_status, 'transfer_link', r.transfer_link,
                                          'reference_number', r.reference_number, 'created_at', r.created_at,
                                          'processed_at', r.processed_at) ORDER BY r.refund_id)
        FROM refunds r JOIN payments rp ON rp.payment_id = r.payment_id
       WHERE rp.order_id = o.order_id), '[]'),
    'rider', (
      SELECT jsonb_build_object('user_id', u.user_id, 'full_name', u.full_name, 'contact_number', u.contact_number,
                                'vehicle_type', rp.vehicle_type, 'plate_number', rp.plate_number)
        FROM deliveries d
        JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
        JOIN users u ON u.user_id = a.rider_id
        JOIN rider_profiles rp ON rp.user_id = a.rider_id
       WHERE d.order_id = o.order_id
         AND ((a.ended_at IS NULL AND a.response_status = 'accepted') OR a.end_reason = 'completed')
       ORDER BY (a.ended_at IS NULL) DESC, a.assignment_id DESC
       LIMIT 1),
    -- "See rider's location": the rider's latest GPS point, only while the order is picked up or on the way
    -- (null otherwise, or when the rider's phone has not sent one). Same for the customer, the rider and staff.
    'rider_location', (
      SELECT jsonb_build_object('latitude', d.rider_latitude, 'longitude', d.rider_longitude, 'updated_at', d.rider_location_at)
        FROM deliveries d
       WHERE d.order_id = o.order_id AND d.rider_latitude IS NOT NULL
         AND o.order_status IN ('picked_up', 'on_the_way'))
  )`
}

export const ORDER_DETAILS = orderDetailsSql()

// What a rider sees (the mock's riderOrderView): store addresses + the customer's name and number.
export const RIDER_ORDER_DETAILS = `${orderDetailsSql({ storeContacts: true })} || jsonb_build_object(
    'customer', (SELECT jsonb_build_object('full_name', cu.full_name, 'contact_number', cu.contact_number)
                   FROM users cu WHERE cu.user_id = o.customer_id))`

// What staff see (the mock's staffOrderView): the customer view plus store addresses, history with names,
// the customer (with their number of orders), the delivery, every rider assignment (with the rider's name)
// and the current assignment (the one not ended yet, or null). order.waiting_for_rider is staff-only.
const ASSIGNMENT_WITH_NAME = "to_jsonb(a) || jsonb_build_object('rider_name', au.full_name)"
const STAFF_ORDER_DETAILS = `${orderDetailsSql({ storeContacts: true, historyNames: true, waitingFlag: true })} || jsonb_build_object(
    'customer', (
      SELECT jsonb_build_object('user_id', cu.user_id, 'full_name', cu.full_name, 'email', cu.email,
                                'contact_number', cu.contact_number,
                                'order_count', (SELECT count(*)::int FROM customer_orders co WHERE co.customer_id = cu.user_id))
        FROM users cu WHERE cu.user_id = o.customer_id),
    'delivery', (SELECT to_jsonb(d) FROM deliveries d WHERE d.order_id = o.order_id),
    'assignments', COALESCE((
      SELECT jsonb_agg(${ASSIGNMENT_WITH_NAME} ORDER BY a.assignment_id)
        FROM deliveries d
        JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
        JOIN users au ON au.user_id = a.rider_id
       WHERE d.order_id = o.order_id), '[]'),
    'currentAssignment', (
      SELECT ${ASSIGNMENT_WITH_NAME}
        FROM deliveries d
        JOIN delivery_assignments a ON a.delivery_id = d.delivery_id
        JOIN users au ON au.user_id = a.rider_id
       WHERE d.order_id = o.order_id AND a.ended_at IS NULL)
  )`

// Every order for staff, newest first (getLiveOrders; the page filters by status).
export async function getStaffOrders() {
  const { rows } = await query(
    `SELECT ${STAFF_ORDER_DETAILS} AS details FROM customer_orders o ORDER BY o.placed_at DESC, o.order_id DESC`,
  )
  return rows.map((r) => r.details)
}

// One order for staff, or null (getOrderForStaff).
export async function getStaffOrder(orderId) {
  const { rows } = await query(`SELECT ${STAFF_ORDER_DETAILS} AS details FROM customer_orders o WHERE o.order_id = $1`, [orderId])
  return rows[0]?.details ?? null
}

// One order of one customer, or null (also null when it belongs to someone else).
export async function getOrderDetails(orderId, customerId) {
  const { rows } = await query(
    `SELECT ${ORDER_DETAILS} AS details FROM customer_orders o WHERE o.order_id = $1 AND o.customer_id = $2`,
    [orderId, customerId],
  )
  return rows[0]?.details ?? null
}

// All orders of a customer, newest first, each with its restaurant_reviews (getCustomerOrders).
export async function getCustomerOrders(customerId) {
  const { rows } = await query(
    `SELECT ${ORDER_DETAILS} || jsonb_build_object('reviews', COALESCE((
              SELECT jsonb_agg(to_jsonb(rr) ORDER BY rr.review_id)
                FROM restaurant_reviews rr WHERE rr.order_id = o.order_id), '[]')) AS details
       FROM customer_orders o
      WHERE o.customer_id = $1
      ORDER BY o.placed_at DESC, o.order_id DESC`,
    [customerId],
  )
  return rows.map((r) => r.details)
}

// ---------- Placing an order ----------

export const PAYMENT_METHODS = ['cod', 'gcash', 'maya', 'qr_ph', 'card']
const MAX_QUANTITY = 99

// Checks the cart lines sent by the browser: [{ item_id, quantity, option_ids? }].
// Only ids and quantities are trusted; names and prices are read from the database.
// The same item may come twice with different choices (Iced + Hot), never twice with the same ones.
export function readLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) throw badRequest('empty_cart', 'Your cart is empty')
  const seen = new Set()
  return lines.map((line) => {
    const itemId = Number(line?.item_id)
    const quantity = Number(line?.quantity)
    if (!Number.isInteger(itemId) || itemId <= 0) throw badRequest('invalid_id', 'Invalid item id')
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw badRequest('invalid_quantity', `Quantity must be 1 to ${MAX_QUANTITY}`)
    }
    const optionIds = readOptionIds(line?.option_ids)
    const key = `${itemId}:${optionIds.join(',')}`
    if (seen.has(key)) throw badRequest('duplicate_item', 'Each item with the same choices may appear only once')
    seen.add(key)
    return { item_id: itemId, quantity, option_ids: optionIds }
  })
}

// Places an order in ONE transaction (all rows are saved, or none):
//   customer_orders (with a copy of the address and the barangay fee), order_restaurants (first store =
//   primary, every other store pays the current extra-store fee; each copies the store's fulfillment_type),
//   order_items (frozen name and price),
//   the first order_status_history row, and a pending payment.
// The store of the first cart line is the primary store (the cart lists stores in the order they were added).
// Returns the new customer_orders row, or throws 409 'unavailable' when an item can no longer be ordered.
// receiver: { name, contact } of someone else who receives the order, or both null (the customer receives it).
export async function placeOrder({ customerId, addressId, lines, paymentMethod, orderNotes, receiver = { name: null, contact: null } }) {
  return withTransaction(async (db) => {
    // 1. The delivery address must be one of the customer's own saved addresses.
    //    A barangay typed by the customer (not on the list) has no fee yet, so it can't be ordered to (409 fee_not_set):
    //    staff first set its fee (Live orders, POST /staff/fee-requests), which adds the place to the list. The customer
    //    sees that fee on their address and decides whether to order. (Older orders placed before this rule may have
    //    unlisted_area = true, a ₱0.00 fee that staff set while pending, and confirming adds the place to the list.)
    //    The order keeps its own copy of the address: street, zone / purok and sitio in one line ("12 Rizal St., Zone 3,
    //    Sitio Malinao"), so the rider and staff pages show them without extra columns.
    const { rows: addressRows } = await db.query(
      `SELECT left(concat_ws(', ', a.street_address, a.zone, a.sitio), 255) AS street_address, a.landmark, a.house_description, a.latitude, a.longitude, a.barangay_id IS NULL AS unlisted,
              COALESCE(b.barangay_name, a.other_barangay) AS barangay_name,
              COALESCE(b.city_municipality, a.other_city) AS city_municipality,
              COALESCE(b.delivery_fee, 0) AS delivery_fee, COALESCE(b.is_active, true) AS barangay_active
         FROM customer_addresses a LEFT JOIN barangays b ON b.barangay_id = a.barangay_id
        WHERE a.address_id = $1 AND a.user_id = $2 AND a.is_active`,
      [addressId, customerId],
    )
    const address = addressRows[0]
    if (!address) throw badRequest('invalid_address', 'Choose one of your saved addresses')
    if (!address.barangay_active) throw badRequest('invalid_address', 'Sonic does not deliver to this barangay right now')
    if (address.unlisted) {
      throw conflict('fee_not_set', 'Sonic has not set the delivery fee to your barangay yet. We will notify you when it is set.')
    }

    // 2. Check every item again right now (the cart page may be old): it must exist, be active and not
    //    sold out, and its restaurant must be active and open right now (switch + hours, utils/openHours.js). FOR SHARE keeps an operator from marking an
    //    item sold out halfway through this checkout.
    const { rows: items } = await db.query(
      `SELECT i.item_id, i.name, i.price, i.is_active, i.is_available, r.restaurant_id,
              r.is_active AS restaurant_active, ${openNowSql('r')} AS open_now, r.fulfillment_type
         FROM menu_items i
         JOIN menu_categories c ON c.menu_category_id = i.menu_category_id
         JOIN restaurants r ON r.restaurant_id = c.restaurant_id
        WHERE i.item_id = ANY($1::int[])
          FOR SHARE OF i, r`,
      [lines.map((l) => l.item_id)],
    )
    const byId = new Map(items.map((i) => [i.item_id, i]))
    for (const line of lines) {
      const item = byId.get(line.item_id)
      if (!item || !item.is_active || !item.is_available || !item.restaurant_active || !item.open_now) {
        throw conflict('unavailable', 'Some items just became unavailable. Please check your cart.')
      }
    }

    // The picked choices: the item's own, not sold out, and every group's rules (required, at most N).
    // unit_price of a line = item price + its choices' extra prices.
    const pickedOptions = await checkLineOptions(db, lines)
    const unitPrice = (line, index) =>
      Math.round((Number(byId.get(line.item_id).price) + pickedOptions.get(index).reduce((sum, o) => sum + o.extra_price, 0)) * 100) / 100

    // 3. Stores in cart order; the current rate gives the extra-store fee.
    const storeIds = [...new Set(lines.map((l) => byId.get(l.item_id).restaurant_id))]
    const { rows: rateRows } = await db.query(
      'SELECT extra_store_fee FROM rate_settings WHERE effective_from <= now() ORDER BY effective_from DESC, setting_id DESC LIMIT 1',
    )
    const extraStoreFee = rateRows[0].extra_store_fee

    // 4. Total = items subtotal + barangay fee + extra-store fees (same formula as the cart page).
    const subtotal = lines.reduce((sum, l, index) => sum + unitPrice(l, index) * l.quantity, 0)
    const total = orderTotal(subtotal, address.delivery_fee, extraStoreFee * (storeIds.length - 1))

    // 5. The order number uses the order id, so take the next id first: SSD-20261125-1014
    //    (the date is Philippine time, because every connection uses Asia/Manila).
    const { rows: idRows } = await db.query(
      "SELECT nextval(pg_get_serial_sequence('customer_orders', 'order_id')) AS id, to_char(now(), 'YYYYMMDD') AS day",
    )
    const orderId = Number(idRows[0].id)
    const orderNumber = `SSD-${idRows[0].day}-${orderId}`
    const { rows: orderRows } = await db.query(
      `INSERT INTO customer_orders (order_id, order_number, customer_id, base_delivery_fee, order_notes,
                                    dropoff_street, dropoff_barangay, dropoff_city, dropoff_landmark, unlisted_area,
                                    dropoff_latitude, dropoff_longitude, dropoff_house_description, receiver_name, receiver_contact)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [orderId, orderNumber, customerId, address.delivery_fee, orderNotes, address.street_address, address.barangay_name,
        address.city_municipality, address.landmark, address.unlisted, address.latitude, address.longitude,
        address.house_description, receiver.name, receiver.contact],
    )

    // Each store's fulfillment_type is copied (snapshot), so changing the store's type later never
    // changes how this order is handled.
    for (const [index, restaurantId] of storeIds.entries()) {
      const fulfillmentType = items.find((i) => i.restaurant_id === restaurantId).fulfillment_type
      await db.query(
        `INSERT INTO order_restaurants (order_id, restaurant_id, is_primary, extra_store_fee, fulfillment_type)
         VALUES ($1, $2, $3, $4, $5)`,
        [orderId, restaurantId, index === 0, index === 0 ? 0 : extraStoreFee, fulfillmentType],
      )
    }
    for (const [index, line] of lines.entries()) {
      const item = byId.get(line.item_id)
      const { rows: itemRows } = await db.query(
        'INSERT INTO order_items (order_id, item_id, quantity, unit_price, item_name) VALUES ($1, $2, $3, $4, $5) RETURNING order_item_id',
        [orderId, line.item_id, line.quantity, unitPrice(line, index), item.name],
      )
      // The picked choices, copied (name and price frozen): later menu edits never change this order
      for (const option of pickedOptions.get(index)) {
        await db.query(
          'INSERT INTO order_item_options (order_item_id, option_id, group_name, option_name, extra_price) VALUES ($1, $2, $3, $4, $5)',
          [itemRows[0].order_item_id, option.option_id, option.group_name, option.option_name, option.extra_price],
        )
      }
    }
    await db.query("INSERT INTO order_status_history (order_id, status, changed_by) VALUES ($1, 'pending', $2)", [
      orderId,
      customerId,
    ])
    // COD stays pending until the rider collects the cash; online methods stay pending until
    // PayMongo confirms the payment (module 10).
    await db.query('INSERT INTO payments (order_id, payment_method, amount) VALUES ($1, $2, $3)', [orderId, paymentMethod, total])

    // Event 1: every operator and the admin hear about the new order (same transaction: no order, no notification).
    const { rows: customer } = await db.query('SELECT full_name FROM users WHERE user_id = $1', [customerId])
    const stores = storeIds.length === 1 ? '1 store' : `${storeIds.length} stores`
    await notifyStaff(db, {
      order_id: orderId,
      type: 'new_order',
      message: address.unlisted
        ? `New order ${orderNumber} from ${firstName(customer[0].full_name)} to ${address.barangay_name} (not on the price list): set the delivery fee before confirming`
        : `New order ${orderNumber} from ${firstName(customer[0].full_name)} – ${formatMoney(total)}, ${PAYMENT_METHOD_NAMES[paymentMethod]}, ${stores}`,
    })

    return orderRows[0]
  })
}
