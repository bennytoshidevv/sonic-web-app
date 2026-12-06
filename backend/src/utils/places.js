import { audit } from './audit.js'
import { formatMoney, notify } from './notify.js'

// Adding a place (barangay + town) to Sonic's list of barangays, with its delivery fee.
// Used when staff set the fee of a place customers typed (Live orders card, /api/staff/fee-requests) and when they
// confirm an order to such a place (its fee is then final). Team decision, Dec 7, 2026: the fee goes on the LIST, so
// every customer there gets it at once and nobody waits again.

// Names are compared without upper/lower case and extra spaces ("bulan " = "Bulan").
const SAME_PLACE = 'lower(trim(other_barangay)) = lower(trim($1)) AND lower(trim(other_city)) = lower(trim($2))'

// The saved addresses still waiting for a fee to this typed place: [{ address_id, user_id }] (locked).
export async function waitingAddresses(db, typedBarangay, typedCity) {
  const { rows } = await db.query(
    `SELECT address_id, user_id FROM customer_addresses WHERE barangay_id IS NULL AND ${SAME_PLACE} FOR UPDATE`,
    [typedBarangay, typedCity],
  )
  return rows
}

// Puts the place on the list and links the waiting addresses to it. Returns { barangay, waiting }.
//   typedBarangay / typedCity: the place as customers typed it; name / city: how it is listed; fee: its delivery fee.
// A new barangays row is added, or the existing one with that name is used: a hidden one is shown again with this fee,
// an active one keeps its fee (other customers already order with it). Written to audit_logs.
export async function addPlaceToList(db, userId, { typedBarangay, typedCity, name, city, fee }) {
  const waiting = await waitingAddresses(db, typedBarangay, typedCity)
  const { rows: found } = await db.query(
    'SELECT * FROM barangays WHERE lower(barangay_name) = lower(trim($1)) AND lower(city_municipality) = lower(trim($2)) FOR UPDATE',
    [name, city],
  )
  let barangay = found[0]
  if (barangay && !barangay.is_active) {
    const { rows } = await db.query('UPDATE barangays SET delivery_fee = $2, is_active = true WHERE barangay_id = $1 RETURNING *', [barangay.barangay_id, fee])
    await audit(db, { user_id: userId, action: 'update_barangay', target_entity: 'barangays', target_id: barangay.barangay_id, old_value: barangay, new_value: rows[0] })
    barangay = rows[0]
  } else if (!barangay) {
    const { rows } = await db.query(
      'INSERT INTO barangays (barangay_name, city_municipality, delivery_fee) VALUES (trim($1), trim($2), $3) RETURNING *',
      [name, city, fee],
    )
    await audit(db, { user_id: userId, action: 'create_barangay', target_entity: 'barangays', target_id: rows[0].barangay_id, new_value: rows[0] })
    barangay = rows[0]
  }
  await db.query(
    `UPDATE customer_addresses SET barangay_id = $3, other_barangay = NULL, other_city = NULL WHERE barangay_id IS NULL AND ${SAME_PLACE}`,
    [typedBarangay, typedCity, barangay.barangay_id],
  )
  return { barangay, waiting }
}

// Tells each customer whose address was waiting that they can order with the fee now (skipUserId: told already).
export async function notifyPlaceListed(db, barangay, waiting, skipUserId = null) {
  const place = `${barangay.barangay_name}, ${barangay.city_municipality}`
  for (const userId of new Set(waiting.map((w) => w.user_id))) {
    if (userId === skipUserId) continue
    await notify(db, {
      user_id: userId,
      type: 'general',
      message: `Sonic set the delivery fee to ${place}: ${formatMoney(barangay.delivery_fee)}. You can order to your address now.`,
    })
  }
}
