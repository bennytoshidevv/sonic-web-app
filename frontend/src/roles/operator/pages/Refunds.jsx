import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, BadgeCheck, HandCoins, Phone, RefreshCw, Send, Undo2 } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import EmptyState from '@shared/components/EmptyState'
import Input from '@shared/components/Input'
import Toast from '@shared/components/Toast'
import { checkRefundStatus, getRefunds, markRefundedByHand, refundViaPaymongo } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatDate, formatMoney, formatPhoneNumber, formatTimestampTime } from '@shared/utils/format'
import { PAYMENT_METHOD_LABELS } from '@shared/utils/labels'
import { useStaffPaths } from '@operator/hooks/useStaffPaths'
import PageSkeleton from '@shared/components/Skeleton'

// Refunds (decision Dec 14, 2026): money a customer paid online that must go back (cancelled or rejected order, paid
// after cancelling, or a lower total after an item the store didn't have). Staff pay each one back:
//   "Refund via PayMongo"   → PayMongo sends it to the same GCash / QR Ph account (QR Ph: the customer gets a claim link)
//   "Mark refunded by hand" → staff sent it themselves, with the reference number
// PayMongo may finish later: its webhook updates the refund, or "Check status" asks it now.
const ERRORS = {
  payments_unavailable: 'PayMongo is not set up. Refund it by hand.',
  already_sent: 'This refund was already sent to PayMongo. Press "Check status".',
  not_online: 'This payment did not go through PayMongo. Refund it by hand.',
  not_pending: 'This refund is already done.',
  payment_provider_error: 'PayMongo did not accept the refund right now. Try again later, or refund it by hand.',
}
const PROVIDER_TEXT = { pending: 'PayMongo is processing it', processing: 'PayMongo is processing it', succeeded: 'PayMongo sent it', failed: 'PayMongo could not refund it' }

