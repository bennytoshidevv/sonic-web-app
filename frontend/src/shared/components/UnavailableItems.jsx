import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeftRight, Check, CheckCircle2, History, PackageX, Phone, XCircle } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import MenuItemCard from '@shared/components/MenuItemCard'
import { getMenu } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatMoney, formatTimestampTime } from '@shared/utils/format'
import { menuCards, lineName } from '@shared/utils/menu'
import PageSkeleton from '@shared/components/Skeleton'

// "Item not available" (decision Dec 10, 2026): the store said, after checkout, that it doesn't have an item.
// The customer (or staff, after calling them) chooses for each such item:
//   continue without it · choose another item of the same store · cancel the whole order.
// Used by the customer's order page and the operator's order page.
//   stores   = the order's stores with their items (getOrderDetails)
//   asStaff  = staff page: texts say "the customer", plus "Available after all"
//   onChoose(order_item_id, action, replacement) → the API result ({ ok } or { error, message })
//   onCancel() opens the page's own cancel / reject dialog
//   onDone() reloads the order
//   customerPhone = staff page: a Call button (the customer may not have seen the notification)
const ERRORS = {
  last_item: 'This is the only item in the order. Choose another item, or cancel the order.',
  over_paid_amount: 'The order was paid online: choose something that keeps the total at or below what was paid, or continue without it.',
  invalid_item: 'That item is not available either. Choose another one.',
  not_unavailable: 'This was already decided. The order was updated.',
  not_allowed: 'The order was already picked up: it can no longer be changed.',
}

export default function UnavailableItems({ stores, asStaff = false, customerPhone, onChoose, onCancel, onDone }) {
  const waiting = stores.flatMap((store) => store.items.filter((i) => i.unavailable_at).map((item) => ({ item, store })))
  const [busy, setBusy] = useState('') // `${order_item_id}:${action}` while saving
  const [error, setError] = useState('')
  const [picking, setPicking] = useState(null) // { item, store } while the replacement sheet is open

  if (waiting.length === 0) return null

  async function choose(item, action, replacement = null) {
    setError('')
    setBusy(`${item.order_item_id}:${action}`)
    const result = await onChoose(item.order_item_id, action, replacement)
    setBusy('')
    if (result.error) {
      setError(errorText(result, ERRORS[result.error] || result.message))
      if (['not_unavailable', 'not_allowed'].includes(result.error)) onDone()
      return false
    }
    onDone()
    return true
  }

  return (
    <section aria-labelledby="unavailable-title" className="flex flex-col gap-3 rounded-xl border-2 border-sonic-bolt bg-white p-4 shadow-card md:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sonic-bolt">
          <PackageX className="size-5 text-sonic-ink" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="unavailable-title" className="font-display text-h3 font-semibold">
            {asStaff ? 'Waiting for the customer' : 'An item is not available'}
          </h2>
          <p className="text-small text-sonic-muted">
            {asStaff
              ? 'The customer was told and can choose on their order page. If they don’t answer, call them and choose for them.'
              : 'The store told us it doesn’t have this right now. Your order waits until you choose.'}
          </p>
        </div>
      </div>

      {asStaff && customerPhone && (
        <a
          href={`tel:${customerPhone}`}
          className="flex h-10 items-center justify-center gap-1.5 self-start rounded-full bg-sonic-blue px-4 font-display text-small font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
        >
          <Phone className="size-4 fill-white" aria-hidden="true" />
          Call the customer
        </a>
      )}

      {waiting.map(({ item, store }) => (
        <div key={item.order_item_id} className="flex flex-col gap-3 rounded-lg bg-sonic-bg p-3">
          <p className="text-body">
            <span className="font-semibold">{lineName(item)}</span> <span className="text-sonic-muted">×{item.quantity}</span>
            <span className="text-sonic-muted"> · {store.name} · {formatMoney(item.unit_price * item.quantity)}</span>
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button size="sm" disabled={Boolean(busy)} onClick={() => setPicking({ item, store })}>
              <ArrowLeftRight className="size-4" aria-hidden="true" />
              Choose another item
            </Button>
            <Button size="sm" variant="secondary" disabled={Boolean(busy)} onClick={() => choose(item, 'remove')}>
              {busy === `${item.order_item_id}:remove` ? 'Saving…' : 'Continue without it'}
            </Button>
            {asStaff && (
              <Button size="sm" variant="secondary" disabled={Boolean(busy)} onClick={() => choose(item, 'available')}>
                <CheckCircle2 className="size-4" aria-hidden="true" />
                {busy === `${item.order_item_id}:available` ? 'Saving…' : 'Available after all'}
              </Button>
            )}
          </div>
        </div>
      ))}

      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-small text-red-700">
          <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <Button variant="danger-outline" size="sm" disabled={Boolean(busy)} onClick={onCancel}>
        <XCircle className="size-4" aria-hidden="true" />
        Cancel the whole order
      </Button>

      <ReplacementSheet
        choice={picking}
        onClose={() => setPicking(null)}
        onPick={async (menuItem) => {
          if (await choose(picking.item, 'replace', { item_id: menuItem.item_id, quantity: picking.item.quantity })) setPicking(null)
        }}
        busy={Boolean(busy)}
        error={error}
      />
    </section>
  )
}

