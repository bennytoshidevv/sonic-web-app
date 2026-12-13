import { Ban, Plus, UtensilsCrossed } from 'lucide-react'
import { formatMoney } from '@shared/utils/format'
import { dishSummary } from '@shared/utils/menu'

// Menu item card (food-app style): photo on top, then name, short description, and the price with a round "+" button.
// The restaurant page shows these in a grid that fits as many cards as the screen allows (2 on phones, more on
// wider screens), so the page only scrolls up and down. Every card in a row has the
// same height, and the price row always sits at the bottom, so the prices line up.
// Sold-out items are grayed with a red badge. `canOrder` is false when the restaurant is closed.
// A dish with sizes (sizes = its items, from menuCards()) shows the dish name, "from" the cheapest price and
// "N sizes". quantity = all its sizes (and choices) in the cart together.
// Tapping the card (photo, name, description) calls onOpen: the item sheet with the whole description, sizes and
// choices (flavor, drink type, sides, add-ons). Without onOpen the tap does the same as +. The + calls onAdd.
export default function MenuItemCard({ item: single, sizes, quantity, canOrder, onAdd, onOpen }) {
  const summary = sizes ? dishSummary(sizes) : null
  const item = sizes
    ? { name: sizes[0].variant_group, price: summary.price, photo_url: summary.photo_url, description: summary.description, is_available: !summary.soldOut }
    : single
  const soldOut = !item.is_available
  const disabled = soldOut || !canOrder
  // "Sugar level, Drink type, Add-ons": the choices this item has (sizes: the first size's)
  const groups = (sizes ? sizes[0] : single).option_groups ?? []
  const choices = groups.map((g) => g.name).join(', ')

  return (
    <article className={`flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-card ${soldOut ? 'opacity-65' : ''}`}>
      {/* The tappable part: photo, name, description. flex-1 makes it fill the card, so the price row below always
          sits at the bottom and the prices of a row line up. */}
      <button
        type="button"
        onClick={onOpen ?? onAdd}
        aria-label={`See ${item.name}`}
        className="flex flex-1 flex-col text-left transition hover:bg-sonic-bg/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sonic-blue"
      >
        {/* Photo (or a placeholder until staff add one), with the sold-out / in-cart badges on top of it.
            overflow-hidden keeps the frame exactly 4:3: without it a square photo pushes the frame into a square. */}
        <span className={`relative block aspect-4/3 w-full overflow-hidden bg-sonic-blue-50 ${soldOut ? 'grayscale' : ''}`}>
          {item.photo_url ? (
            <img src={item.photo_url} alt={item.name} loading="lazy" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center">
              <UtensilsCrossed className="size-8 text-sonic-blue/30" aria-hidden="true" />
            </span>
          )}
          {soldOut && (
            <span className="absolute top-2 left-2 rounded-full bg-red-600 px-2 py-0.5 text-caption font-semibold text-white">Sold out</span>
          )}
          {quantity > 0 && (
            <span className="absolute top-2 right-2 rounded-full bg-sonic-blue px-2 py-0.5 text-caption font-semibold text-white shadow-card">
              {quantity} in cart
            </span>
          )}
        </span>

        <span className="flex w-full flex-col gap-1 px-3 pt-3 md:px-4 md:pt-4">
          <span className="line-clamp-2 font-display text-small font-semibold text-sonic-ink md:text-base">{item.name}</span>
          {item.description && <span className="line-clamp-2 text-caption text-sonic-muted md:text-small">{item.description}</span>}
          {sizes && (
            <span className="text-caption font-medium text-sonic-muted">
              {sizes.length} sizes: {sizes.map((s) => s.variant_name).join(', ')}
            </span>
          )}
          {choices && <span className="line-clamp-1 text-caption font-medium text-sonic-blue">Choose: {choices}</span>}
        </span>
      </button>

      <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-3 md:px-4 md:pb-4">
        <span className={`font-display text-base font-bold md:text-h3 ${soldOut ? 'text-sonic-muted' : 'text-sonic-blue'}`}>
          {sizes && <span className="block text-caption font-medium text-sonic-muted">from</span>}
          {formatMoney(item.price)}
        </span>
        <button
          type="button"
          onClick={onAdd}
          disabled={disabled}
          aria-label={soldOut ? `${item.name} is sold out` : sizes || groups.length ? `Choose for ${item.name}` : `Add ${item.name}`}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sonic-blue text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue active:scale-90 disabled:cursor-not-allowed disabled:bg-sonic-border disabled:text-sonic-muted disabled:shadow-none"
        >
          {soldOut ? <Ban className="size-5" aria-hidden="true" /> : <Plus className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </article>
  )
}
