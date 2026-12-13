import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Banknote, Loader2, Bike, ExternalLink, MapPin, MessageSquareText, PackageCheck, Phone, ReceiptText, RefreshCw, Star, StickyNote, Store, Wallet, XCircle, Zap } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import ContactSonic from '@customer/components/ContactSonic'
import Button from '@shared/components/Button'
import EmptyState from '@shared/components/EmptyState'
import OrderStepper from '@customer/components/OrderStepper'
import StatusBadge from '@shared/components/StatusBadge'
import RiderLocationLink from '@shared/components/RiderLocationLink'
import UnavailableItems, { ItemChangeList } from '@shared/components/UnavailableItems'
import Select from '@shared/components/Select'
import { RefundCard, RefundDoneSheet } from '@customer/components/RefundStatus'
import { useRefundDone } from '@customer/hooks/useRefundDone'
import { useAuth } from '@shared/auth/AuthContext'
import { cancelOrder, checkOnlinePayment, confirmOrderReceived, getOrderDetails, reportNotReceived, resolveUnavailableItem, startOnlinePayment } from '@api'
import { errorText } from '@shared/utils/errors'
import { CANCEL_WINDOW_MINUTES, cancelDeadline, orderExtraStoreFees, orderItemsSubtotal, orderTotal } from '@shared/utils/calc'
import { formatDate, formatMoney, formatTimestampTime, mapsLink } from '@shared/utils/format'
import { CUSTOMER_CANCEL_REASONS, OTHER_REASON, PAYMENT_METHOD_LABELS, orderStatusMessage } from '@shared/utils/labels'
import { isValidReason } from '@shared/utils/validate'
import { optionsText } from '@shared/utils/menu'
import PageSkeleton from '@shared/components/Skeleton'

// "09181234567" → "0918 123 4567"
function formatPhone(number) {
  return number.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3')
}