// "Choose another item": the store's menu, laid out like the restaurant page (category tabs, then food cards with
// photos; sizes of one dish are one card). Sold-out items show grayed, as on the menu. Tapping + opens a short
// confirm step (with the sizes, for a dish that has them) before anything changes.
function ReplacementSheet({ choice, onClose, onPick, busy, error }) {
  const [menu, setMenu] = useState(null) // { order_item_id, categories } for the open choice
  const [picked, setPicked] = useState(null) // the card being confirmed: { key, item } or { key, dish, sizes }
  const [activeCategory, setActiveCategory] = useState(null)
  const restaurantId = choice?.store.restaurant_id
  const itemId = choice?.item.item_id
  const orderItemId = choice?.item.order_item_id

  useEffect(() => {
    if (!restaurantId) return
    let current = true // a late answer for an older choice is ignored
    getMenu(restaurantId).then((categories) => {
      if (!current) return
      // The missing item itself is left out; categories with nothing left are hidden
      const withItems = categories
        .map((c) => ({ ...c, items: c.items.filter((i) => i.item_id !== itemId) }))
        .filter((c) => c.items.length > 0)
      setMenu({ order_item_id: orderItemId, categories: withItems })
      setActiveCategory(withItems[0]?.menu_category_id ?? null)
      setPicked(null)
    })
    return () => {
      current = false
    }
  }, [restaurantId, itemId, orderItemId])

  if (!choice) return null
  const categories = menu?.order_item_id === orderItemId ? menu.categories : null
  const missing = `${lineName(choice.item)} ×${choice.item.quantity}`

  function goToCategory(categoryId) {
    setActiveCategory(categoryId)
    document.getElementById(`replace-category-${categoryId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <BottomSheet
      open
      wide
      onClose={onClose}
      icon={ArrowLeftRight}
      title={picked ? 'Replace with this?' : 'Choose another item'}
      description={`Instead of ${missing}, from ${choice.store.name}.`}
    >
      {picked ? (
        <ConfirmReplacement
          key={picked.key}
          card={picked}
          quantity={choice.item.quantity}
          missing={missing}
          busy={busy}
          error={error}
          onPick={onPick}
          onBack={() => setPicked(null)}
        />
      ) : (
        <>
          {!categories && <PageSkeleton variant="list" count={2} compact label="Loading the menu…" />}
          {categories?.length === 0 && <p className="text-small text-sonic-muted">This store has nothing else on its menu.</p>}
          {categories?.length > 0 && (
            <>
              {/* Category tabs, as on the restaurant page: they stay at the top while the list scrolls */}
              <nav
                aria-label="Menu categories"
                className="scrollbar-none sticky -top-6 z-10 -mx-6 flex gap-2 overflow-x-auto bg-white/95 px-6 py-3 backdrop-blur-md"
              >
                {categories.map((category) => (
                  <Chip
                    key={category.menu_category_id}
                    selected={activeCategory === category.menu_category_id}
                    onClick={() => goToCategory(category.menu_category_id)}
                  >
                    {category.category_name}
                  </Chip>
                ))}
              </nav>
              <div className="mt-2 flex flex-col gap-6">
                {categories.map((category) => (
                  <section key={category.menu_category_id} id={`replace-category-${category.menu_category_id}`} className="scroll-mt-16">
                    <h4 className="mb-3 font-display text-h3 font-semibold">{category.category_name}</h4>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
                      {menuCards(category.items).map((card) =>
                        card.sizes ? (
                          <MenuItemCard key={card.key} sizes={card.sizes} quantity={0} canOrder onAdd={() => setPicked(card)} />
                        ) : (
                          <MenuItemCard key={card.key} item={card.item} quantity={0} canOrder onAdd={() => setPicked(card)} />
                        ),
                      )}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
          <Button variant="secondary" fullWidth className="mt-5" onClick={onClose}>
            Back
          </Button>
        </>
      )}
    </BottomSheet>
  )
}

// The confirm step: the chosen dish (its sizes to choose from, when it has them) and the new price for the same quantity
function ConfirmReplacement({ card, quantity, missing, busy, error, onPick, onBack }) {
  const options = card.sizes ?? [card.item]
  const [chosenId, setChosenId] = useState(() => options.find((o) => o.is_available)?.item_id ?? null)
  const chosen = options.find((o) => o.item_id === chosenId)
  const name = card.sizes ? card.dish : card.item.name

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl bg-sonic-bg p-3 text-small">
        <p className="text-sonic-muted">
          <span className="line-through">{missing}</span> → <span className="font-semibold text-sonic-ink">{name} ×{quantity}</span>
        </p>
      </div>
      {card.sizes && (
        <div role="radiogroup" aria-label={`Sizes of ${name}`} className="flex flex-col gap-2">
          {card.sizes.map((size) => (
            <label
              key={size.item_id}
              className={`flex min-h-14 items-center gap-3 rounded-xl p-3 transition ${
                !size.is_available
                  ? 'cursor-not-allowed bg-sonic-bg opacity-60'
                  : size.item_id === chosenId
                    ? 'cursor-pointer bg-sonic-blue-50 ring-1 ring-sonic-blue'
                    : 'cursor-pointer bg-sonic-bg hover:bg-sonic-blue-50/60'
              }`}
            >
              <input
                type="radio"
                name="replacement-size"
                checked={size.item_id === chosenId}
                disabled={!size.is_available}
                onChange={() => setChosenId(size.item_id)}
                className="size-4 accent-sonic-blue"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-display font-semibold text-sonic-ink">{size.variant_name}</span>
                {!size.is_available && <span className="block text-caption font-semibold text-red-600">Sold out</span>}
              </span>
              <span className={`font-display font-bold ${size.is_available ? 'text-sonic-blue' : 'text-sonic-muted'}`}>{formatMoney(size.price)}</span>
            </label>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-small text-red-700">
          <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button fullWidth disabled={!chosen || busy} onClick={() => onPick(chosen)}>
          <Check className="size-5" aria-hidden="true" />
          {busy ? 'Saving…' : chosen ? `Replace · ${formatMoney(chosen.price * quantity)}` : 'Sold out'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onBack}>
          Back to the menu
        </Button>
      </div>
    </div>
  )
}

const CHANGE_TEXT = {
  unavailable: (c) => `${c.item_name} ×${c.quantity} not available`,
  available: (c) => `${c.item_name} ×${c.quantity} available after all`,
  removed: (c) => `Continued without ${c.item_name} ×${c.quantity}`,
  replaced: (c) => `${c.item_name} ×${c.quantity} → ${c.new_item_name} ×${c.new_quantity}`,
}
const ROLE_TEXT = { customer: 'customer', rider: 'rider', operator: 'Sonic', admin: 'Sonic' }

// What changed in the order's items (order_item_changes), oldest first. Staff also see the name.
// forCustomer: the customer's own page says "by you".
export function ItemChangeList({ changes, forCustomer = false }) {
  if (!changes?.length) return null
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-sonic-bg p-3">
      <p className="flex items-center gap-1.5 text-caption font-semibold text-sonic-muted">
        <History className="size-4" aria-hidden="true" />
        Item changes
      </p>
      <ul className="flex flex-col gap-1">
        {changes.map((c) => (
          <li key={c.change_id} className="text-small text-sonic-ink">
            {CHANGE_TEXT[c.action](c)}
            <span className="text-sonic-muted">
              {' '}
              · {formatTimestampTime(c.changed_at)} · by{' '}
              {forCustomer && c.changed_by_role === 'customer' ? 'you' : (c.changed_by_name ?? ROLE_TEXT[c.changed_by_role])}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
