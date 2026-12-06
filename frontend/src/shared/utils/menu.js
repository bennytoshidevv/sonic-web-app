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
