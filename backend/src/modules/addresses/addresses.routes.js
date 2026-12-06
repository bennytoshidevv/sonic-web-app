import { Router } from 'express'
import { query, withTransaction } from '../../db.js'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { badRequest, conflict, notFound, tooManyRequests } from '../../middleware/errors.js'
import { audit } from '../../utils/audit.js'
import { firstName, formatMoney, notifyStaff } from '../../utils/notify.js'
import { checkMoney, checkLocation, optionalText, requiredText, toId } from '../../utils/validate.js'

// Customer addresses (module 2): list, add, edit, set default, delete. Mounted at /api/addresses.
// Every route works on the logged-in customer's own addresses only: the user id always comes from
// the login token, and someone else's address answers 404 (as if it did not exist).
// Responses keep the same shape as the mock functions in frontend/src/mock/mock.js.

const router = Router()
router.use(requireAuth, requireRole('customer'))

// An address with its barangay name, city and delivery fee (like the mock's getCustomerAddresses).
// A barangay that is not on the price list was typed by the customer: then unlisted = true and delivery_fee = null
// (staff set the fee of each order to it before confirming).
const ADDRESS_WITH_BARANGAY = `
  SELECT a.*, COALESCE(b.barangay_name, a.other_barangay) AS barangay_name,
         COALESCE(b.city_municipality, a.other_city) AS city_municipality,
         b.delivery_fee, a.barangay_id IS NULL AS unlisted
    FROM customer_addresses a
    LEFT JOIN barangays b ON b.barangay_id = a.barangay_id`

// Checks the form fields: { label, barangay_id, other_barangay, other_city, street_address, zone, sitio, landmark,
// house_description, latitude, longitude, is_default }. house_description: how the house looks, for the rider. latitude/longitude: the exact point from "Use my current location" (optional).
// The zone / purok is required; the sitio and the house no. / street are optional (many homes have no street name).
// Either barangay_id (from the price list; the city comes from it), or, when the customer's barangay is not
// listed, barangay_id = null with the typed other_barangay and other_city.
function readAddressBody(body) {
  const listed = body?.barangay_id !== null && body?.barangay_id !== undefined && body?.barangay_id !== ''
  return {
    label: optionalText(body?.label, 'Label', 50),
    barangay_id: listed ? toId(body.barangay_id, 'barangay') : null,
    other_barangay: listed ? null : requiredText(body?.other_barangay, 'Barangay', 100),
    other_city: listed ? null : requiredText(body?.other_city, 'Town / city', 100),
    street_address: optionalText(body?.street_address, 'House no. / street', 150),
    zone: requiredText(body?.zone, 'Zone / purok', 50),
    sitio: optionalText(body?.sitio, 'Sitio', 100),
    landmark: optionalText(body?.landmark, 'Nearest landmark', 255),
    house_description: optionalText(body?.house_description, 'House description', 255),
    ...checkLocation(body?.latitude, body?.longitude),
    is_default: body?.is_default === true,
  }
}

// New addresses must use a barangay Sonic still delivers to (hidden barangays can't be chosen).
// An address that already uses a now-hidden barangay may keep it when other fields are edited.
async function checkBarangay(db, barangayId, currentBarangayId = null) {
  if (barangayId === null || barangayId === currentBarangayId) return // typed (unlisted) barangay, or unchanged
  const { rows } = await db.query('SELECT 1 FROM barangays WHERE barangay_id = $1 AND is_active', [barangayId])
  if (!rows[0]) throw badRequest('invalid_barangay', 'Choose a barangay from the list')
}

// A typed barangay + town that IS on the list (same names, any upper/lower case) is saved as that listed barangay,
// so it gets its fee right away. A typed place that is not on the list stays "unlisted": the customer can't order to it
// until staff set its fee in Live orders ("Places waiting for a delivery fee", /api/staff/fee-requests), which adds the
// place to the list. The customer then sees the fee on the address and decides whether to order.
async function matchListed(db, data) {
  if (data.barangay_id !== null) return
  const { rows } = await db.query(
    `SELECT barangay_id FROM barangays
      WHERE is_active AND lower(barangay_name) = lower(trim($1)) AND lower(city_municipality) = lower(trim($2))`,
    [data.other_barangay, data.other_city],
  )
  if (rows[0]) Object.assign(data, { barangay_id: rows[0].barangay_id, other_barangay: null, other_city: null })
}

