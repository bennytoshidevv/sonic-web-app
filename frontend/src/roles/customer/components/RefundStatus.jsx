import { Check, CircleCheckBig, Clock, ExternalLink, Undo2 } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import { formatDate, formatMoney, formatTimestampTime } from '@shared/utils/format'

// Money going back to a customer who paid online (cancelled / rejected order, or a lower total). `refund` comes from
// getOrderDetails().refunds; staff send it on their Refunds page (PayMongo or by hand), see refunds.service.js.
//   pending   → "Please wait": a 3-step tracker (started → being sent / ready to claim → refunded)
//   completed → green "Refund complete" with the date (and the reference number when staff sent it by hand)
// QR Ph: PayMongo gives a claim link (transfer_link, valid 3 days) that the customer opens to get the money.

const when = (time) => `${formatDate(time)}, ${formatTimestampTime(time)}`
const claimable = (refund) => refund.refund_status === 'pending' && Boolean(refund.transfer_link) && refund.provider_status !== 'failed'

export function RefundCard({ refund, method }) {
  const done = refund.refund_status === 'completed'
  const toClaim = claimable(refund)
  const steps = [
    { label: 'Refund started', time: refund.created_at, state: 'done' },
    {
      label: toClaim ? 'Ready: claim it within 3 days' : `Sending it back to your ${method}`,
      state: done ? 'done' : 'now',
    },
    { label: 'Refunded', time: done ? refund.processed_at : null, state: done ? 'done' : 'later' },
  ]

  return (
    <section
      aria-label={`Refund of ${formatMoney(refund.amount)}`}
      className={`flex flex-col gap-4 rounded-xl p-4 shadow-card md:p-5 ${done ? 'bg-green-50 ring-1 ring-green-600/30' : 'bg-white ring-1 ring-amber-500/40'}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-full ${done ? 'bg-green-600 text-white' : 'bg-amber-500/15 text-amber-700'}`}
        >
          {done ? <CircleCheckBig className="size-6" aria-hidden="true" /> : <Clock className="size-6 animate-pulse" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-caption font-semibold tracking-wide uppercase ${done ? 'text-green-700' : 'text-amber-700'}`}>
            {done ? 'Refund complete' : toClaim ? 'Your refund is ready' : 'Refund in progress'}
          </p>
          <p className="font-display text-h3 font-bold text-sonic-ink">{formatMoney(refund.amount)}</p>
          <p className="text-small text-sonic-muted">
            {done
              ? refund.refund_method === 'manual'
                ? `Sent by Sonic on ${when(refund.processed_at)}`
                : `Sent back to your ${method} on ${when(refund.processed_at)}`
              : toClaim
                ? 'Open the link below and follow the steps to get your money.'
                : `Please wait. Sonic is sending it back to your ${method}. You don't need to do anything.`}
          </p>
        </div>
      </div>

      {/* Where the refund is now */}
      <ol className="flex flex-col">
        {steps.map((step, i) => (
          <li key={step.label} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                  step.state === 'done'
                    ? 'bg-green-600 text-white'
                    : step.state === 'now'
                      ? 'bg-amber-500 text-white'
                      : 'border-2 border-sonic-border bg-white'
                }`}
              >
                {step.state === 'done' && <Check className="size-3.5" aria-hidden="true" />}
                {step.state === 'now' && <span className="size-2 animate-ping rounded-full bg-white" aria-hidden="true" />}
              </span>
              {i < steps.length - 1 && (
                <span className={`my-0.5 w-0.5 flex-1 ${step.state === 'done' ? 'bg-green-600' : 'bg-sonic-border'}`} aria-hidden="true" />
              )}
            </div>
            <div className={`flex flex-1 items-start justify-between gap-2 ${i < steps.length - 1 ? 'pb-3' : ''}`}>
              <span
                className={`text-small ${step.state === 'later' ? 'text-sonic-muted' : 'font-semibold text-sonic-ink'} ${step.state === 'now' ? 'text-amber-700' : ''}`}
              >
                {step.label}
                {step.state === 'now' && <span className="sr-only"> (now)</span>}
              </span>
              {step.time && <span className="shrink-0 text-caption text-sonic-muted">{when(step.time)}</span>}
            </div>
          </li>
        ))}
      </ol>

      {toClaim && (
        <a
          href={refund.transfer_link}
          target="_blank"
          rel="noreferrer"
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-sonic-blue px-5 font-display font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
        >
          <ExternalLink className="size-5" aria-hidden="true" />
          Claim your refund
        </a>
      )}

      {done && refund.reference_number && (
        <p className="rounded-lg bg-white px-3 py-2 text-small">
          Reference no. <span className="font-semibold">{refund.reference_number}</span>
        </p>
      )}
      {!done && !toClaim && (
        <p className="text-caption text-sonic-muted">This page updates by itself. We'll also notify you when it's done.</p>
      )}
    </section>
  )
}

// Shown once when a refund is complete (the customer sees it the first time they open the order afterwards, or right
// when it finishes while the page is open). The page remembers which refunds were shown (localStorage).
export function RefundDoneSheet({ refund, method, onClose }) {
  return (
    <BottomSheet open={Boolean(refund)} onClose={onClose} icon={Undo2} title="Your refund is complete">
      {refund && (
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-green-600 text-white shadow-card">
            <CircleCheckBig className="size-9" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-h2 font-bold text-green-700">{formatMoney(refund.amount)}</p>
            <p className="text-body text-sonic-ink">
              {refund.refund_method === 'manual' ? 'was sent back to you by Sonic' : `was sent back to your ${method}`}
            </p>
            <p className="text-small text-sonic-muted">{when(refund.processed_at)}</p>
            {refund.reference_number && (
              <p className="mt-1 text-small">
                Reference no. <span className="font-semibold">{refund.reference_number}</span>
              </p>
            )}
          </div>
          <p className="text-small text-sonic-muted">
            {refund.reference_number ? 'Use the reference number to find it.' : `Check your ${method} app to see it.`} Thank you for your patience!
          </p>
          <Button fullWidth onClick={onClose}>
            OK, got it
          </Button>
        </div>
      )}
    </BottomSheet>
  )
}

