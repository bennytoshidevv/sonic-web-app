import { badRequest, conflict } from '../middleware/errors.js'
import { checkBoolean, checkMoney, optionalText } from './validate.js'

// Choices on a menu item (decision Dec 14, 2026): flavor, drink type (hot / iced), sides, add-ons.
// A menu item has option groups (menu_option_groups), each with choices (menu_options):
//   max_choices = 1 → "pick 1" (radio buttons); more → "pick up to N" (checkboxes)
//   min_choices = 0 → optional; 1 or more → required
// A choice may cost extra (extra_price). At checkout the picked choices are copied into order_item_options and their
// prices are added to order_items.unit_price, so every total stays unit_price × quantity (calc.js unchanged).

const MAX_GROUPS = 10
const MAX_OPTIONS = 30

// The item's groups with their choices, in their order, as JSON (for `SELECT i.*, ${optionGroupsSql('i')} AS option_groups`).
export function optionGroupsSql(itemAlias) {
  return `COALESCE((
      SELECT json_agg(json_build_object(
               'group_id', g.group_id, 'name', g.name, 'min_choices', g.min_choices, 'max_choices', g.max_choices,
               'sort_order', g.sort_order,
               'options', COALESCE((SELECT json_agg(o ORDER BY o.sort_order, o.option_id)
                                      FROM menu_options o WHERE o.group_id = g.group_id), '[]'))
             ORDER BY g.sort_order, g.group_id)
        FROM menu_option_groups g WHERE g.item_id = ${itemAlias}.item_id), '[]')`
}

// The choices picked on an order line (order_item_options), as JSON, for `${lineOptionsSql('oi')} AS options`
export function lineOptionsSql(orderItemAlias) {
  return `COALESCE((SELECT json_agg(json_build_object('option_id', lo.option_id, 'group_name', lo.group_name,
                                                     'option_name', lo.option_name, 'extra_price', lo.extra_price)
                                   ORDER BY lo.order_item_option_id)
                      FROM order_item_options lo WHERE lo.order_item_id = ${orderItemAlias}.order_item_id), '[]')`
}

// "Milk Tea (Wintermelon, Iced, Pearls)": the line's name with its picked choices, for messages and history.
export function itemLabel(name, options = []) {
  return options.length ? `${name} (${options.map((o) => o.option_name).join(', ')})` : name
}

// ---------- Staff: the item form's option_groups ----------

// Checks the groups sent with the item form:
//   [{ group_id?, name, min_choices, max_choices, options: [{ option_id?, name, extra_price, is_available }] }]
// group_id / option_id = an existing one (kept, so carts that picked it stay valid); left out = new.
// Returns undefined when the form sent no option_groups (keep them as they are).
export function readOptionGroups(value) {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw badRequest('invalid_options', 'option_groups must be a list')
  if (value.length > MAX_GROUPS) throw badRequest('invalid_options', `At most ${MAX_GROUPS} choice groups`)
  return value.map((group, gi) => {
    const name = optionalText(group?.name, 'Group name', 60)
    if (!name) throw badRequest('invalid_options', `Choice group ${gi + 1} needs a name (e.g. Flavor)`)
    const options = Array.isArray(group?.options) ? group.options : []
    if (options.length === 0) throw badRequest('invalid_options', `"${name}" needs at least one choice`)
    if (options.length > MAX_OPTIONS) throw badRequest('invalid_options', `"${name}" may have at most ${MAX_OPTIONS} choices`)
    const min = Number(group?.min_choices ?? 0)
    const max = Number(group?.max_choices ?? 1)
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1 || min > max || max > options.length) {
      throw badRequest('invalid_options', `"${name}": pick at least ${min}, at most ${max}: check the numbers (at most the number of choices)`)
    }
    const seen = new Set()
    return {
      group_id: group?.group_id ? Number(group.group_id) : null,
      name,
      min_choices: min,
      max_choices: max,
      options: options.map((option) => {
        const optionName = optionalText(option?.name, 'Choice name', 60)
        if (!optionName) throw badRequest('invalid_options', `Every choice in "${name}" needs a name`)
        if (seen.has(optionName.toLowerCase())) throw badRequest('invalid_options', `"${name}" has "${optionName}" twice`)
        seen.add(optionName.toLowerCase())
        return {
          option_id: option?.option_id ? Number(option.option_id) : null,
          name: optionName,
          extra_price: checkMoney(option?.extra_price ?? 0, `Extra price of ${optionName}`, { min: 0 }),
          is_available: option?.is_available === undefined ? true : checkBoolean(option.is_available, 'is_available'),
        }
      }),
    }
  })
}