// Tells the staff that a customer saved a place that needs a delivery fee.
function askStaffForFee(db, user, data) {
  return notifyStaff(db, {
    type: 'general',
    message: `${firstName(user.full_name)} saved an address in ${data.other_barangay}, ${data.other_city}, which is not on the list: set its delivery fee in Live orders.`,
  })
}

const samePlace = (a, b) =>
  a.barangay_id === null && b.barangay_id === null &&
  a.other_barangay?.trim().toLowerCase() === b.other_barangay?.trim().toLowerCase() &&
  a.other_city?.trim().toLowerCase() === b.other_city?.trim().toLowerCase()

// Address changes of one customer run one at a time: locking the customer's users row makes a
// second request wait, so two "set default" clicks can't leave two default addresses.
async function lockCustomer(db, userId) {
  await db.query('SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE', [userId])
}

async function findOwnAddress(db, userId, addressId) {
  const { rows } = await db.query(
    'SELECT * FROM customer_addresses WHERE address_id = $1 AND user_id = $2 AND is_active FOR UPDATE',
    [addressId, userId],
  )
  if (!rows[0]) throw notFound('not_found', 'Address not found')
  return rows[0]
}

// Only one default address per customer.
function clearDefault(db, userId) {
  return db.query('UPDATE customer_addresses SET is_default = false WHERE user_id = $1 AND is_default', [userId])
}

// GET /api/addresses -> my active addresses with barangay details (getCustomerAddresses)
router.get('/', async (req, res) => {
  const { rows } = await query(`${ADDRESS_WITH_BARANGAY} WHERE a.user_id = $1 AND a.is_active ORDER BY a.address_id`, [
    req.user.user_id,
  ])
  res.json(rows)
})

// POST /api/addresses  { label, barangay_id | null, other_barangay, other_city, street_address, zone, sitio, landmark, is_default }
//   -> the new address (addCustomerAddress)
// The first address always becomes the default, so checkout has an address to start from.
router.post('/', async (req, res) => {
  const data = readAddressBody(req.body)
  const userId = req.user.user_id

  const addressId = await withTransaction(async (db) => {
    await lockCustomer(db, userId)
    await matchListed(db, data)
    await checkBarangay(db, data.barangay_id)
    if (data.barangay_id === null) await askStaffForFee(db, req.user, data)
    const { rows } = await db.query('SELECT 1 FROM customer_addresses WHERE user_id = $1 AND is_active LIMIT 1', [userId])
    const isFirst = rows.length === 0
    if (data.is_default) await clearDefault(db, userId)
    const inserted = await db.query(
      `INSERT INTO customer_addresses (user_id, barangay_id, other_barangay, other_city, label, street_address, zone, sitio, landmark,
                                      house_description, latitude, longitude, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING address_id`,
      [userId, data.barangay_id, data.other_barangay, data.other_city, data.label, data.street_address, data.zone, data.sitio,
        data.landmark, data.house_description, data.latitude, data.longitude, isFirst || data.is_default],
    )
    return inserted.rows[0].address_id
  })

  const { rows } = await query(`${ADDRESS_WITH_BARANGAY} WHERE a.address_id = $1`, [addressId])
  res.status(201).json(rows[0])
})

// PUT /api/addresses/:id  { label, barangay_id, street_address, landmark, is_default } -> { ok } (updateCustomerAddress)
// Like the mock, unticking "default" here does not remove the default (use another address's
// "set default" instead), so a customer never ends up without one.
// Past orders are not affected: they keep their own copy of the address.
router.put('/:id', async (req, res) => {
  const addressId = toId(req.params.id, 'address id')
  const data = readAddressBody(req.body)
  const userId = req.user.user_id

  await withTransaction(async (db) => {
    await lockCustomer(db, userId)
    const address = await findOwnAddress(db, userId, addressId)
    await matchListed(db, data)
    await checkBarangay(db, data.barangay_id, address.barangay_id)
    if (data.barangay_id === null && !samePlace(data, address)) await askStaffForFee(db, req.user, data)
    if (data.is_default) await clearDefault(db, userId)
    await db.query(
      `UPDATE customer_addresses
          SET label = $1, barangay_id = $2, other_barangay = $3, other_city = $4, street_address = $5, zone = $6, sitio = $7,
              landmark = $8, house_description = $9, latitude = $10, longitude = $11, is_default = $12
        WHERE address_id = $13`,
      [data.label, data.barangay_id, data.other_barangay, data.other_city, data.street_address, data.zone, data.sitio,
        data.landmark, data.house_description, data.latitude, data.longitude, data.is_default || address.is_default, addressId],
    )
  })
  res.json({ ok: true })
})

