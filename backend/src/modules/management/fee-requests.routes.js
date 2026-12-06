import { Router } from 'express'
import { query, withTransaction } from '../../db.js'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { notFound } from '../../middleware/errors.js'
import { firstName, formatMoney, notifyStaff } from '../../utils/notify.js'
import { addPlaceToList, notifyPlaceListed, waitingAddresses } from '../../utils/places.js'
import { checkMoney, requiredText } from '../../utils/validate.js'

// Places waiting for a delivery fee ("fee requests"). Mounted at /api/staff/fee-requests (operators and the admin).
// A customer may save an address in a barangay that is not on Sonic's list (customer_addresses.barangay_id null,
// with the typed other_barangay + other_city). They can't order to it until staff set its fee here: the customer must
// see the fee before ordering (they may decide not to). The place is ADDED to the list of barangays (utils/places.js,
// team decision Dec 7, 2026), so all customers there get the fee and nobody waits again.
// A request is not stored anywhere: it is simply "the unlisted addresses with the same names" (calculated).

const router = Router()
router.use(requireAuth, requireRole('operator'))

// GET /api/staff/fee-requests
//   -> [{ other_barangay, other_city, address_count, customers: ['Maria', ...], hidden_barangay_id, waiting_since }]
// (getFeeRequests). One row per typed place. waiting_since: the last time a customer there tapped "Tell Sonic I'm
// ready to order" (audit_logs 'ready_to_order', POST /api/addresses/:id/ready-to-order), else null; those come first. hidden_barangay_id: the place is on the list but hidden (not delivered to);
// setting a fee shows it again.
router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT min(a.other_barangay) AS other_barangay, min(a.other_city) AS other_city, count(*)::int AS address_count,
            array_agg(DISTINCT u.full_name) AS customers,
            (SELECT b.barangay_id FROM barangays b
              WHERE lower(b.barangay_name) = lower(trim(min(a.other_barangay)))
                AND lower(b.city_municipality) = lower(trim(min(a.other_city)))) AS hidden_barangay_id,
            (SELECT max(l.created_at) FROM audit_logs l
              WHERE l.action = 'ready_to_order' AND l.target_entity = 'customer_addresses'
                AND l.target_id = ANY(array_agg(a.address_id))) AS waiting_since
       FROM customer_addresses a JOIN users u ON u.user_id = a.user_id
      WHERE a.barangay_id IS NULL AND a.is_active AND u.account_status = 'active'
      GROUP BY lower(trim(a.other_barangay)), lower(trim(a.other_city))
      ORDER BY waiting_since DESC NULLS LAST, min(a.address_id)`,
  )
  res.json(rows.map((r) => ({ ...r, customers: r.customers.map(firstName) })))
})

// POST /api/staff/fee-requests  { other_barangay, other_city, barangay_name, city_municipality, delivery_fee }
//   -> { barangay, address_count } (setFeeRequest)
// other_barangay / other_city: the place as the customers typed it (which request).
// barangay_name / city_municipality: how it is listed (staff may fix the spelling); delivery_fee: its fee.
// In one transaction: add the place to the list (utils/places.js), link the waiting addresses, tell each customer
// and the other staff.
router.post('/', async (req, res) => {
  const typedBarangay = requiredText(req.body?.other_barangay, 'Barangay', 100)
  const typedCity = requiredText(req.body?.other_city, 'Town / city', 100)
  const name = requiredText(req.body?.barangay_name, 'Barangay name', 100)
  const city = requiredText(req.body?.city_municipality, 'Town / city', 100)
  const fee = checkMoney(req.body?.delivery_fee, 'Delivery fee')

  const result = await withTransaction(async (db) => {
    if (!(await waitingAddresses(db, typedBarangay, typedCity)).length) {
      throw notFound('not_found', 'No address is waiting for a fee to this place any more')
    }
    const { barangay, waiting } = await addPlaceToList(db, req.user.user_id, { typedBarangay, typedCity, name, city, fee })
    await notifyPlaceListed(db, barangay, waiting)
    await notifyStaff(db, {
      type: 'general',
      message: `${firstName(req.user.full_name)} set the delivery fee to ${barangay.barangay_name}, ${barangay.city_municipality}: ${formatMoney(barangay.delivery_fee)} (now on the list).`,
      excludeUserId: req.user.user_id,
    })
    return { barangay, address_count: waiting.length }
  })
  res.json(result)
})

export default router
