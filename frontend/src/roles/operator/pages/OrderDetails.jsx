import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Banknote, Bike, CheckCircle2, Clock, Copy, ExternalLink, Flag, History, MapPin, MessageSquareText, Paintbrush, Phone, Printer, Receipt, StickyNote, Store, Undo2, UserPlus, Wallet, XCircle, Zap } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import EmptyState from '@shared/components/EmptyState'
import StatusBadge from '@shared/components/StatusBadge'
import RiderLocationLink from '@shared/components/RiderLocationLink'
import Toast from '@shared/components/Toast'
import UnavailableItems, { ItemChangeList } from '@shared/components/UnavailableItems'
import { STAFF_NEXT_STATUS, advanceOrderByStaff, getOrderForStaff, getRidersOverview, markItemUnavailable, rejectOrderByStaff, resolveItemByStaff, setDeliveryFee, undoOrderByStaff } from '@api'
import { errorText } from '@shared/utils/errors'
import { isValidReason } from '@shared/utils/validate'
import { minutesBetween, orderExtraStoreFees, orderItemsSubtotal, orderTotal } from '@shared/utils/calc'
import { formatDate, formatMoney, formatPhoneNumber, formatTimestampTime, mapsLink, orderReceiver } from '@shared/utils/format'
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '@shared/utils/labels'
import AssignRiderSheet from '@operator/components/AssignRiderSheet'
import FulfillmentBadge from '@operator/components/FulfillmentBadge'
import SendToStore from '@operator/components/SendToStore'
import { useStaffPaths } from '@operator/hooks/useStaffPaths'
import { lineName, optionsText } from '@shared/utils/menu'
import PageSkeleton from '@shared/components/Skeleton'

// Button text for the operator's next step
const NEXT_LABELS = { confirmed: 'Confirm order', preparing: 'Mark preparing', ready_for_pickup: 'Mark ready for pickup' }
const REJECTABLE = ['pending', 'confirmed', 'preparing', 'ready_for_pickup']
const ASSIGNABLE = ['confirmed', 'preparing', 'ready_for_pickup']
// Steps staff can step back after a misclick (the API's STAFF_UNDO_STATUS). Confirmed is not one: confirming may
// already have assigned a rider. Delivered: only until the customer confirms they received it.
const UNDOABLE = ['preparing', 'ready_for_pickup', 'delivered']

// Reasons the operator can pick when rejecting (saved in customer_orders.cancellation_reason)
const REJECT_REASONS = [
  'Out of delivery coverage or barangay not reachable',
  'Store closed or items unavailable',
  'Customer could not be contacted',
  'Bad weather or dispatch suspended',
  'Other reason',
]

