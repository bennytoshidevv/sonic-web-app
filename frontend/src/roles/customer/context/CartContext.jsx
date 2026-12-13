import { createContext, useContext, useState } from 'react'
import { useAuth } from '@shared/auth/AuthContext'
import { lineKey } from '@shared/utils/menu'

// The customer's cart. Each line matches a cart_items row (item_id, quantity, added_at);
// restaurant_id, restaurant_name, name, price and photo_url (the cart bar's preview) are kept for display (the real API will
// return them joined from menu_items). Saved in sessionStorage per user.
// A cart can hold items from several stores: the first store added is the main store.
// Choices (flavor, drink type, add-ons): options = [{ option_id, group_name, option_name, extra_price }]. The same item
// with other choices is another line, so each line has a `key` (item + choices, lineKey()); price stays the item's own
// price and lineTotal() in calc.js adds the choices.
const CartContext = createContext(null)

// Carts saved before choices existed have no key / options
function withKey(line) {
  const options = line.options ?? []
  return { ...line, options, key: line.key ?? lineKey(line.item_id, options) }
}

export function CartProvider({ children }) {
  const { user } = useAuth()
  const storageKey = `sonic_cart_${user.user_id}`

  const [lines, setLines] = useState(() => {
    const saved = sessionStorage.getItem(storageKey)
    return saved ? JSON.parse(saved).map(withKey) : []
  })

  function save(nextLines) {
    sessionStorage.setItem(storageKey, JSON.stringify(nextLines))
    setLines(nextLines)
  }

  // Adds several items at once: entries = [{ item, restaurant, quantity, options? }].
  // Sold-out items and closed restaurants are refused. The same item with the same choices adds to its line.
  function addItems(entries) {
    let next = [...lines]
    for (const { item, restaurant, quantity, options = [] } of entries) {
      if (!item.is_available || restaurant.open_status !== 'open') continue

      const key = lineKey(item.item_id, options)
      const existing = next.find((line) => line.key === key)
      if (existing) {
        next = next.map((line) => (line.key === key ? { ...line, quantity: line.quantity + quantity } : line))
      } else {
        next.push({
          key,
          item_id: item.item_id,
          quantity,
          options,
          added_at: new Date().toISOString(),
          restaurant_id: restaurant.restaurant_id,
          restaurant_name: restaurant.name,
          name: item.name,
          price: item.price,
          photo_url: item.photo_url || null,
        })
      }
    }
    save(next)
  }

  // Adds `quantity` of the item with these choices (the "+" button or the item sheet).
  function addItem(item, restaurant, options = [], quantity = 1) {
    addItems([{ item, restaurant, quantity, options }])
  }

  // change = +1 or -1 on one line (by its key). A line that reaches 0 is removed.
  function changeQuantity(key, change) {
    save(
      lines
        .map((line) => (line.key === key ? { ...line, quantity: line.quantity + change } : line))
        .filter((line) => line.quantity > 0),
    )
  }

  function removeItems(keys) {
    save(lines.filter((line) => !keys.includes(line.key)))
  }

  function clearCart() {
    save([])
  }

  // How many of an item are in the cart, all its choices together (the "2 in cart" badge)
  function quantityOf(item_id) {
    return lines.filter((l) => l.item_id === item_id).reduce((sum, l) => sum + l.quantity, 0)
  }

  // Stores in the cart, in the order they were added (first = main store).
  const stores = []
  for (const line of lines) {
    if (!stores.some((s) => s.restaurant_id === line.restaurant_id)) {
      stores.push({ restaurant_id: line.restaurant_id, name: line.restaurant_name })
    }
  }

  const value = { lines, stores, addItem, addItems, changeQuantity, removeItems, clearCart, quantityOf }
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  return useContext(CartContext)
}
