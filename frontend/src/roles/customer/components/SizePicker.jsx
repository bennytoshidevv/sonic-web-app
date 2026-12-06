import { useState } from 'react'
import { Check, Plus } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import { formatMoney } from '@shared/utils/format'

// "Choose a size": opens when the customer taps + on a dish with sizes (e.g. Americano 16oz / 22oz).
// Each size is its own menu item, so the chosen one goes into the cart like any other item ("Americano (16oz)").
//   dish:     { dish, sizes: [items] } from menuCards(), or null (closed)
//   quantityOf(item_id): how many of a size are already in the cart
//   onAdd(item): adds the chosen size
export default function SizePicker({ dish, quantityOf, onAdd, onClose }) {
  return (
    <BottomSheet open={Boolean(dish)} onClose={onClose} title={dish?.dish ?? ''} description="Choose a size">
      {/* key: a new dish starts with its own first available size picked */}
      {dish && <SizeList key={dish.key} dish={dish} quantityOf={quantityOf} onAdd={onAdd} onClose={onClose} />}
    </BottomSheet>
  )
}

function SizeList({ dish, quantityOf, onAdd, onClose }) {
  const [chosenId, setChosenId] = useState(() => dish.sizes.find((s) => s.is_available)?.item_id ?? null)
  const chosen = dish.sizes.find((s) => s.item_id === chosenId)

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={`Sizes of ${dish.dish}`} className="flex flex-col gap-2">
        {dish.sizes.map((size) => {
          const selected = size.item_id === chosenId
          const inCart = quantityOf(size.item_id)
          return (
            <label
              key={size.item_id}
              className={`flex min-h-14 items-center gap-3 rounded-xl p-3 transition ${
                !size.is_available
                  ? 'cursor-not-allowed bg-sonic-bg opacity-60'
                  : selected
                    ? 'cursor-pointer bg-sonic-blue-50 ring-1 ring-sonic-blue'
                    : 'cursor-pointer bg-sonic-bg hover:bg-sonic-blue-50/60'
              }`}
            >
              <input
                type="radio"
                name="size"
                checked={selected}
                disabled={!size.is_available}
                onChange={() => setChosenId(size.item_id)}
                className="size-4 accent-sonic-blue"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-display font-semibold text-sonic-ink">{size.variant_name}</span>
                {!size.is_available && <span className="block text-caption font-semibold text-red-600">Sold out</span>}
                {size.is_available && inCart > 0 && (
                  <span className="flex items-center gap-1 text-caption font-medium text-sonic-blue">
                    <Check className="size-3.5" aria-hidden="true" />
                    {inCart} in cart
                  </span>
                )}
              </span>
              <span className={`font-display font-bold ${size.is_available ? 'text-sonic-blue' : 'text-sonic-muted'}`}>
                {formatMoney(size.price)}
              </span>
            </label>
          )
        })}
      </div>
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button
          fullWidth
          disabled={!chosen}
          onClick={() => {
            onAdd(chosen)
            onClose()
          }}
        >
          <Plus className="size-5" aria-hidden="true" />
          {chosen ? `Add ${chosen.variant_name} · ${formatMoney(chosen.price)}` : 'Every size is sold out'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
