import { Link } from 'react-router-dom'
import { ArrowRight, UtensilsCrossed } from 'lucide-react'
import { useCart } from '@customer/context/CartContext'
import { cartItemCount, cartSubtotal } from '@shared/utils/calc'
import { formatMoney } from '@shared/utils/format'

const PREVIEW_COUNT = 3 // photos shown on the bar; the rest is "+N"

// Small photos of what is in the cart (newest first, overlapping), so the customer sees what they added.
// An item without a photo (or added before photos were kept in the cart) shows a fork-and-knife icon.
function CartPreview({ lines }) {
  const newest = [...lines].reverse()
  const shown = newest.slice(0, PREVIEW_COUNT)
  const more = newest.length - shown.length
  return (
    <span className="flex items-center" aria-hidden="true">
      {shown.map((line, index) => (
        <span
          key={line.item_id}
          className={`flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-sonic-blue ring-2 ring-sonic-blue ${index > 0 ? '-ml-3' : ''}`}
          style={{ zIndex: PREVIEW_COUNT - index }}
        >
          {line.photo_url ? (
            <img src={line.photo_url} alt="" className="size-full object-cover" />
          ) : (
            <UtensilsCrossed className="size-4" />
          )}
        </span>
      ))}
      {more > 0 && (
        <span className="-ml-3 flex size-10 shrink-0 items-center justify-center rounded-xl bg-sonic-blue-dark font-display text-small font-bold ring-2 ring-sonic-blue">
          +{more}
        </span>
      )}
    </span>
  )
}

// Sonic-blue cart bar. Hidden while the cart is empty. Shows photos of the items added (CartPreview), the count,
// the subtotal and "View cart".
// Default: floats at the bottom of the screen on phone/tablet (hidden on desktop).
// inline:  a normal block, used in the desktop sidebar of the restaurant menu.
export default function CartBar({ inline = false }) {
  const { lines } = useCart()
  if (lines.length === 0) return null

  const count = cartItemCount(lines)

  const bar = (
    <Link
      to="/customer/cart"
      aria-label={`View cart: ${count === 1 ? '1 item' : `${count} items`}, ${formatMoney(cartSubtotal(lines))}`}
      className="pointer-events-auto mx-auto flex h-16 max-w-xl items-center justify-between gap-3 rounded-full bg-sonic-blue py-2 pr-4 pl-2.5 text-white shadow-[0_4px_16px_rgba(24,60,240,0.35)] transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue active:scale-[0.99]"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <CartPreview lines={lines} />
        <span className="flex flex-col leading-tight">
          <span className="font-display text-small font-bold">{count === 1 ? '1 item' : `${count} items`}</span>
          <span className="text-caption text-sonic-blue-50">{formatMoney(cartSubtotal(lines))}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 font-display text-small font-semibold">
        View cart
        <ArrowRight className="size-4" aria-hidden="true" />
      </span>
    </Link>
  )

  if (inline) return bar

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
      {bar}
    </div>
  )
}
