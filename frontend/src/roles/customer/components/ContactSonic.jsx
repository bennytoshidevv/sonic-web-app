import { Headset, MessageSquareText, Phone } from 'lucide-react'
import { formatPhoneNumber } from '@shared/utils/format'
import { FACEBOOK, HOTLINE } from '@shared/utils/contact'
import FacebookIcon from '@shared/components/FacebookIcon'

// Sonic's contact details for problems that are not about the rider: a wrong or missing item, a late order, payment,
// a cancelled order. HOTLINE / FACEBOOK come from the website's settings (shared/utils/contact.js); neither set → the
// card is not shown.

const OUTLINE_BUTTON =
  'flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-sonic-blue bg-white px-3 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue'

//   orderNumber: a text starts with it, so the staff know which order it is about
//   title / text: the card's heading and line under it
//   smsText: how a text starts instead (e.g. at checkout, before there is an order)
export default function ContactSonic({ orderNumber, title = 'Need help with your order?', text, smsText }) {
  if (!HOTLINE && !FACEBOOK) return null
  const start = smsText || (orderNumber ? `Order ${orderNumber}: ` : '')
  const smsBody = start ? `?body=${encodeURIComponent(start)}` : ''
  const details = [HOTLINE && formatPhoneNumber(HOTLINE), FACEBOOK && 'Facebook'].filter(Boolean).join(' · ')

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
          <p className="text-small text-sonic-muted">{text || `Contact Sonic: ${details}`}</p>
        </div>
      </div>
      {FACEBOOK && (
        <a
          href={FACEBOOK}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-sonic-blue px-4 font-display text-small font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue"
        >
          <FacebookIcon className="size-5" />
          Message us on Facebook
        </a>
      )}
      {HOTLINE && (
        <div className="flex gap-2">
          <a href={`sms:${HOTLINE}${smsBody}`} className={OUTLINE_BUTTON}>
            <MessageSquareText className="size-4" aria-hidden="true" />
            Text Sonic
          </a>
          {/* Call is the main button when there is no Facebook page; otherwise Facebook is */}
          <a
            href={`tel:${HOTLINE}`}
            className={
              FACEBOOK
                ? OUTLINE_BUTTON
                : 'flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-sonic-blue font-display text-small font-semibold text-white shadow-card transition hover:bg-sonic-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sonic-blue'
            }
          >
            <Phone className={FACEBOOK ? 'size-4' : 'size-4 fill-white'} aria-hidden="true" />
            Call Sonic
          </a>
        </div>
      )}
    </section>
  )
}