// Saves the item's groups as sent: existing ones (by id) are updated, new ones added, missing ones deleted (their choices
// too). Placed orders keep their own copy (order_item_options), so deleting a choice never changes a past order.
// Returns the groups as saved (with ids).
export async function saveOptionGroups(db, itemId, groups) {
  const { rows: current } = await db.query(
    `SELECT g.group_id, array_remove(array_agg(o.option_id), NULL) AS option_ids
       FROM menu_option_groups g LEFT JOIN menu_options o ON o.group_id = g.group_id
      WHERE g.item_id = $1 GROUP BY g.group_id`,
    [itemId],
  )
  const ownGroups = new Map(current.map((g) => [g.group_id, new Set(g.option_ids)]))
  const keptGroups = []
  for (const [gi, group] of groups.entries()) {
    let groupId = group.group_id
    if (groupId && !ownGroups.has(groupId)) groupId = null // not this item's group: treat as new
    if (groupId) {
      await db.query('UPDATE menu_option_groups SET name = $2, min_choices = $3, max_choices = $4, sort_order = $5 WHERE group_id = $1',
        [groupId, group.name, group.min_choices, group.max_choices, gi])
    } else {
      const { rows } = await db.query(
        'INSERT INTO menu_option_groups (item_id, name, min_choices, max_choices, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING group_id',
        [itemId, group.name, group.min_choices, group.max_choices, gi],
      )
      groupId = rows[0].group_id
    }
    keptGroups.push(groupId)
    const ownOptions = ownGroups.get(groupId) ?? new Set()
    const keptOptions = []
    for (const [oi, option] of group.options.entries()) {
      if (option.option_id && ownOptions.has(option.option_id)) {
        await db.query('UPDATE menu_options SET name = $2, extra_price = $3, is_available = $4, sort_order = $5 WHERE option_id = $1',
          [option.option_id, option.name, option.extra_price, option.is_available, oi])
        keptOptions.push(option.option_id)
      } else {
        const { rows } = await db.query(
          'INSERT INTO menu_options (group_id, name, extra_price, is_available, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING option_id',
          [groupId, option.name, option.extra_price, option.is_available, oi],
        )
        keptOptions.push(rows[0].option_id)
      }
    }
    await db.query('DELETE FROM menu_options WHERE group_id = $1 AND NOT (option_id = ANY($2::int[]))', [groupId, keptOptions])
  }
  await db.query('DELETE FROM menu_option_groups WHERE item_id = $1 AND NOT (group_id = ANY($2::int[]))', [itemId, keptGroups])
  const { rows } = await db.query(`SELECT ${optionGroupsSql('i')} AS option_groups FROM menu_items i WHERE i.item_id = $1`, [itemId])
  return rows[0].option_groups
}

// ---------- Checkout: the choices of each cart line ----------

// Reads a cart line's option_ids (a list of menu_options ids; left out = none) without checking them yet.
export function readOptionIds(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > 50) throw badRequest('invalid_options', 'option_ids must be a list')
  const ids = value.map(Number)
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) throw badRequest('invalid_options', 'Invalid choice id')
  if (new Set(ids).size !== ids.length) throw badRequest('invalid_options', 'A choice was picked twice')
  return [...ids].sort((a, b) => a - b)
}

// Checks the picked choices of every line against the current menu (FOR SHARE: staff can't change them mid-checkout):
// each belongs to that item, is not sold out (409 unavailable), and every group's rules hold (400 invalid_options:
// a required group without a choice, or more than allowed). Returns Map(line index → [{ option_id, group_name,
// option_name, extra_price }]) in the menu's order.
export async function checkLineOptions(db, lines) {
  const itemIds = [...new Set(lines.map((l) => l.item_id))]
  const { rows: groups } = await db.query(
    `SELECT g.group_id, g.item_id, g.name, g.min_choices, g.max_choices, g.sort_order,
            COALESCE(json_agg(json_build_object('option_id', o.option_id, 'name', o.name, 'extra_price', o.extra_price,
                                                'is_available', o.is_available, 'sort_order', o.sort_order)
                              ORDER BY o.sort_order, o.option_id) FILTER (WHERE o.option_id IS NOT NULL), '[]') AS options
       FROM menu_option_groups g LEFT JOIN menu_options o ON o.group_id = g.group_id
      WHERE g.item_id = ANY($1::int[])
      GROUP BY g.group_id
      ORDER BY g.sort_order, g.group_id`,
    [itemIds],
  )
  // Lock the choices so staff can't mark one sold out halfway through this checkout
  await db.query('SELECT 1 FROM menu_options o JOIN menu_option_groups g ON g.group_id = o.group_id WHERE g.item_id = ANY($1::int[]) FOR SHARE OF o', [itemIds])

  const picked = new Map()
  for (const [index, line] of lines.entries()) {
    const itemGroups = groups.filter((g) => g.item_id === line.item_id)
    // A choice that is not (or no longer) on this item: the cart is old (checked first: "check your cart" helps more)
    const ownIds = new Set(itemGroups.flatMap((g) => g.options.map((o) => o.option_id)))
    if (line.option_ids.some((id) => !ownIds.has(id))) {
      throw conflict('unavailable', 'A choice in your cart was changed by the store. Please check your cart.')
    }
    const chosen = []
    for (const group of itemGroups) {
      const inGroup = group.options.filter((o) => line.option_ids.includes(o.option_id))
      for (const option of inGroup) {
        if (!option.is_available) throw conflict('unavailable', `${option.name} is sold out. Please check your cart.`)
        chosen.push({ option_id: option.option_id, group_name: group.name, option_name: option.name, extra_price: Number(option.extra_price) })
      }
      if (inGroup.length < group.min_choices) throw badRequest('invalid_options', `Choose ${group.name}`)
      if (inGroup.length > group.max_choices) throw badRequest('invalid_options', `${group.name}: choose at most ${group.max_choices}`)
    }
    picked.set(index, chosen)
  }
  return picked
}
