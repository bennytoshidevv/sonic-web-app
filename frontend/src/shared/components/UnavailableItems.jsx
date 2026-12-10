import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeftRight, CheckCircle2, History, PackageX, Phone, XCircle } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import { getMenu } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatMoney, formatTimestampTime } from '@shared/utils/format'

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
            <span className="font-semibold">{item.item_name}</span> <span className="text-sonic-muted">×{item.quantity}</span>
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

// The other items of the same store that can be ordered now (active and not sold out)
function ReplacementSheet({ choice, onClose, onPick, busy, error }) {
  const [menu, setMenu] = useState(null) // { order_item_id, items } for the open choice
  const restaurantId = choice?.store.restaurant_id
  const itemId = choice?.item.item_id
  const orderItemId = choice?.item.order_item_id

  useEffect(() => {
    if (!restaurantId) return
    let current = true // a late answer for an older choice is ignored
    getMenu(restaurantId).then((categories) => {
      if (!current) return
      const items = categories.flatMap((c) => c.items).filter((i) => i.is_available && i.item_id !== itemId)
      setMenu({ order_item_id: orderItemId, items })
    })
    return () => {
      current = false
    }
  }, [restaurantId, itemId, orderItemId])

  if (!choice) return null
  const items = menu?.order_item_id === orderItemId ? menu.items : null

  return (
    <BottomSheet
      open
      onClose={onClose}
      icon={ArrowLeftRight}
      title="Choose another item"
      description={`Instead of ${choice.item.item_name} ×${choice.item.quantity}, from ${choice.store.name}. Same quantity: ${choice.item.quantity}.`}
    >
      {!items && <p className="text-small text-sonic-muted">Loading the menu…</p>}
      {items?.length === 0 && <p className="text-small text-sonic-muted">This store has nothing else available right now.</p>}
      {items?.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((menuItem) => (
            <li key={menuItem.item_id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(menuItem)}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-sonic-border bg-white px-4 py-2 text-left transition hover:border-sonic-blue hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue disabled:opacity-60"
              >
                <span className="min-w-0 text-body">
                  {menuItem.name}
                  {menuItem.variant_name && <span className="text-sonic-muted"> · {menuItem.variant_name}</span>}
                </span>
                <span className="shrink-0 font-display text-small font-semibold">
                  {formatMoney(menuItem.price * choice.item.quantity)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-small text-red-700">
          <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      <Button variant="secondary" fullWidth className="mt-4" onClick={onClose}>
        Back
      </Button>
    </BottomSheet>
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