// POST /api/addresses/:id/ready-to-order  { item_count, total } -> { ok } (notifyReadyToOrder)
// "Tell Sonic I'm ready to order": the customer's cart is ready but this address is waiting for its delivery fee
// (not on the list), so checkout is blocked. Tells the operators and admin, and logs it (audit_logs
// 'ready_to_order') so Live orders shows "Customer waiting" on that place. At most once every 5 minutes per address,
// so a customer can't flood the staff: 429 'too_soon'. 409 'not_waiting' when the address already has a fee.
// item_count / total are only for the message (the real total is calculated at checkout).
const READY_AGAIN_MINUTES = 5

router.post('/:id/ready-to-order', async (req, res) => {
  const addressId = toId(req.params.id, 'address id')
  const itemCount = Math.trunc(Number(req.body?.item_count))
  if (!(itemCount >= 1 && itemCount <= 999)) throw badRequest('invalid', 'Send the number of items in the cart')
  const total = checkMoney(req.body?.total, 'Total')

  await withTransaction(async (db) => {
    await lockCustomer(db, req.user.user_id)
    const address = await findOwnAddress(db, req.user.user_id, addressId)
    if (address.barangay_id !== null) throw conflict('not_waiting', 'This address already has a delivery fee: you can order now')
    const { rows: recent } = await db.query(
      `SELECT 1 FROM audit_logs WHERE action = 'ready_to_order' AND target_entity = 'customer_addresses' AND target_id = $1
          AND created_at > now() - make_interval(mins => $2)`,
      [addressId, READY_AGAIN_MINUTES],
    )
    if (recent[0]) throw tooManyRequests('too_soon', 'Sonic was told a moment ago. We will notify you when the fee is set.')
    await audit(db, {
      user_id: req.user.user_id, action: 'ready_to_order', target_entity: 'customer_addresses', target_id: addressId,
      new_value: { item_count: itemCount, total },
    })
    await notifyStaff(db, {
      type: 'general',
      message: `${firstName(req.user.full_name)} is waiting to order (${itemCount} ${itemCount === 1 ? 'item' : 'items'}, ${formatMoney(total)}) to ${address.other_barangay}, ${address.other_city}: set the delivery fee in Live orders.`,
    })
  })
  res.json({ ok: true })
})

// PUT /api/addresses/:id/default -> { ok } (setDefaultAddress)
router.put('/:id/default', async (req, res) => {
  const addressId = toId(req.params.id, 'address id')
  const userId = req.user.user_id
  await withTransaction(async (db) => {
    await lockCustomer(db, userId)
    await findOwnAddress(db, userId, addressId)
    await clearDefault(db, userId)
    await db.query('UPDATE customer_addresses SET is_default = true WHERE address_id = $1', [addressId])
  })
  res.json({ ok: true })
})

// DELETE /api/addresses/:id -> { ok } (deleteCustomerAddress)
// Soft delete (is_active = false), so old data stays consistent. If it was the default,
// the oldest remaining address becomes the default.
router.delete('/:id', async (req, res) => {
  const addressId = toId(req.params.id, 'address id')
  const userId = req.user.user_id
  await withTransaction(async (db) => {
    await lockCustomer(db, userId)
    const address = await findOwnAddress(db, userId, addressId)
    await db.query('UPDATE customer_addresses SET is_active = false, is_default = false WHERE address_id = $1', [addressId])
    if (address.is_default) {
      await db.query(
        `UPDATE customer_addresses SET is_default = true
          WHERE address_id = (SELECT address_id FROM customer_addresses
                               WHERE user_id = $1 AND is_active ORDER BY address_id LIMIT 1)`,
        [userId],
      )
    }
  })
  res.json({ ok: true })
})

export default router
