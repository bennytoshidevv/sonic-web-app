import { Headset, MessageSquareText, Phone } from 'lucide-react'
import { formatPhoneNumber } from '@shared/utils/format'

// Sonic's hotline, for problems that are not about the rider: a wrong or missing item, a late order, payment.
// The number comes from the website's settings (frontend .env: VITE_SONIC_HOTLINE=09xxxxxxxxx), so it can change
// without touching the code. Not set → the card is not shown.
const HOTLINE = (import.meta.env.VITE_SONIC_HOTLINE || '').replace(/\D/g, '')

//   title: the card's heading; smsText: how a text starts (default: the order number, when given)
export default function ContactSonic({ orderNumber, title = 'Need help with your order?', smsText }) {
  if (!HOTLINE) return null
  // A text starts with the order number, so the staff know which order it is about.
  const start = smsText || (orderNumber ? `Order ${orderNumber}: ` : '')
  const smsBody = start ? `?body=${encodeURIComponent(start)}` : ''

  return (
    <section aria-labelledby="contact-sonic" className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-card">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sonic-blue-50 text-sonic-blue">
          <Headset className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="contact-sonic" className="font-display text-base font-semibold">
            {title}
          </h2>
          <p className="text-small text-sonic-muted">Contact Sonic: {formatPhoneNumber(HOTLINE)}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <a
          href={`sms:${HOTLINE}${smsBody}`}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-sonic-blue bg-white font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
        >
          <MessageSquareText className="size-4" aria-hidden="true" />
          Text Sonic
        </a>
        <a
          href={`tel:${HOTLINE}`}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-sonic-blue font-display text-small font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
        >
          <Phone className="size-4 fill-white" aria-hidden="true" />
          Call Sonic
        </a>
      </div>
    </section>
  )
}
