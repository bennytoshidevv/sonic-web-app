import { Clock, MessageCircle, ShoppingBag } from 'lucide-react'
import { FULFILLMENT_LABELS } from '@shared/utils/labels'

// How Sonic handles an order (order.fulfillment_type, calculated by the API):
//   To buy    – the rider buys at the store; a rider is auto-assigned when the order is confirmed
//   To pickup – the operator sends the order to the store by Messenger, then assigns a rider
// plus "Waiting for rider" when a confirmed to-buy order found no free rider yet (order.waiting_for_rider).
export default function FulfillmentBadge({ order }) {
  const toBuy = order.fulfillment_type === 'to_buy'
  const Icon = toBuy ? ShoppingBag : MessageCircle
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-semibold ${
          toBuy ? 'bg-sonic-blue-50 text-sonic-blue' : 'bg-sonic-violet/10 text-sonic-violet'
        }`}
      >
        <Icon className="size-3" aria-hidden="true" />
        {FULFILLMENT_LABELS[order.fulfillment_type]}
      </span>
      {order.waiting_for_rider && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-caption font-semibold text-amber-700">
          <Clock className="size-3" aria-hidden="true" />
          Waiting for rider
        </span>
      )}
    </span>
  )
}
