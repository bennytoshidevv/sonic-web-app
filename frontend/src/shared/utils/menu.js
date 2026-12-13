// Sizes of one dish (menu_items.variant_group / variant_name, filled by `npm run tag:variants` in backend/ or by
// staff in the item form). Each size is its own menu item with its own price; the menu shows them as ONE card.

// Turns a category's items into cards, in the order the items come:
//   { key, item }                     a single item
//   { key, dish, sizes: [items] }     one dish with sizes (cheapest first), placed where its first size was
// A group with only one size left (the others archived) is shown as a single item.
export function menuCards(items) {
  const cards = []
  const dishes = new Map() // variant_group (lower case) → its card
  for (const item of items) {
    if (!item.variant_group) {
      cards.push({ key: `item-${item.item_id}`, item })
      continue
    }
    const name = item.variant_group.toLowerCase()
    if (!dishes.has(name)) {
      const card = { key: `dish-${item.item_id}`, dish: item.variant_group, sizes: [] }
      dishes.set(name, card)
      cards.push(card)
    }
    dishes.get(name).sizes.push(item)
  }
  return cards.map((card) => {
    if (!card.sizes) return card
    if (card.sizes.length === 1) return { key: card.key, item: card.sizes[0] }
    return { ...card, sizes: [...card.sizes].sort((a, b) => Number(a.price) - Number(b.price)) }
  })
}

// The card's details for a dish with sizes: what to show when the sizes differ.
//   price: the cheapest size that can be ordered ("from ₱69.00"); every size sold out → the cheapest one
//   photo / description: of the first size that has one
export function dishSummary(sizes) {
  const available = sizes.filter((s) => s.is_available)
  return {
    price: Math.min(...(available.length ? available : sizes).map((s) => Number(s.price))),
    soldOut: available.length === 0,
    photo_url: sizes.find((s) => s.photo_url)?.photo_url ?? null,
    description: sizes.find((s) => s.description)?.description ?? null,
  }
}

// ---------- Choices on an item (flavor, drink type, sides, add-ons) ----------
// item.option_groups = [{ group_id, name, min_choices, max_choices, options: [{ option_id, name, extra_price, is_available }] }]
// max_choices 1 = pick one; more = pick up to N. min_choices 1 or more = required.

// The rule under a group's name: "Required · Pick 1", "Optional · Pick up to 3"
export function groupRule(group) {
  const pick = group.max_choices === 1 ? 'Pick 1' : group.min_choices > 1 ? `Pick ${group.min_choices} to ${group.max_choices}` : `Pick up to ${group.max_choices}`
  return `${group.min_choices > 0 ? 'Required' : 'Optional'} · ${pick}`
}

// Groups whose rule is not met by the picked option ids (a required group with too few choices)
export function missingGroups(groups, pickedIds) {
  return groups.filter((group) => group.options.filter((o) => pickedIds.includes(o.option_id)).length < group.min_choices)
}

// "50% sweet, Iced, Extra pearls": the picked choices of a cart or order line, in one line ('' when none)
export function optionsText(options) {
  return (options ?? []).map((o) => o.option_name).join(', ')
}

// A cart line's id: the item + its picked choices. The same item with other choices is another line.
export function lineKey(itemId, options = []) {
  return `${itemId}:${options.map((o) => o.option_id).sort((a, b) => a - b).join(',')}`
}

// The same choices on the item as it is now (today's names and prices), or null when one was removed or is sold out, or
// a required group has no choice any more (staff changed the item): the customer picks again. Used for cart lines and
// "Order again". picked = [{ option_id, ... }] from a cart line or a past order.
export function sameChoices(item, picked) {
  const groups = item.option_groups ?? []
  const options = []
  for (const { option_id } of picked) {
    const group = groups.find((g) => g.options.some((o) => o.option_id === option_id))
    const option = group?.options.find((o) => o.option_id === option_id)
    if (!option || !option.is_available) return null
    options.push({ option_id, group_name: group.name, option_name: option.name, extra_price: Number(option.extra_price) })
  }
  return missingGroups(groups, options.map((o) => o.option_id)).length > 0 ? null : options
}

// "Taro Milk Tea (50% sweet, Iced)": an order line's name with its picked choices, for one-line lists and messages
export function lineName(item) {
  const choices = optionsText(item.options)
  return choices ? `${item.item_name} (${choices})` : item.item_name
}

// ---------- Staff item form: the choices editor ----------
// The form keeps each group as { key, group_id, name, required, many, max, options: [{ key, option_id, name, extra_price,
// is_available }] } (many = "pick up to max", else "pick 1"); the API takes min_choices / max_choices.
let nextKey = 1
const newKey = () => `new-${nextKey++}`

// Groups from the API -> the form. copy = true drops the ids (copied from another item: new groups of this item).
export function toEditableGroups(groups = [], copy = false) {
  return groups.map((g) => ({
    key: newKey(),
    group_id: copy ? null : g.group_id,
    name: g.name,
    required: g.min_choices > 0,
    many: g.max_choices > 1,
    max: Math.max(g.max_choices, 2),
    options: g.options.map((o) => ({
      key: newKey(),
      option_id: copy ? null : o.option_id,
      name: o.name,
      extra_price: Number(o.extra_price) > 0 ? String(Number(o.extra_price)) : '',
      is_available: o.is_available,
    })),
  }))
}

// A new empty group (name from a suggestion chip, e.g. "Flavor"), with a first empty choice
export function newGroup(name = '', options = ['']) {
  return {
    key: newKey(), group_id: null, name, required: false, many: false, max: 2,
    options: options.map((optionName) => ({ key: newKey(), option_id: null, name: optionName, extra_price: '', is_available: true })),
  }
}

export function newOption() {
  return { key: newKey(), option_id: null, name: '', extra_price: '', is_available: true }
}

// What is wrong with the form's groups (the first problem, in words), or '' when they can be saved
export function groupsProblem(groups) {
  for (const [index, group] of groups.entries()) {
    const label = group.name.trim() || `Group ${index + 1}`
    if (!group.name.trim()) return `${label}: type a name, e.g. Flavor.`
    if (group.options.length === 0) return `${label}: add at least one choice.`
    if (group.options.some((o) => !o.name.trim())) return `${label}: every choice needs a name.`
    const names = group.options.map((o) => o.name.trim().toLowerCase())
    if (new Set(names).size !== names.length) return `${label}: two choices have the same name.`
    if (group.options.some((o) => o.extra_price !== '' && !(Number(o.extra_price) >= 0))) return `${label}: check the extra prices.`
  }
  return ''
}

// The form -> what the API saves (option_groups of PUT/POST /staff/menus/items)
export function toSavedGroups(groups) {
  return groups.map((g) => ({
    group_id: g.group_id ?? undefined,
    name: g.name.trim(),
    min_choices: g.required ? 1 : 0,
    max_choices: g.many ? Math.min(Math.max(g.max, 2), g.options.length) || 1 : 1,
    options: g.options.map((o) => ({
      option_id: o.option_id ?? undefined,
      name: o.name.trim(),
      extra_price: o.extra_price === '' ? 0 : Number(o.extra_price),
      is_available: o.is_available,
    })),
  }))
}