export default function OrderDetails() {
  const orderId = Number(useParams().orderId)
  const paths = useStaffPaths()

  const [entry, setEntry] = useState(undefined) // undefined = loading, null = not found
  const [riders, setRiders] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [now, setNow] = useState(null)
  const [busy, setBusy] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [feeInput, setFeeInput] = useState('') // delivery fee typed for an unlisted barangay
  const [feeError, setFeeError] = useState('')
  const [rejectError, setRejectError] = useState('')
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)

  useEffect(() => {
    Promise.all([getOrderForStaff(orderId), getRidersOverview()]).then(([order, riderList]) => {
      setEntry(order)
      setRiders(riderList)
      setNow(new Date().toISOString())
    })
  }, [orderId, refreshKey])

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  if (entry === undefined) return <PageSkeleton variant="details" label="Loading order…" />
  if (entry === null) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState icon={Receipt} title="Order not found" text="Check the order number and try again.">
          <Link to={paths.liveOrders} className="font-semibold text-sonic-blue hover:underline">
            Back to live orders
          </Link>
        </EmptyState>
      </div>
    )
  }

  const { order, stores, payment, customer, history, assignments, currentAssignment } = entry
  const status = order.order_status
  const toBuy = order.fulfillment_type === 'to_buy'
  // A to-buy order: staff only confirm it; the rider buys the food and moves it on from there.
  const next = toBuy && status !== 'pending' ? null : STAFF_NEXT_STATUS[status]
  // A to-pickup order can be marked preparing only after every to-pickup store was sent the order.
  const unsentStores = stores.filter((s) => s.fulfillment_type === 'to_pickup' && !s.sent_to_store_at)
  const mustSendFirst = next === 'preparing' && unsentStores.length > 0
  // The store didn't have an item: the order waits for the customer's choice (or staff's, after calling them)
  const waitingForCustomer = Boolean(order.waiting_for_customer) && REJECTABLE.includes(status)
  const canReportItems = REJECTABLE.includes(status)
  // The customer typed a barangay that is not on the price list: staff set the fee before confirming.
  const feeEditable = order.unlisted_area && status === 'pending'
  const mustSetFee = order.unlisted_area && !order.fee_set_at && status === 'pending'
  // Shown as "Auto-assigned to ..." when the system picked the current rider (history remark from the API)
  const autoAssigned =
    currentAssignment && history.some((h) => h.remarks === `Rider auto-assigned: ${currentAssignment.rider_name}`)
  const subtotal = orderItemsSubtotal(stores.flatMap((s) => s.items))
  const extraFees = orderExtraStoreFees(stores)
  const total = orderTotal(subtotal, order.base_delivery_fee, extraFees)
  const itemCount = stores.flatMap((s) => s.items).reduce((sum, i) => sum + i.quantity, 0)
  const minutesAgo = minutesBetween(order.placed_at, now)
  const canUndo = UNDOABLE.includes(status) && !(status === 'delivered' && order.received_at)

  function showToast(message) {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2800)
  }

  function reload() {
    setRefreshKey(refreshKey + 1)
  }

  async function handleNext() {
    setBusy(true)
    const result = await advanceOrderByStaff(order.order_id)
    setBusy(false)
    const confirmedText = toBuy && next === 'confirmed' ? 'Order confirmed. A free rider is assigned automatically.' : `Order marked as ${ORDER_STATUS_LABELS[next].toLowerCase()}`
    showToast(result.error ? errorText(result, result.message || 'This order cannot be updated right now.') : confirmedText)
    reload()
  }

  async function handleSetFee(e) {
    e.preventDefault()
    const fee = Number(feeInput)
    if (feeInput === '' || !(fee >= 0)) {
      setFeeError('Enter the delivery fee, e.g. 60.')
      return
    }
    setBusy(true)
    const result = await setDeliveryFee(order.order_id, Math.round(fee * 100) / 100)
    setBusy(false)
    if (result.error) {
      setFeeError(errorText(result, result.message || 'The fee can only be set while the order is pending.'))
      return
    }
    setFeeInput('')
    setFeeError('')
    showToast(`Delivery fee set to ${formatMoney(result.order.base_delivery_fee)}. The customer was told.`)
    reload()
  }

  async function handleUndo() {
    if (
      status === 'delivered' &&
      !window.confirm("Undo 'Delivered'? The order goes back to 'On the way', a COD payment is unpaid again, and the rider's pay for it is removed until they deliver it.")
    ) {
      return
    }
    setBusy(true)
    const result = await undoOrderByStaff(order.order_id)
    setBusy(false)
    const messages = {
      already_received: 'The customer already confirmed they received it, so it stays delivered.',
      shift_closed: "The rider's shift has ended, so this delivery is already in their settlement.",
    }
    showToast(
      result.error
        ? (messages[result.error] ?? errorText(result, 'This step can no longer be undone.'))
        : `Undone. Back to "${ORDER_STATUS_LABELS[result.order.order_status]}"`,
    )
    reload()
  }

  function openReject() {
    setReason('')
    setNote('')
    setRejectError('')
    setRejecting(true)
  }

  // The store said (on Messenger or to the rider) that an item is not available: the customer is told and chooses
  async function handleItemUnavailable(item) {
    if (!window.confirm(`Mark ${lineName(item)} ×${item.quantity} as not available? The customer is told and chooses: continue without it, another item, or cancel.`)) return
    setBusy(true)
    const result = await markItemUnavailable(order.order_id, item.order_item_id)
    setBusy(false)
    const messages = {
      payment_required: 'Wait for the online payment first (or reject the order).',
      already_reported: 'This item is already marked not available.',
      not_allowed: 'The order was already picked up: items can no longer change.',
    }
    showToast(result.error ? (messages[result.error] ?? errorText(result, result.message)) : 'Marked not available. The customer was told.')
    reload()
  }

  async function handleReject() {
    if (!reason) {
      setRejectError('Please choose a reason.')
      return
    }
    if (reason === 'Other reason' && !isValidReason(note)) {
      setRejectError('Please write the reason for the customer in words (at least 5 characters).')
      return
    }
    const fullReason = note.trim() ? (reason === 'Other reason' ? note.trim() : `${reason}: ${note.trim()}`) : reason
    setBusy(true)
    const result = await rejectOrderByStaff(order.order_id, fullReason)
    setBusy(false)
    if (result.error) {
      setRejectError(
        result.error === 'invalid_reason'
          ? 'Please write the reason for the customer in words (at least 5 characters).'
          : errorText(result, 'This order can no longer be rejected.'),
      )
      return
    }
    setRejecting(false)
    showToast('Order rejected. The customer sees the reason on their tracking page.')
    reload()
  }

  async function copySummary() {
    const lines = [
      `Order #${order.order_number} (${ORDER_STATUS_LABELS[status]})`,
      `${customer.full_name} · ${formatPhoneNumber(customer.contact_number)}`,
      ...(order.receiver_name ? [`Receiver: ${order.receiver_name} · ${formatPhoneNumber(order.receiver_contact)}`] : []),
      `${order.dropoff_street}, ${order.dropoff_barangay}, ${order.dropoff_city}`,
      ...stores.flatMap((s) => [`${s.name}:`, ...s.items.map((i) => `  ${i.quantity}× ${lineName(i)}`)]),
      `Total: ${formatMoney(total)} (${PAYMENT_METHOD_LABELS[payment?.payment_method] || '—'})`,
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      showToast('Order summary copied')
    } catch {
      showToast('Could not copy the summary')
    }
  }

  const card = 'rounded-xl bg-white p-4 shadow-card md:p-5'

  return (
    <div className="flex flex-col gap-5">
      {/* Breadcrumb + tools */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={paths.liveOrders} className="flex min-h-11 items-center gap-1.5 text-small font-semibold text-sonic-muted hover:text-sonic-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Live orders / #{order.order_number}
        </Link>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={copySummary}>
            <Copy className="size-4" aria-hidden="true" />
            Copy summary
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>

      {/* Order header + actions */}
      <section className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-h2 font-bold">#{order.order_number}</h1>
            <StatusBadge status={status} />
            <FulfillmentBadge order={order} />
            {stores.length > 1 && (
              <span className="rounded-full bg-sonic-violet/10 px-2.5 py-0.5 text-caption font-semibold text-sonic-violet">Multi-store ({stores.length})</span>
            )}
          </div>
          <p className="mt-1 text-small text-sonic-muted">
            Placed {formatDate(order.placed_at)} at {formatTimestampTime(order.placed_at)}
            {status === 'pending' && ` · ${minutesAgo} min ago`} · Drop-off: {order.dropoff_barangay}, {order.dropoff_city}
          </p>
          {status === 'delivered' && (
            <p className={`mt-2 flex items-center gap-1.5 text-small font-medium ${order.received_at ? 'text-green-700' : 'text-amber-700'}`}>
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              {order.received_at
                ? `The customer confirmed they received it at ${formatTimestampTime(order.received_at)}`
                : 'The customer has not confirmed they received it yet'}
            </p>
          )}
          {status === 'cancelled' && order.cancellation_reason && (
            <p className="mt-2 flex items-center gap-1.5 text-small font-medium text-red-600">
              <XCircle className="size-4 shrink-0" aria-hidden="true" />
              Cancelled: {order.cancellation_reason}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {next && (
            <Button
              onClick={handleNext}
              disabled={busy || mustSendFirst || mustSetFee || waitingForCustomer}
              title={
                waitingForCustomer
                  ? 'An item is not available: wait for the customer to choose'
                  : mustSendFirst
                    ? 'Send the order to every store first'
                    : mustSetFee
                      ? 'Set the delivery fee first'
                      : undefined
              }
            >
              <CheckCircle2 className="size-5" aria-hidden="true" />
              {NEXT_LABELS[next]}
            </Button>
          )}
          {waitingForCustomer && next && (
            <p className="w-full text-small text-sonic-muted">An item is not available: the customer chooses first (below).</p>
          )}
          {mustSetFee && <p className="w-full text-small text-sonic-muted">Set the delivery fee first (below).</p>}
          {mustSendFirst && (
            <p className="w-full text-small text-sonic-muted">Send the order to {unsentStores.map((s) => s.name).join(' and ')} first.</p>
          )}
          {toBuy && ASSIGNABLE.includes(status) && (
            <p className="w-full text-small text-sonic-muted">To buy: the rider buys the food at the store and moves the order forward.</p>
          )}
          {REJECTABLE.includes(status) && (
            <Button variant="danger-outline" onClick={openReject}>
              <XCircle className="size-5" aria-hidden="true" />
              Reject order
            </Button>
          )}
          {canUndo && (
            <Button variant="secondary" onClick={handleUndo} disabled={busy}>
              <Undo2 className="size-5" aria-hidden="true" />
              Undo "{ORDER_STATUS_LABELS[status]}"
            </Button>
          )}
          {!next && !REJECTABLE.includes(status) && status !== 'cancelled' && status !== 'delivered' && (
            <p className="text-small text-sonic-muted">The rider updates the order from here.</p>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[1fr_380px] xl:items-start">
        {/* ---- Left: stores, money, history ---- */}
        <div className="flex flex-col gap-5">
          {waitingForCustomer && (
            <div className="print:hidden">
              <UnavailableItems
                stores={stores}
                asStaff
                customerPhone={customer.contact_number}
                onChoose={(orderItemId, action, replacement) => resolveItemByStaff(order.order_id, orderItemId, action, replacement)}
                onCancel={openReject}
                onDone={reload}
              />
            </div>
          )}
          {feeEditable && (
            <section aria-labelledby="fee-title" className={`${card} flex flex-col gap-3 ring-1 ring-amber-500/40 print:hidden`}>
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 id="fee-title" className="font-display text-h3 font-semibold">
                    Delivery fee to {order.dropoff_barangay}, {order.dropoff_city}
                  </h2>
                  <p className="text-small text-sonic-muted">
                    The customer typed this barangay: it is not on the price list. Set the fee before confirming (cash on
                    delivery). If Sonic doesn't deliver there, reject the order instead.
                  </p>
                  {order.fee_set_at && (
                    <p className="mt-1 text-small font-semibold text-green-700">
                      Set: {formatMoney(order.base_delivery_fee)}. You can change it until you confirm.
                    </p>
                  )}
                </div>
              </div>
              <form onSubmit={handleSetFee} noValidate className="flex flex-wrap items-start gap-2">
                <div className="min-w-40 flex-1">
                  <Input
                    label="Delivery fee"
                    id="delivery_fee"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    prefix="₱"
                    placeholder="e.g. 60"
                    value={feeInput}
                    onChange={(e) => {
                      setFeeInput(e.target.value)
                      setFeeError('')
                    }}
                    error={feeError}
                  />
                </div>
                <Button type="submit" disabled={busy} className="mt-7">
                  {order.fee_set_at ? 'Change fee' : 'Set fee'}
                </Button>
              </form>
            </section>
          )}
          {order.fulfillment_type === 'to_pickup' && ASSIGNABLE.includes(status) && (
            <SendToStore orderId={order.order_id} refreshKey={refreshKey} onSent={reload} showToast={showToast} />
          )}
          {stores.map((store) => (
            <section key={store.restaurant_id} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sonic-blue-50 text-sonic-blue">
                    <Store className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold">{store.name}</h2>
                    <p className="text-small text-sonic-muted">{store.address}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${store.is_primary ? 'bg-sonic-blue-50 text-sonic-blue' : 'bg-sonic-violet/10 text-sonic-violet'}`}
                >
                  {store.is_primary ? 'Main store' : `Extra store +${formatMoney(store.extra_store_fee)}`}
                </span>
              </div>
              <table className="mt-3 w-full text-small">
                <tbody className="divide-y divide-sonic-border">
                  {store.items.map((item) => (
                    <tr key={item.order_item_id}>
                      <td className="py-2 pr-2 font-semibold">{item.quantity}×</td>
                      <td className="py-2">
                        {item.item_name}
                        {item.options?.length > 0 && <span className="block text-caption text-sonic-ink">{optionsText(item.options)}</span>}
                        {item.unavailable_at && status !== 'cancelled' && (
                          <span className="ml-1.5 inline-block rounded-full bg-red-50 px-2 py-0.5 text-caption font-semibold whitespace-nowrap text-red-700">Not available</span>
                        )}
                      </td>
                      <td className="py-2 text-right text-sonic-muted">{formatMoney(item.unit_price)} each</td>
                      <td className="py-2 pl-3 text-right font-display font-semibold">{formatMoney(orderItemsSubtotal([item]))}</td>
                      {canReportItems && (
                        <td className="py-2 pl-3 text-right print:hidden">
                          {!item.unavailable_at && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleItemUnavailable(item)}
                              className="min-h-9 rounded-full border border-red-600 px-3 text-caption font-semibold text-red-600 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-sonic-blue disabled:opacity-60"
                            >
                              Not available
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-sonic-border pt-2 text-small">
                {store.contact_number ? (
                  <a href={`tel:${store.contact_number}`} className="flex items-center gap-1.5 text-sonic-blue hover:underline">
                    <Phone className="size-4" aria-hidden="true" />
                    Store: {formatPhoneNumber(store.contact_number)}
                  </a>
                ) : (
                  <span />
                )}
                <span className="font-semibold">Subtotal: {formatMoney(orderItemsSubtotal(store.items))}</span>
              </div>
            </section>
          ))}

          {entry.item_changes?.length > 0 && (
            <section className={card}>
              <ItemChangeList changes={entry.item_changes} />
            </section>
          )}

          <section aria-labelledby="money-title" className={card}>
            <h2 id="money-title" className="flex items-center gap-2 font-display text-base font-bold">
              <Banknote className="size-5 text-sonic-blue" aria-hidden="true" />
              Money breakdown
            </h2>
            <dl className="mt-3 flex flex-col gap-2 text-small">
              <div className="flex justify-between gap-3">
                <dt className="text-sonic-muted">Items subtotal ({itemCount} items)</dt>
                <dd>{formatMoney(subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-sonic-muted">Delivery fee ({order.dropoff_barangay})</dt>
                <dd>{mustSetFee ? 'Not set yet' : formatMoney(order.base_delivery_fee)}</dd>
              </div>
              {extraFees > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sonic-muted">Extra-store fee ({stores.length - 1} extra)</dt>
                  <dd>{formatMoney(extraFees)}</dd>
                </div>
              )}
              <div className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-sonic-blue-50 px-3 py-2">
                <dt className="font-display font-semibold">Total</dt>
                <dd className="font-display text-h3 font-bold text-sonic-blue">{formatMoney(total)}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="trail-title" className={card}>
            <h2 id="trail-title" className="flex items-center gap-2 font-display text-base font-bold">
              <History className="size-5 text-sonic-blue" aria-hidden="true" />
              Status history
            </h2>
            <ol className="mt-3 flex flex-col">
              {[...history].reverse().map((h, index, list) => (
                <li key={h.history_id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className={`mt-1 size-3 shrink-0 rounded-full ${index === 0 ? 'bg-sonic-blue' : 'bg-sonic-sky'}`} />
                    {index < list.length - 1 && <span className="w-0.5 flex-1 bg-sonic-border" />}
                  </div>
                  <div className="min-w-0 flex-1 pb-4">
                    <p className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-small font-semibold">{ORDER_STATUS_LABELS[h.status]}</span>
                      <span className="text-caption text-sonic-muted">
                        {formatDate(h.changed_at)} · {formatTimestampTime(h.changed_at)}
                      </span>
                    </p>
                    <p className="text-caption text-sonic-muted">By {h.changed_by_name}</p>
                    {h.remarks && <p className="text-small">“{h.remarks}”</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* ---- Right: customer, payment, rider ---- */}
        <div className="flex flex-col gap-5 xl:sticky xl:top-24">
          <section aria-labelledby="customer-title" className={card}>
            <h2 id="customer-title" className="font-display text-base font-bold">
              Customer
            </h2>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{customer.full_name}</p>
                <p className="text-small text-sonic-muted">
                  {formatPhoneNumber(customer.contact_number)} · {customer.order_count} {customer.order_count === 1 ? 'order' : 'orders'}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <a
                  href={`sms:${customer.contact_number}`}
                  aria-label={`Text ${customer.full_name}`}
                  className="flex size-10 items-center justify-center rounded-full bg-sonic-blue-50 text-sonic-blue transition hover:bg-sonic-blue hover:text-white"
                >
                  <MessageSquareText className="size-4" aria-hidden="true" />
                </a>
                <a
                  href={`tel:${customer.contact_number}`}
                  aria-label={`Call ${customer.full_name}`}
                  className="flex size-10 items-center justify-center rounded-full bg-sonic-blue-50 text-sonic-blue transition hover:bg-sonic-blue hover:text-white"
                >
                  <Phone className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
            {orderReceiver(order, customer).someoneElse && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-sonic-violet/10 p-3">
                <div className="min-w-0">
                  <p className="text-caption font-semibold text-sonic-violet">Receiver (someone else)</p>
                  <p className="font-semibold">{order.receiver_name}</p>
                  <p className="text-small text-sonic-muted">{formatPhoneNumber(order.receiver_contact)}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <a
                    href={`sms:${order.receiver_contact}`}
                    aria-label={`Text ${order.receiver_name}`}
                    className="flex size-10 items-center justify-center rounded-full bg-white text-sonic-blue transition hover:bg-sonic-blue hover:text-white"
                  >
                    <MessageSquareText className="size-4" aria-hidden="true" />
                  </a>
                  <a
                    href={`tel:${order.receiver_contact}`}
                    aria-label={`Call ${order.receiver_name}`}
                    className="flex size-10 items-center justify-center rounded-full bg-white text-sonic-blue transition hover:bg-sonic-blue hover:text-white"
                  >
                    <Phone className="size-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}
            <p className="mt-3 flex items-start gap-2 text-small">
              <MapPin className="mt-0.5 size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
              {order.dropoff_street}, {order.dropoff_barangay}, {order.dropoff_city}
            </p>
            {order.dropoff_landmark && (
              <p className="mt-1 flex items-start gap-2 text-small text-sonic-muted">
                <Flag className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Nearest landmark: {order.dropoff_landmark}
              </p>
            )}
            {order.dropoff_house_description && (
              <p className="mt-1 flex items-start gap-2 text-small text-sonic-muted">
                <Paintbrush className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                House: {order.dropoff_house_description}
              </p>
            )}
            {mapsLink(order.dropoff_latitude, order.dropoff_longitude) && (
                  <a
                    href={mapsLink(order.dropoff_latitude, order.dropoff_longitude)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-small font-semibold text-sonic-blue hover:underline"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Pinned location: view on map
                  </a>
                )}
            {order.order_notes && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-sonic-bolt/20 p-3 text-small">
                <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden="true" />“{order.order_notes}”
              </p>
            )}
          </section>

          <section aria-labelledby="payment-title" className={card}>
            <div className="flex items-center justify-between gap-2">
              <h2 id="payment-title" className="font-display text-base font-bold">
                Payment
              </h2>
              {payment && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${
                    payment.payment_status === 'paid' ? 'bg-green-600/10 text-green-700' : 'bg-amber-500/15 text-amber-700'
                  }`}
                >
                  {payment.payment_status === 'paid' ? 'Paid' : payment.payment_method === 'cod' ? 'To collect' : payment.payment_status}
                </span>
              )}
            </div>
            {payment ? (
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-small">
                  {payment.payment_method === 'cod' ? (
                    <Banknote className="size-5 text-green-600" aria-hidden="true" />
                  ) : (
                    <Wallet className="size-5 text-sonic-blue" aria-hidden="true" />
                  )}
                  <span>
                    <span className="block font-semibold">{PAYMENT_METHOD_LABELS[payment.payment_method]}</span>
                    <span className="block text-caption text-sonic-muted">
                      {payment.payment_method === 'cod' ? 'Rider collects the cash' : `Reference: ${payment.provider_reference_id || 'waiting for PayMongo'}`}
                    </span>
                  </span>
                </span>
                <span className="font-display text-h3 font-bold">{formatMoney(payment.amount)}</span>
              </div>
            ) : (
              <p className="mt-2 text-small text-sonic-muted">No payment recorded.</p>
            )}
          </section>

          <section aria-labelledby="rider-title" className={card}>
            <h2 id="rider-title" className="flex items-center gap-2 font-display text-base font-bold">
              <Bike className="size-5 text-sonic-blue" aria-hidden="true" />
              Rider
            </h2>
            {currentAssignment ? (
              <div className="mt-3 rounded-lg bg-sonic-bg p-3">
                {autoAssigned && (
                  <p className="mb-1 flex items-center gap-1 text-caption font-semibold text-sonic-blue">
                    <Zap className="size-3.5" aria-hidden="true" />
                    Auto-assigned
                  </p>
                )}
                <p className="font-semibold">{autoAssigned ? `Auto-assigned to ${currentAssignment.rider_name}` : currentAssignment.rider_name}</p>
                <p className="text-caption text-sonic-muted">
                  Assigned {formatTimestampTime(currentAssignment.assigned_at)} ·{' '}
                  {currentAssignment.response_status === 'pending' ? 'Waiting for the rider to accept' : 'Accepted'}
                </p>
              </div>
            ) : order.waiting_for_rider ? (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-small font-medium text-amber-700">
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Waiting for rider: no rider is free right now. The next rider who becomes free gets it, or assign one now.
              </p>
            ) : (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-amber-500/10 p-3 text-small font-medium text-amber-700">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                {status === 'pending'
                  ? toBuy
                    ? 'Confirm the order: a free rider is assigned automatically.'
                    : 'Confirm the order, then assign a rider.'
                  : ['delivered', 'cancelled'].includes(status)
                    ? 'No rider on this order now.'
                    : 'No rider assigned yet.'}
              </p>
            )}
            {/* Picked up / on the way: where the rider's phone was last (opens Google Maps), or "waiting" until it sends one */}
            {['picked_up', 'on_the_way'].includes(status) && (
              <div className="mt-3 print:hidden">
                <RiderLocationLink location={entry.rider_location} />
              </div>
            )}
            {ASSIGNABLE.includes(status) && (
              <Button fullWidth size="sm" className="mt-3 print:hidden" onClick={() => setAssigning(true)}>
                <UserPlus className="size-4" aria-hidden="true" />
                {currentAssignment ? 'Reassign rider' : 'Assign rider'}
              </Button>
            )}
            {assignments.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1 border-t border-sonic-border pt-3 text-caption text-sonic-muted">
                {assignments.map((a) => (
                  <li key={a.assignment_id} className="flex justify-between gap-2">
                    <span>
                      {a.rider_name} · {formatTimestampTime(a.assigned_at)}
                    </span>
                    <span>{a.end_reason ? a.end_reason : a.response_status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {assigning && (
        <AssignRiderSheet
          entry={entry}
          riders={riders}
          onClose={() => setAssigning(false)}
          onAssigned={(name) => {
            setAssigning(false)
            showToast(`Sent to ${name}. Waiting for the rider to accept.`)
            reload()
          }}
        />
      )}

      <BottomSheet
        open={rejecting}
        onClose={() => setRejecting(false)}
        icon={XCircle}
        title={`Reject order #${order.order_number}?`}
        description="The customer sees this reason on their order tracking page."
      >
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-body font-medium">
              Reason<span className="ml-0.5 text-red-600">*</span>
            </legend>
            {REJECT_REASONS.map((r) => (
              <label key={r} className={`flex cursor-pointer items-center gap-3 rounded-lg p-3 text-small ${reason === r ? 'bg-sonic-blue-50 ring-1 ring-sonic-blue' : 'bg-sonic-bg'}`}>
                <input
                  type="radio"
                  name="reject_reason"
                  checked={reason === r}
                  onChange={() => {
                    setReason(r)
                    setRejectError('')
                  }}
                  className="size-4 accent-sonic-blue"
                />
                {r}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="reject_note" className="text-body font-medium">
              Note for the customer {reason !== 'Other reason' && <span className="text-sonic-muted">(optional)</span>}
            </label>
            <textarea
              id="reject_note"
              rows={2}
              maxLength={200}
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
                setRejectError('')
              }}
              placeholder="e.g. Bridge repair on the way to Purok 3 until 2:00 PM."
              className="w-full resize-none rounded-xl border border-sonic-border p-3 text-base outline-none focus:border-sonic-blue focus:ring-3 focus:ring-sonic-blue/25 md:text-body"
            />
          </div>
          {rejectError && (
            <p role="alert" className="flex items-center gap-1.5 text-small font-medium text-red-600">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              {rejectError}
            </p>
          )}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button variant="danger" fullWidth disabled={busy} onClick={handleReject}>
              Reject order
            </Button>
            <Button variant="secondary" fullWidth onClick={() => setRejecting(false)}>
              Keep order
            </Button>
          </div>
        </div>
      </BottomSheet>

      <Toast message={toast} />
    </div>
  )
}
