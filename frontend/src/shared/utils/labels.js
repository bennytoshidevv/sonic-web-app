// Display names for ERD enum values.

// payments.payment_method (cod is the default)
// Why a customer cancels (the dropdown on their order). "Other reason" asks them to write it.
export const OTHER_REASON = 'Other reason'
export const CUSTOMER_CANCEL_REASONS = [
  'I changed my mind',
  'I ordered by mistake',
  'I want to change my order or address',
  'It is taking too long',
  'An item I wanted is not available',
  OTHER_REASON,
]

export const PAYMENT_METHOD_LABELS = {
  cod: 'Cash on Delivery',
  gcash: 'GCash',
  maya: 'Maya',
  qr_ph: 'QR Ph',
  card: 'Credit/Debit card',
}

// customer_orders.order_status, in the order they happen (cancelled can happen while pending)
export const ORDER_STEPS = ['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'on_the_way', 'delivered']

export const ORDER_STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for Pickup',
  picked_up: 'Picked Up',
  on_the_way: 'On the Way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

// One short sentence about what is happening now (there is no ETA in the ERD)
export const ORDER_STATUS_MESSAGES = {
  pending: 'Waiting for the store to confirm your order.',
  confirmed: 'The store confirmed your order.',
  preparing: 'The store is preparing your food.',
  ready_for_pickup: 'Your food is ready. Waiting for the rider to pick it up.',
  picked_up: 'Your rider picked up your order.',
  on_the_way: 'Your rider is on the way to you.',
  delivered: 'Your order was delivered.',
  cancelled: 'This order was cancelled.',
}

// The rider's one main action for each order status (DESIGN.md: "Picked Up", "On the Way", "Delivered")
export const RIDER_NEXT_ACTION = {
  ready_for_pickup: { label: 'Picked up', done: 'Marked as picked up' },
  picked_up: { label: 'On the way', done: 'Marked as on the way' },
  on_the_way: { label: 'Delivered', done: 'Delivered! Earning added to your shift' },
}

// How Sonic handles a store or an order (restaurants.fulfillment_type, order.fulfillment_type)
export const FULFILLMENT_LABELS = { to_buy: 'To buy', to_pickup: 'To pickup' }

// Statuses before pickup in which a to-buy order is being bought by the rider (no store prepares it for Sonic)
const BUYING_STATUSES = ['confirmed', 'preparing', 'ready_for_pickup']
const BOUGHT_ACTION = { label: 'Bought and picked up', done: 'Marked as bought and picked up' }

// The rider's main action for an order. A to-buy order goes straight from confirmed to picked up:
// the rider orders and pays at the store, so nobody marks it "ready" first. Returns null when there is none.
export function riderNextAction(order) {
  if (order.fulfillment_type === 'to_buy' && BUYING_STATUSES.includes(order.order_status)) return BOUGHT_ACTION
  return RIDER_NEXT_ACTION[order.order_status] ?? null
}

// The status sentence for an order. After a to-buy order is confirmed, the rider is buying it at the store.
export function orderStatusMessage(order) {
  if (order.fulfillment_type === 'to_buy' && BUYING_STATUSES.includes(order.order_status)) return 'Your rider is buying your order.'
  return ORDER_STATUS_MESSAGES[order.order_status]
}