export default function Refunds() {
  const paths = useStaffPaths()
  const [refunds, setRefunds] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [refusals, setRefusals] = useState({}) // refund_id → PayMongo's last "no" (stays on the card until it works)
  const [byHand, setByHand] = useState(null) // the refund whose "by hand" sheet is open
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)

  useEffect(() => {
    getRefunds().then((result) => setRefunds(result.refunds ?? []))
  }, [refreshKey])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // Errors stay longer: PayMongo's reason can be a full sentence
  function showToast(message, ms = 3200) {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), ms)
  }

  async function run(refund, action, doneText) {
    setBusyId(refund.refund_id)
    const result = await action()
    setBusyId(null)
    if (result.error === 'paymongo_refused') {
      setRefusals((all) => ({ ...all, [refund.refund_id]: result }))
      showToast('PayMongo refused the refund. See why on the card.', 5000)
    } else if (result.error) showToast(ERRORS[result.error] ?? errorText(result, result.message), 9000)
    else {
      setRefusals(({ [refund.refund_id]: _done, ...rest }) => rest)
      showToast(doneText(result.refund))
    }
    setRefreshKey((key) => key + 1)
    return result
  }

  function sendToPaymongo(refund) {
    const method = PAYMENT_METHOD_LABELS[refund.payment_method]
    if (!window.confirm(`Send ${formatMoney(refund.amount)} back to the customer's ${method} through PayMongo?`)) return
    run(refund, () => refundViaPaymongo(refund.refund_id), (r) =>
      r.refund_status === 'completed' ? 'Refunded. The customer was told.' : 'Sent to PayMongo. It may take a while; press "Check status" later.',
    )
  }

  if (!refunds) return <PageSkeleton variant="table" label="Loading refunds…" />

  const toPay = refunds.filter((r) => r.refund_status === 'pending')
  const done = refunds.filter((r) => r.refund_status !== 'pending')

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-h2 font-bold">Refunds</h1>
        <p className="text-small text-sonic-muted">
          Money customers paid online that must go back. Refund through PayMongo (back to the same GCash / QR Ph account), or
          send it yourself and mark it refunded by hand.
        </p>
      </div>

      <section aria-labelledby="to-pay-title" className="flex flex-col gap-3">
        <h2 id="to-pay-title" className="font-display text-h3 font-semibold">
          To pay back ({toPay.length})
        </h2>
        {toPay.length === 0 ? (
          <div className="rounded-xl bg-white p-4 shadow-card">
            <EmptyState icon={BadgeCheck} title="Nothing to pay back" text="Every refund is done." />
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {toPay.map((refund) => {
              const sent = Boolean(refund.provider_refund_id) && refund.provider_status !== 'failed'
              const busy = busyId === refund.refund_id
              return (
                <article key={refund.refund_id} className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-card md:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={paths.order(refund.order_id)} className="font-display text-base font-bold text-sonic-blue hover:underline">
                        #{refund.order_number}
                      </Link>
                      <p className="text-small text-sonic-muted">
                        {refund.reason} · {formatDate(refund.created_at)}, {formatTimestampTime(refund.created_at)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-h3 font-bold text-sonic-ink">{formatMoney(refund.amount)}</p>
                      <p className="text-caption font-semibold text-sonic-muted">{PAYMENT_METHOD_LABELS[refund.payment_method]}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg bg-sonic-bg px-3 py-2 text-small">
                    <span className="min-w-0 truncate">{refund.customer_name}</span>
                    <a href={`tel:${refund.customer_contact}`} className="flex shrink-0 items-center gap-1.5 font-semibold text-sonic-blue hover:underline">
                      <Phone className="size-4" aria-hidden="true" />
                      {formatPhoneNumber(refund.customer_contact)}
                    </a>
                  </div>

                  {refusals[refund.refund_id] && <PaymongoRefusal refusal={refusals[refund.refund_id]} />}

                  {refund.provider_status && (
                    <p
                      className={`flex items-start gap-1.5 text-small font-medium ${refund.provider_status === 'failed' ? 'text-red-700' : 'text-amber-700'}`}
                    >
                      <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden="true" />
                      {PROVIDER_TEXT[refund.provider_status] ?? `PayMongo: ${refund.provider_status}`}
                      {refund.transfer_link && refund.provider_status !== 'failed' && ' · the customer has a claim link (3 days)'}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {sent ? (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(refund, () => checkRefundStatus(refund.refund_id), (r) => (r.refund_status === 'completed' ? 'Refunded. The customer was told.' : 'PayMongo is still working on it.'))}>
                        <RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Check status
                      </Button>
                    ) : (
                      <>
                        {refund.paid_online && (
                          <Button size="sm" disabled={busy} onClick={() => sendToPaymongo(refund)}>
                            <Send className="size-4" aria-hidden="true" />
                            {busy ? 'Sending…' : refund.provider_status === 'failed' ? 'Try PayMongo again' : 'Refund via PayMongo'}
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setByHand(refund)}>
                          <HandCoins className="size-4" aria-hidden="true" />
                          Mark refunded by hand
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="done-title" className="flex flex-col gap-3">
        <h2 id="done-title" className="font-display text-h3 font-semibold">
          Done in the last 14 days ({done.length})
        </h2>
        {done.length === 0 ? (
          <p className="text-small text-sonic-muted">No refunds done yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white shadow-card">
            <table className="w-full text-small">
              <thead className="bg-sonic-bg text-left text-caption text-sonic-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">How</th>
                  <th className="px-4 py-3 font-semibold">Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sonic-border">
                {done.map((refund) => (
                  <tr key={refund.refund_id}>
                    <td className="px-4 py-3">
                      <Link to={paths.order(refund.order_id)} className="font-display font-semibold text-sonic-blue hover:underline">
                        #{refund.order_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{refund.customer_name}</td>
                    <td className="px-4 py-3 font-semibold">{formatMoney(refund.amount)}</td>
                    <td className="px-4 py-3">
                      {refund.refund_method === 'paymongo'
                        ? `PayMongo (${PAYMENT_METHOD_LABELS[refund.payment_method]})`
                        : `By hand · ref ${refund.reference_number}`}
                    </td>
                    <td className="px-4 py-3 text-sonic-muted">
                      {formatDate(refund.processed_at)}, {formatTimestampTime(refund.processed_at)}
                      {refund.processed_by_name && ` · ${refund.processed_by_name}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ByHandSheet
        refund={byHand}
        onClose={() => setByHand(null)}
        onSave={async (reference) => {
          const result = await run(byHand, () => markRefundedByHand(byHand.refund_id, reference), () => 'Marked refunded. The customer was told.')
          if (!result.error) setByHand(null)
          return result
        }}
      />
      <Toast message={toast} />
    </div>
  )
}

// Why PayMongo said no: our explanation, then PayMongo's own words, code and field (for the team / PayMongo support)
function PaymongoRefusal({ refusal }) {
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-lg bg-red-50 p-3 text-small text-red-700">
      <p className="flex items-start gap-1.5 font-semibold">
        <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden="true" />
        {refusal.message}
      </p>
      {refusal.provider_message && (
        <p className="pl-5.5">
          PayMongo says: “{refusal.provider_message}”
          {(refusal.provider_code || refusal.provider_field) && (
            <span className="block font-mono text-caption text-red-700/80">
              {[refusal.provider_code && `code: ${refusal.provider_code}`, refusal.provider_field && `field: ${refusal.provider_field}`].filter(Boolean).join(' · ')}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

// "Mark refunded by hand": staff sent the money themselves (e.g. a GCash transfer to the customer's number)
function ByHandSheet({ refund, onClose, onSave }) {
  return (
    <BottomSheet
      open={Boolean(refund)}
      onClose={onClose}
      icon={Undo2}
      title="Mark refunded by hand"
      description={refund && `${formatMoney(refund.amount)} for #${refund.order_number} (${refund.customer_name}). Send it first, then type the reference number.`}
    >
      {refund && <ByHandForm key={refund.refund_id} onClose={onClose} onSave={onSave} />}
    </BottomSheet>
  )
}

function ByHandForm({ onClose, onSave }) {
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!reference.trim()) {
      setError('Type the reference number of the transfer, e.g. the GCash reference no.')
      return
    }
    setSaving(true)
    const result = await onSave(reference.trim())
    setSaving(false)
    if (result.error) setError(ERRORS[result.error] ?? errorText(result, result.message))
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label="Reference number"
        id="reference_number"
        maxLength={100}
        placeholder="e.g. 9012 3456 789"
        value={reference}
        onChange={(e) => {
          setReference(e.target.value)
          setError('')
        }}
        error={error}
        hint="The customer sees it on their order, so they can find the transfer."
      />
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving}>
          <BadgeCheck className="size-5" aria-hidden="true" />
          {saving ? 'Saving…' : 'Mark refunded'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

