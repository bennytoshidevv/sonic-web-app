import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Minus, Plus, UtensilsCrossed, X } from 'lucide-react'
import Button from '@shared/components/Button'
import { formatMoney } from '@shared/utils/format'
import { groupRule, missingGroups } from '@shared/utils/menu'

const MAX_QUANTITY = 99

// The item popup: opens when the customer taps a menu card (or + on an item that has sizes or choices).
// The main part is the food itself: a big photo, the name, the price and its whole description ("About this food").
// Below it, only when the item has them: the sizes (one dish, e.g. Americano 16oz / 22oz) and the choices (flavor, drink
// type, sides, add-ons: radio buttons for "pick 1", checkboxes for "pick up to N"). The bar at the bottom stays in view:
// quantity and "Add to cart · ₱…" (item price + the choices' extra prices, × quantity). Required groups come first.
// A bottom sheet on phones, a centered box from tablet up; Escape or tapping outside closes it.
//   card:     { key, item } or { key, dish, sizes } from menuCards(), or null (closed)
//   canOrder: false when the restaurant is closed (the popup only shows the details)
//   onAdd(item, options, quantity): options = [{ option_id, group_name, option_name, extra_price }]
export default function ItemSheet({ card, canOrder, quantityOf, onAdd, onClose }) {
  useEffect(() => {
    if (!card) return
    function handleKey(e) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [card, onClose])

  if (!card) return null
  // Drawn into <body> (like BottomSheet), so the top bar's blur can't squeeze it
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-sonic-ink/50 md:items-center md:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-card md:rounded-xl"
      >
        {/* key: each card starts with its own first size, no choices and quantity 1 */}
        <ItemDetails key={card.key} card={card} canOrder={canOrder} quantityOf={quantityOf} onAdd={onAdd} onClose={onClose} />
      </div>
    </div>,
    document.body,
  )
}

