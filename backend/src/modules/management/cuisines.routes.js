import { Router } from 'express'
import { query, withTransaction } from '../../db.js'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { conflict, notFound } from '../../middleware/errors.js'
import { audit } from '../../utils/audit.js'
import { optionalText, requiredText, toId } from '../../utils/validate.js'

// Food categories (cuisine_types): the tabs on the customer Home page. Mounted at /api/staff/cuisine-types.
// Operators and the admin add, rename and delete them; which restaurant has which category is set in the
// restaurant form (cuisine_ids). Every change is written to audit_logs in the same transaction.
// image_url: the tab's photo, a URL from POST /api/uploads/cuisines (left out = keep it, null or '' = remove it).
// Deleting is a real delete (not "disable"): orders never copy categories, so no history depends on them.

const router = Router()
router.use(requireAuth, requireRole('operator'))

// Two categories may not have the same name, whatever the upper/lower case ("Pizza" and "pizza").
async function checkNameFree(db, name, exceptId = 0) {
  const { rows } = await db.query('SELECT 1 FROM cuisine_types WHERE lower(cuisine_name) = lower($1) AND cuisine_id <> $2', [name, exceptId])
  if (rows[0]) throw conflict('name_taken', `There is already a category called "${name}"`)
}

async function lockCuisine(db, cuisineId) {
  const { rows } = await db.query('SELECT * FROM cuisine_types WHERE cuisine_id = $1 FOR UPDATE', [cuisineId])
  if (!rows[0]) throw notFound('not_found', 'Category not found')
  return rows[0]
}

// GET /api/staff/cuisine-types -> [{ cuisine_id, cuisine_name, image_url, restaurant_count }] (getCuisineTypesForStaff)
// restaurant_count = how many restaurants are tagged with it, so staff see what a delete would touch.
router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT ct.cuisine_id, ct.cuisine_name, ct.image_url,
            (SELECT count(*)::int FROM restaurant_cuisines rc WHERE rc.cuisine_id = ct.cuisine_id) AS restaurant_count
       FROM cuisine_types ct ORDER BY ct.cuisine_id`,
  )
  res.json(rows)
})

const readImage = (body) => (body?.image_url === undefined ? undefined : optionalText(body.image_url, 'Photo URL', 255))

// POST /api/staff/cuisine-types  { cuisine_name, image_url? } -> 201 { cuisine } (addCuisineType)
router.post('/', async (req, res) => {
  const name = requiredText(req.body?.cuisine_name, 'Category name', 50)
  const image = readImage(req.body)
  const cuisine = await withTransaction(async (db) => {
    await checkNameFree(db, name)
    const { rows } = await db.query('INSERT INTO cuisine_types (cuisine_name, image_url) VALUES ($1, $2) RETURNING *', [name, image ?? null])
    await audit(db, { user_id: req.user.user_id, action: 'create_cuisine', target_entity: 'cuisine_types', target_id: rows[0].cuisine_id, new_value: rows[0] })
    return rows[0]
  })
  res.status(201).json({ cuisine: { ...cuisine, restaurant_count: 0 } })
})

// PUT /api/staff/cuisine-types/:id  { cuisine_name, image_url? } -> { cuisine } (updateCuisineType)
// Restaurants keep their tag: they point to the id, so they show the new name.
router.put('/:id', async (req, res) => {
  const cuisineId = toId(req.params.id, 'category id')
  const name = requiredText(req.body?.cuisine_name, 'Category name', 50)
  const image = readImage(req.body)
  const cuisine = await withTransaction(async (db) => {
    const old = await lockCuisine(db, cuisineId)
    await checkNameFree(db, name, cuisineId)
    const { rows } = await db.query('UPDATE cuisine_types SET cuisine_name = $2, image_url = $3 WHERE cuisine_id = $1 RETURNING *', [
      cuisineId, name, image === undefined ? old.image_url : image,
    ])
    await audit(db, { user_id: req.user.user_id, action: 'update_cuisine', target_entity: 'cuisine_types', target_id: cuisineId, old_value: old, new_value: rows[0] })
    return rows[0]
  })
  res.json({ cuisine })
})

// DELETE /api/staff/cuisine-types/:id -> { ok: true } (deleteCuisineType)
// Also removes the tag from every restaurant that had it (the restaurants themselves stay).
router.delete('/:id', async (req, res) => {
  const cuisineId = toId(req.params.id, 'category id')
  await withTransaction(async (db) => {
    const old = await lockCuisine(db, cuisineId)
    const { rows: tagged } = await db.query('DELETE FROM restaurant_cuisines WHERE cuisine_id = $1 RETURNING restaurant_id', [cuisineId])
    await db.query('DELETE FROM cuisine_types WHERE cuisine_id = $1', [cuisineId])
    await audit(db, {
      user_id: req.user.user_id, action: 'delete_cuisine', target_entity: 'cuisine_types', target_id: cuisineId,
      old_value: { ...old, restaurant_ids: tagged.map((r) => r.restaurant_id) },
    })
  })
  res.json({ ok: true })
})

export default router