export default function OrderTracking() {
  const navigate = useNavigate()
  const orderId = Number(useParams().orderId)
  const { user } = useAuth()

  const [data, setData] = useState(null) // { order, stores, history, item_changes, payment, rider }
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0) // +1 reloads the order
  const [lastUpdated, setLastUpdated] = useState(null)

  // Checkout passes a message here when the payment page could not be opened.
  const location = useLocation()
  const [payError, setPayError] = useState(location.state?.payError || '')
  // PayMongo sends the customer back here with ?payment=done after paying. Only a hint: we still ask the API.
  const backFromPayment = new URLSearchParams(location.search).get('payment') === 'done'
  const [paying, setPaying] = useState(false)

  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('') // one of CUSTOMER_CANCEL_REASONS
  const [cancelOther, setCancelOther] = useState('') // written when "Other reason" is chosen
  const [cancelError, setCancelError] = useState('')
  const [cancelling, setCancelling] = useState(false)

  // "Did you get your order?" after the rider marks it delivered
  const [receiving, setReceiving] = useState('') // 'yes' | 'no' while saving
  const [receiveError, setReceiveError] = useState('')
  const [reported, setReported] = useState(false) // "Not yet" was sent

  useEffect(() => {
    getOrderDetails(orderId).then((result) => {
      setData(result)
      setLastUpdated(new Date().toISOString())
      setLoading(false)
      setRefreshing(false)
    })
  }, [orderId, user.user_id, refreshKey])

  // While the rider is on the way, reload the order every 30 s (quietly), so the status and
  // "See rider's location" stay fresh without pressing Refresh.
  const riderMoving = ['picked_up', 'on_the_way'].includes(data?.order.order_status)
  // Also while an item waits for the customer's choice: staff may choose for them after calling.
  const waitingNow = Boolean(data?.order.waiting_for_customer)
  // And while a refund is on its way, so "Refund complete" shows without pressing Refresh.
  const refundWaiting = Boolean(data?.refunds?.some((r) => r.refund_status === 'pending'))
  useEffect(() => {
    if (!riderMoving && !waitingNow && !refundWaiting) return
    const timer = setInterval(() => setRefreshKey((key) => key + 1), 30 * 1000)
    return () => clearInterval(timer)
  }, [riderMoving, waitingNow, refundWaiting])

  // "Your refund is complete" popup: once per refund, the first time the page sees it done (also right when it
  // finishes while the page is open). The notification bell tells them too; this is the feedback on the page itself.
  const [refundDone, closeRefundDone] = useRefundDone(data?.refunds)

  // "Is it paid?" An unpaid online order asks the API (which asks PayMongo) once when the page opens. Right after
  // coming back from PayMongo it asks up to 6 times, 3 s apart, while PayMongo finishes. So "Pay now" only shows for
  // an order that is really unpaid, not for one paid a moment ago whose confirmation is still on its way.
  const [checks, setChecks] = useState(0) // how many times we asked
  const maxChecks = backFromPayment ? 6 : 1
  const needsCheck =
    data?.payment != null &&
    data.payment.payment_method !== 'cod' &&
    data.payment.payment_status === 'pending' &&
    data.order.order_status !== 'cancelled'
  useEffect(() => {
    if (!needsCheck || checks >= maxChecks) return
    const timer = setTimeout(
      async () => {
        const result = await checkOnlinePayment(orderId)
        setChecks((n) => n + 1)
        if (result.payment_status === 'paid') setRefreshKey((key) => key + 1)
      },
      checks === 0 ? 0 : 3000,
    )
    return () => clearTimeout(timer)
  }, [needsCheck, checks, maxChecks, orderId])
  const checkingPayment = needsCheck && checks < maxChecks

  // Cancel window: a pending order can be cancelled only within 10 minutes of placing it (cancelDeadline() in calc.js,
  // the API checks the same rule). `now` ticks every 15 s while the window is open, so "X min left" counts down and
  // the Cancel button goes away by itself when the time is up.
  const [now, setNow] = useState(() => Date.now())
  const deadline = data ? cancelDeadline(data.order.placed_at).getTime() : 0
  const inCancelTime = now < deadline
  const pendingNow = data?.order.order_status === 'pending'
  useEffect(() => {
    if (!pendingNow || !inCancelTime) return
    const timer = setInterval(() => setNow(Date.now()), 15 * 1000)
    return () => clearInterval(timer)
  }, [pendingNow, inCancelTime])

  function refresh() {
    setRefreshing(true)
    setRefreshKey(refreshKey + 1)
  }

  if (loading) return <PageSkeleton variant="details" label="Loading your order…" />

  if (!data) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState icon={ReceiptText} title="Order not found" text="We could not find this order in your account.">
          <Button onClick={() => navigate('/customer')}>Back to restaurants</Button>
        </EmptyState>
      </div>
    )
  }

  const { order, stores, history, payment, rider } = data
  const status = order.order_status
  const isCancelled = status === 'cancelled'
  // Rejected by Sonic (not cancelled by the customer): the cancel step in the history was made by someone else (staff).
  const cancelStep = isCancelled ? history.findLast((h) => h.status === 'cancelled') : null
  const rejectedBySonic = Boolean(cancelStep) && cancelStep.changed_by !== order.customer_id
  const waitingForReceipt = status === 'delivered' && !order.received_at
  // The store didn't have an item: the order waits for the customer's choice, who may also cancel it (until pickup)
  const waitingForMe = Boolean(order.waiting_for_customer) && !isCancelled
  const canCancel = (status === 'pending' && inCancelTime) || waitingForMe
  const minutesLeft = Math.max(1, Math.ceil((deadline - now) / 60000))

  // Totals from the frozen order data (calc.js)
  const allItems = stores.flatMap((store) => store.items)
  const subtotal = orderItemsSubtotal(allItems)
  const extraFees = orderExtraStoreFees(stores)
  const total = orderTotal(subtotal, order.base_delivery_fee, extraFees)
  // A barangay that is not on the price list: Sonic sets the delivery fee before confirming (fee_set_at).
  const feePending = order.unlisted_area && !order.fee_set_at

  const lastChange = history[history.length - 1]
  const storeNames = stores.map((s) => s.name).join(' & ')

  const methodName = PAYMENT_METHOD_LABELS[payment?.payment_method] ?? 'account'
  const canPayOnline = !isCancelled && payment && payment.payment_method !== 'cod' && payment.payment_status === 'pending'

  // What the payment row says
  let paymentText = ''
  if (payment) {
    if (payment.payment_status === 'paid') paymentText = 'Paid'
    else if (isCancelled) paymentText = 'Not charged'
    else if (feePending) paymentText = 'Cash on delivery, once Sonic sets the fee'
    else if (payment.payment_method === 'cod') paymentText = `Pay ${formatMoney(total)} to the rider`
    else paymentText = 'Waiting for payment'
  }

  async function handlePay() {
    setPayError('')
    setPaying(true)
    const result = await startOnlinePayment(order.order_id)
    setPaying(false)
    if (result.checkout_url) {
      window.location.assign(result.checkout_url)
      return
    }
    // Already paid, or cancelled meanwhile: show the order as it is now.
    if (result.error !== 'already_paid') setPayError(errorText(result, result.message))
    if (result.error === 'already_paid' || result.error === 'not_payable') refresh()
  }

  async function handleCancel(e) {
    e.preventDefault()
    if (!cancelReason) {
      setCancelError('Please choose a reason.')
      return
    }
    const reason = cancelReason === OTHER_REASON ? cancelOther.trim() : cancelReason
    if (cancelReason === OTHER_REASON && !isValidReason(reason)) {
      setCancelError('Please write your reason in words (at least 5 characters).')
      return
    }
    setCancelling(true)
    const result = await cancelOrder(order.order_id, reason)
    setCancelling(false)
    if (result.error) {
      const text = {
        reason_required: 'Please choose a reason.',
        invalid_reason: 'Please write your reason in words (at least 5 characters).',
        cancel_time_over: `Sorry, orders can be cancelled only within ${CANCEL_WINDOW_MINUTES} minutes of placing them. Need help? Call Sonic.`,
      }[result.error]
      setCancelError(text ?? errorText(result, 'This order can no longer be cancelled: the store already confirmed it.'))
      if (result.error === 'not_cancellable' || result.error === 'cancel_time_over') refresh()
      return
    }
    setCancelOpen(false)
    refresh()
  }

  async function handleReceived() {
    setReceiveError('')
    setReceiving('yes')
    const result = await confirmOrderReceived(order.order_id)
    setReceiving('')
    if (result.error) {
      setReceiveError(errorText(result, 'This order is no longer marked delivered. Press Refresh.'))
      return
    }
    refresh()
  }

  async function handleNotReceived() {
    setReceiveError('')
    setReceiving('no')
    const result = await reportNotReceived(order.order_id)
    setReceiving('')
    if (result.error) {
      setReceiveError(errorText(result, 'This order changed meanwhile. Press Refresh.'))
      return
    }
    setReported(true)
  }

  function openCancel() {
    // "Cancel the whole order" while an item is missing: that is most likely the reason
    setCancelReason(waitingForMe ? 'An item I wanted is not available' : '')
    setCancelOther('')
    setCancelError('')
    setCancelOpen(true)
  }

  const cardClass = 'rounded-xl bg-white p-4 shadow-card md:p-6'

  return (
    <div>
      {/* Page header */}
      <div className="mb-4 flex items-center gap-1">
        <Link
          to="/customer/orders"
          aria-label="Back to my orders"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-sonic-ink transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
        >
          <ArrowLeft className="size-6" />
        </Link>
        <h1 className="font-display text-h2 font-bold">Track order</h1>
      </div>

      {/* Desktop: progress on the left, details on the right. Phone/tablet: stacked. */}
      <div className="lg:grid lg:grid-cols-[1fr_400px] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-4">
          {/* Delivered / cancelled banner */}
          {status === 'delivered' && (
            <div role="status" className="flex items-center gap-3 rounded-xl bg-green-600 p-4 text-white shadow-card">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sonic-bolt">
                <Zap className="size-5 fill-sonic-ink text-sonic-ink" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-h3 font-bold">Order delivered!</p>
                <p className="text-small text-white/90">
                  {order.received_at
                    ? `Received ${formatTimestampTime(order.received_at)}. Enjoy your meal from ${storeNames}.`
                    : `Your rider marked it delivered ${formatTimestampTime(lastChange?.changed_at)}.`}
                </p>
              </div>
            </div>
          )}
          {/* The rider's "Delivered" may be a misclick: the customer confirms or reports it */}
          {waitingForReceipt && (
            <section aria-labelledby="receipt-title" className={`${cardClass} flex flex-col gap-3`}>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sonic-blue-50">
                  <PackageCheck className="size-5 text-sonic-blue" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 id="receipt-title" className="font-display text-h3 font-semibold">
                    Did you get your order?
                  </h2>
                  <p className="text-small text-sonic-muted">
                    Let us know, so we can fix it right away if it was marked delivered by mistake.
                  </p>
                </div>
              </div>
              {reported && (
                <p role="status" className="rounded-lg bg-sonic-blue-50 px-3 py-2 text-small text-sonic-ink">
                  We told your rider and the Sonic team. They will check it and update your order.
                </p>
              )}
              {receiveError && (
                <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-small text-red-700">
                  <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
                  {receiveError}
                </p>
              )}
              <div className="flex flex-col gap-2 md:flex-row">
                <Button fullWidth disabled={Boolean(receiving)} onClick={handleReceived}>
                  <PackageCheck className="size-5" aria-hidden="true" />
                  {receiving === 'yes' ? 'Saving…' : 'Yes, I got it'}
                </Button>
                {!reported && (
                  <Button variant="secondary" fullWidth disabled={Boolean(receiving)} onClick={handleNotReceived}>
                    {receiving === 'no' ? 'Sending…' : 'Not yet'}
                  </Button>
                )}
              </div>
            </section>
          )}
          {waitingForMe && (
            <UnavailableItems
              stores={stores}
              onChoose={(orderItemId, action, replacement) => resolveUnavailableItem(order.order_id, orderItemId, action, replacement)}
              onCancel={openCancel}
              onDone={refresh}
            />
          )}
          {feePending && !isCancelled && (
            <div role="status" className="flex items-start gap-3 rounded-xl bg-sonic-blue-50 p-4 text-sonic-ink shadow-card">
              <Bike className="mt-0.5 size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-display text-base font-semibold">Waiting for your delivery fee</p>
                <p className="text-small text-sonic-muted">
                  {order.dropoff_barangay} is not on our price list yet. Sonic will tell you the delivery fee before confirming
                  your order. You can still cancel while it is pending.
                </p>
              </div>
            </div>
          )}
          {isCancelled && (
            <div role="status" className="flex items-start gap-3 rounded-xl bg-red-50 p-4 text-red-700 shadow-card">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-display text-h3 font-bold text-red-600">{rejectedBySonic ? 'Sonic cancelled this order' : 'Order cancelled'}</p>
                {order.cancellation_reason && <p className="mt-0.5 text-small">Reason: {order.cancellation_reason}</p>}
                {rejectedBySonic && <p className="mt-1 text-small">For questions or concerns, contact us below.</p>}
              </div>
            </div>
          )}
          {/* Money going back after paying online: "please wait" with where it is now, then "Refund complete" */}
          {data.refunds?.map((refund) => (
            <RefundCard key={refund.refund_id} refund={refund} method={methodName} />
          ))}
          {rejectedBySonic && (
            <ContactSonic
              orderNumber={order.order_number}
              title="Questions about this cancellation?"
              text="Message our Facebook page or call / text us. Mention your order number."
            />
          )}

          {/* Order number + status */}
          <section className={cardClass}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-small text-sonic-muted">Order number</p>
                <h2 className="truncate font-display text-h3 font-bold tracking-tight">{order.order_number}</h2>
                <p className="text-small text-sonic-muted">
                  Placed {formatDate(order.placed_at)} · {formatTimestampTime(order.placed_at)}
                </p>
              </div>
              <StatusBadge status={status} />
            </div>
            {/* Picked up / on the way: where the rider's phone was last (opens Google Maps), at the top so it is easy
                to find. Before the rider's phone has sent a point it says it is waiting, so the customer knows it exists. */}
            {riderMoving && (
              <div className="mt-3">
                <RiderLocationLink location={data.rider_location} />
              </div>
            )}
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-sonic-border pt-3">
              <p className="text-small text-sonic-muted">Last updated {formatTimestampTime(lastUpdated)}</p>
              <button
                type="button"
                onClick={refresh}
                disabled={refreshing}
                className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue disabled:opacity-60"
              >
                <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </button>
            </div>
          </section>

          {/* Progress stepper */}
          <section aria-labelledby="progress-title" className={cardClass}>
            <h2 id="progress-title" className="font-display text-h3 font-semibold">
              Order progress
            </h2>
            <p className="mt-1 mb-4 text-small text-sonic-muted">
              {orderStatusMessage(order) /* to buy, after confirming: "Your rider is buying your order." */}
              {!isCancelled && lastChange && ` (${formatTimestampTime(lastChange.changed_at)})`}
            </p>
            <OrderStepper status={status} history={history} />
          </section>

          {/* Rider */}
          {rider && !isCancelled && (
            <section aria-labelledby="rider-title" className={`${cardClass} flex flex-col gap-3`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sonic-blue-50">
                    <Bike className="size-6 text-sonic-blue" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-caption text-sonic-muted">Your rider</p>
                    <h2 id="rider-title" className="truncate font-display text-base font-semibold">
                      {rider.full_name}
                    </h2>
                    <p className="truncate text-small text-sonic-muted">
                      {rider.vehicle_type}
                      {rider.plate_number && ` · ${rider.plate_number}`}
                    </p>
                    <p className="text-small text-sonic-ink">{formatPhone(rider.contact_number)}</p>
                  </div>
                </div>
                {status !== 'delivered' && (
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    <a
                      href={`sms:${rider.contact_number}`}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-sonic-blue bg-white px-4 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
                    >
                      <MessageSquareText className="size-4" aria-hidden="true" />
                      Text
                    </a>
                    <a
                      href={`tel:${rider.contact_number}`}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-sonic-blue px-4 font-display text-small font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
                    >
                      <Phone className="size-4 fill-white" aria-hidden="true" />
                      Call
                    </a>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-4 lg:sticky lg:top-24 lg:mt-0">
          {/* Delivery address + notes (snapshots saved with the order) */}
          <section className={`${cardClass} flex flex-col gap-3`}>
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sonic-blue-50">
                <MapPin className="size-5 fill-sonic-blue text-sonic-blue-50" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-small text-sonic-muted">Delivery address</p>
                <p className="font-display text-small font-semibold">
                  {order.dropoff_street}, {order.dropoff_barangay}, {order.dropoff_city}
                </p>
                {order.dropoff_landmark && <p className="text-small text-sonic-muted">Near {order.dropoff_landmark}</p>}
                {order.dropoff_house_description && <p className="text-small text-sonic-muted">House: {order.dropoff_house_description}</p>}
                {order.receiver_name && (
                  <p className="text-small text-sonic-muted">
                    Receiver: <span className="font-semibold text-sonic-ink">{order.receiver_name}</span> · {order.receiver_contact}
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
              </div>
            </div>
            {order.order_notes && (
              <div className="flex items-start gap-2 rounded-lg bg-sonic-bg p-3">
                <StickyNote className="mt-0.5 size-4 shrink-0 text-sonic-muted" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-caption text-sonic-muted">Order notes</p>
                  <p className="text-small text-sonic-ink">“{order.order_notes}”</p>
                </div>
              </div>
            )}
          </section>

          {/* Items by store + totals + payment */}
          <section aria-labelledby="summary-title" className={`${cardClass} flex flex-col gap-3`}>
            <h2 id="summary-title" className="font-display text-h3 font-semibold">
              Order summary
            </h2>

            {stores.map((store) => (
              <div key={store.restaurant_id} className="flex flex-col gap-2 rounded-lg bg-sonic-bg p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-sonic-blue">
                    <Store className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate font-display text-small font-semibold">{store.name}</span>
                  </span>
                  <span className="shrink-0 text-caption text-sonic-muted">{store.is_primary ? 'Main store' : 'Extra store'}</span>
                </div>
                <ul className="flex flex-col gap-1">
                  {store.items.map((item) => (
                    <li key={item.order_item_id} className="flex justify-between gap-3 text-body">
                      <span className="min-w-0">
                        {item.item_name} <span className="text-sonic-muted">×{item.quantity}</span>
                        {item.options?.length > 0 && <span className="block text-caption text-sonic-muted">{optionsText(item.options)}</span>}
                        {item.unavailable_at && !isCancelled && (
                          <span className="ml-1.5 inline-block rounded-full bg-red-50 px-2 py-0.5 text-caption font-semibold whitespace-nowrap text-red-700">Not available</span>
                        )}
                      </span>
                      <span className="shrink-0 font-display text-small font-semibold">
                        {formatMoney(orderItemsSubtotal([item]))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <ItemChangeList changes={data.item_changes} forCustomer />

            <dl className="flex flex-col gap-1.5 text-small">
              <div className="flex justify-between gap-3">
                <dt className="text-sonic-muted">Items subtotal</dt>
                <dd>{formatMoney(subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-sonic-muted">Delivery fee ({order.dropoff_barangay})</dt>
                <dd>{feePending ? 'To be confirmed' : formatMoney(order.base_delivery_fee)}</dd>
              </div>
              {extraFees > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sonic-muted">Extra-store fee</dt>
                  <dd>{formatMoney(extraFees)}</dd>
                </div>
              )}
              <div className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-sonic-blue-50 px-3 py-2">
                <dt className="font-display text-base font-semibold text-sonic-ink">Total</dt>
                <dd className="font-display text-h3 font-bold text-sonic-blue">
                  {formatMoney(total)}
                  {feePending && <span className="text-small font-semibold"> + fee</span>}
                </dd>
              </div>
            </dl>

            {payment && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-sonic-bg px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-small font-semibold text-sonic-ink">
                  {payment.payment_method === 'cod' ? (
                    <Banknote className="size-4 text-green-600" aria-hidden="true" />
                  ) : (
                    <Wallet className="size-4 text-sonic-blue" aria-hidden="true" />
                  )}
                  {PAYMENT_METHOD_LABELS[payment.payment_method]}
                </span>
                <span
                  className={`text-right text-small ${payment.payment_status === 'paid' ? 'font-semibold text-green-700' : 'text-sonic-ink'}`}
                >
                  {paymentText}
                </span>
              </div>
            )}

          </section>

          {/* Just paid on PayMongo: confirming, instead of a "Pay now" that looks like it wasn't paid */}
          {canPayOnline && checkingPayment && (
            <p role="status" className="flex items-center justify-center gap-2 rounded-xl bg-sonic-blue-50 px-4 py-3 text-small font-semibold text-sonic-blue">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {backFromPayment ? 'Confirming your payment…' : 'Checking your payment…'}
            </p>
          )}
          {/* Really unpaid (the PayMongo page was closed, or the payment failed): open it again */}
          {canPayOnline && !checkingPayment && (
            <div className="flex flex-col gap-2">
              {payError && (
                <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-small text-red-700">
                  <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
                  {payError}
                </p>
              )}
              <Button fullWidth disabled={paying} onClick={handlePay}>
                <Wallet className="size-5" aria-hidden="true" />
                {paying ? 'Opening payment…' : `Pay now · ${formatMoney(payment.amount)}`}
              </Button>
              <p className="text-center text-caption text-sonic-muted">
                {backFromPayment
                  ? 'We haven’t received your payment yet. If you paid, it shows here within a few minutes; if not, press Pay now.'
                  : 'The store confirms your order after payment.'}
              </p>
            </div>
          )}

          {/* Actions: cancel while pending (or while an item waits for the customer's choice), rate once received */}
          {/* While an item waits, the card above has "Cancel the whole order" */}
          {canCancel && !waitingForMe && (
            <div className="flex flex-col gap-1.5">
              <Button variant="danger" fullWidth onClick={openCancel}>
                <XCircle className="size-5" aria-hidden="true" />
                Cancel order
              </Button>
              <p className="text-center text-caption text-sonic-muted">
                You can cancel until {formatTimestampTime(deadline)} ({minutesLeft} min left).
              </p>
            </div>
          )}
          {/* Pending but the 10 minutes are over: say why there is no Cancel button */}
          {status === 'pending' && !inCancelTime && !waitingForMe && (
            <p className="rounded-lg bg-sonic-bg px-3 py-2 text-center text-small text-sonic-muted">
              Orders can be cancelled only within {CANCEL_WINDOW_MINUTES} minutes of placing them. Need to change something?
              Call or text Sonic below.
            </p>
          )}
          {status === 'delivered' && order.received_at && (
            <Button fullWidth onClick={() => navigate(`/customer/orders/${order.order_id}/rate`)}>
              <Star className="size-5 fill-sonic-bolt text-sonic-bolt" aria-hidden="true" />
              Rate your order
            </Button>
          )}

          {/* Sonic's hotline: for problems that are not about the rider (wrong item, late order, payment) */}
          {!rejectedBySonic && <ContactSonic orderNumber={order.order_number} />}
        </div>
      </div>

      {/* Cancel confirmation (customer_orders.cancellation_reason) */}
      <BottomSheet
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        icon={XCircle}
        title="Cancel this order?"
        description={`Let us know why you're cancelling ${order.order_number}.`}
      >
        <form onSubmit={handleCancel} noValidate className="flex flex-col gap-4">
          <Select
            label="Reason for cancelling"
            id="cancellation_reason"
            required
            value={cancelReason}
            onChange={(e) => {
              setCancelReason(e.target.value)
              setCancelError('')
            }}
            error={cancelReason === OTHER_REASON ? '' : cancelError}
          >
            <option value="" disabled>
              Choose a reason
            </option>
            {CUSTOMER_CANCEL_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {reason}
              </option>
            ))}
          </Select>
          {cancelReason === OTHER_REASON && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cancel_other" className="text-body font-medium text-sonic-ink">
                Your reason<span className="ml-0.5 text-red-600">*</span>
              </label>
              <textarea
                id="cancel_other"
                rows={3}
                maxLength={300}
                autoFocus
                value={cancelOther}
                onChange={(e) => {
                  setCancelOther(e.target.value)
                  setCancelError('')
                }}
                placeholder="e.g. I will be out of the house at that time"
                aria-invalid={cancelError ? true : undefined}
                aria-describedby={cancelError ? 'cancel-error' : undefined}
                className={`w-full resize-none rounded-xl border bg-white p-3 text-base text-sonic-ink transition outline-none placeholder:text-sonic-muted/70 focus:ring-3 md:text-body ${
                  cancelError
                    ? 'border-red-600 focus:ring-red-600/25'
                    : 'border-sonic-border focus:border-sonic-blue focus:ring-sonic-blue/25'
                }`}
              />
              {cancelError && (
                <p id="cancel-error" className="flex items-start gap-1.5 text-small font-medium text-red-600">
                  <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
                  {cancelError}
                </p>
              )}
            </div>
          )}
          {payment?.payment_status === 'paid' && (
            <p className="rounded-lg bg-sonic-blue-50 p-3 text-small text-sonic-ink">
              You paid {formatMoney(payment.amount)} by {methodName}. Sonic will send it back to you; you can follow the refund on this page.
            </p>
          )}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="submit" variant="danger" fullWidth disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel order'}
            </Button>
            <Button variant="secondary" fullWidth onClick={() => setCancelOpen(false)}>
              Keep order
            </Button>
          </div>
        </form>
      </BottomSheet>

      <RefundDoneSheet refund={refundDone} method={methodName} onClose={closeRefundDone} />
    </div>
  )
}