function ItemDetails({ card, canOrder, quantityOf, onAdd, onClose }) {
  const sizes = card.sizes ?? [card.item]
  const [itemId, setItemId] = useState(() => (sizes.find((s) => s.is_available) ?? sizes[0]).item_id)
  const [picked, setPicked] = useState([]) // chosen option ids
  const [quantity, setQuantity] = useState(1)

  const item = sizes.find((s) => s.item_id === itemId)
  const groups = item.option_groups ?? []
  const missing = missingGroups(groups, picked)
  const chosenOptions = groups.flatMap((group) =>
    group.options
      .filter((o) => picked.includes(o.option_id))
      .map((o) => ({ option_id: o.option_id, group_name: group.name, option_name: o.name, extra_price: Number(o.extra_price) })),
  )
  const unitPrice = Number(item.price) + chosenOptions.reduce((sum, o) => sum + o.extra_price, 0)
  const photo = item.photo_url || sizes.find((s) => s.photo_url)?.photo_url
  const description = item.description || sizes.find((s) => s.description)?.description

  // Another size has its own choices: start them over
  function chooseSize(id) {
    setItemId(id)
    setPicked([])
  }

  // Pick 1: the new choice replaces the old one. Pick up to N: on / off (no more once N are picked).
  function toggle(group, optionId) {
    const inGroup = group.options.map((o) => o.option_id)
    if (group.max_choices === 1) {
      setPicked((ids) => [...ids.filter((id) => !inGroup.includes(id)), optionId])
    } else {
      setPicked((ids) => (ids.includes(optionId) ? ids.filter((id) => id !== optionId) : [...ids, optionId]))
    }
  }

  let buttonText = `Add to cart · ${formatMoney(unitPrice * quantity)}`
  if (!item.is_available) buttonText = 'Sold out'
  else if (missing.length > 0) buttonText = `Choose ${missing[0].name.toLowerCase()}`
  const name = card.sizes ? card.dish : item.name
  const inCart = sizes.reduce((sum, s) => sum + quantityOf(s.item_id), 0)

  return (
    <>
      {/* Everything but the bottom bar scrolls */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={`relative aspect-video w-full bg-sonic-blue-50 ${item.is_available ? '' : 'grayscale'}`}>
          {photo ? (
            <img src={photo} alt={name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <UtensilsCrossed className="size-12 text-sonic-blue/30" aria-hidden="true" />
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-full bg-white text-sonic-ink shadow-card transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          {!item.is_available && (
            <span className="absolute top-3 left-3 rounded-full bg-red-600 px-3 py-1 text-small font-semibold text-white">Sold out</span>
          )}
        </div>

        <div className="flex flex-col gap-5 p-5 md:p-6">
          <div>
            <h2 id="item-title" className="font-display text-h2 font-bold text-sonic-ink">
              {name}
            </h2>
            <p className="mt-1 font-display text-h3 font-bold text-sonic-blue">
              {card.sizes && <span className="mr-1 text-small font-medium text-sonic-muted">{item.variant_name}</span>}
              {formatMoney(item.price)}
            </p>
            {inCart > 0 && (
              <p className="mt-1 flex items-center gap-1 text-caption font-medium text-sonic-blue">
                <Check className="size-3.5" aria-hidden="true" />
                {inCart} in your cart
              </p>
            )}
          </div>

          {/* The description: the main thing customers read before they order */}
          <section aria-labelledby="item-about" className="rounded-xl bg-sonic-bg p-4">
            <h3 id="item-about" className="font-display text-small font-semibold tracking-wide text-sonic-muted uppercase">
              About this food
            </h3>
            {description ? (
              <p className="mt-2 text-body leading-relaxed whitespace-pre-line text-sonic-ink">{description}</p>
            ) : (
              <p className="mt-2 text-body text-sonic-muted">The store has not added a description yet.</p>
            )}
          </section>

          {card.sizes && (
            <ChoiceGroup title="Size" rule="Required · Pick 1">
              {sizes.map((size) => (
                <Choice
                  key={size.item_id}
                  type="radio"
                  name="size"
                  label={size.variant_name}
                  price={formatMoney(size.price)}
                  checked={size.item_id === itemId}
                  soldOut={!size.is_available}
                  onChange={() => chooseSize(size.item_id)}
                />
              ))}
            </ChoiceGroup>
          )}

          {groups.map((group) => {
            const count = group.options.filter((o) => picked.includes(o.option_id)).length
            return (
              <ChoiceGroup key={group.group_id} title={group.name} rule={groupRule(group)} done={count >= group.min_choices && group.min_choices > 0}>
                {group.options.map((option) => {
                  const checked = picked.includes(option.option_id)
                  const full = group.max_choices > 1 && count >= group.max_choices && !checked
                  return (
                    <Choice
                      key={option.option_id}
                      type={group.max_choices === 1 ? 'radio' : 'checkbox'}
                      name={`group-${group.group_id}`}
                      label={option.name}
                      price={Number(option.extra_price) > 0 ? `+${formatMoney(option.extra_price)}` : 'Free'}
                      checked={checked}
                      soldOut={!option.is_available}
                      disabled={full}
                      onChange={() => toggle(group, option.option_id)}
                    />
                  )
                })}
              </ChoiceGroup>
            )
          })}
        </div>
      </div>

      {/* Bottom bar: always in view */}
      <div className="border-t border-sonic-border bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
        {canOrder ? (
          <div className="flex items-center gap-3">
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-sonic-bg p-1">
              <StepButton label="One less" disabled={quantity <= 1} onClick={() => setQuantity((q) => q - 1)}>
                <Minus className="size-4" aria-hidden="true" />
              </StepButton>
              <span className="w-7 text-center font-display font-bold" aria-live="polite">
                {quantity}
              </span>
              <StepButton label="One more" disabled={quantity >= MAX_QUANTITY} onClick={() => setQuantity((q) => q + 1)}>
                <Plus className="size-4" aria-hidden="true" />
              </StepButton>
            </div>
            <Button
              fullWidth
              disabled={!item.is_available || missing.length > 0}
              onClick={() => {
                onAdd(item, chosenOptions, quantity)
                onClose()
              }}
            >
              {buttonText}
            </Button>
          </div>
        ) : (
          <p className="text-center text-small font-medium text-sonic-muted">This restaurant is closed right now. You can look, but not order yet.</p>
        )}
      </div>
    </>
  )
}

// One group of choices: its name, its rule ("Required · Pick 1") and the choices
function ChoiceGroup({ title, rule, done = false, children }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 flex w-full items-baseline justify-between gap-2">
        <span className="font-display font-semibold text-sonic-ink">{title}</span>
        <span className={`text-caption font-medium ${done ? 'text-green-700' : 'text-sonic-muted'}`}>{rule}</span>
      </legend>
      {children}
    </fieldset>
  )
}

function Choice({ type, name, label, price, checked, soldOut, disabled = false, onChange }) {
  const off = soldOut || disabled
  return (
    <label
      className={`flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 transition ${
        off ? 'cursor-not-allowed bg-sonic-bg opacity-60' : checked ? 'cursor-pointer bg-sonic-blue-50 ring-1 ring-sonic-blue' : 'cursor-pointer bg-sonic-bg hover:bg-sonic-blue-50/60'
      }`}
    >
      <input type={type} name={name} checked={checked} disabled={off} onChange={onChange} className="size-4 accent-sonic-blue" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-sonic-ink">{label}</span>
        {soldOut && <span className="block text-caption font-semibold text-red-600">Sold out</span>}
      </span>
      <span className={`text-small font-semibold ${off ? 'text-sonic-muted' : 'text-sonic-blue'}`}>{price}</span>
    </label>
  )
}

function StepButton({ label, disabled, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-full bg-white text-sonic-ink shadow-card transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}
