import { useEffect, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, MessageCircle, Send } from 'lucide-react'
import Button from '@shared/components/Button'
import { getStoreMessages, markSentToStore } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatTimestampTime } from '@shared/utils/format'

// "Send to store" for a to-pickup order: one box per to-pickup store with the message the system wrote
// (only that store's items, no customer phone or address). Messenger is not connected through Meta's API,
// so the operator copies the message, opens the store's chat, pastes it, and marks the store as sent.
// The order can be marked preparing only after every to-pickup store is marked as sent.
export default function SendToStore({ orderId, refreshKey, onSent, showToast }) {
  const [messages, setMessages] = useState(null)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    getStoreMessages(orderId).then((list) => setMessages(Array.isArray(list) ? list : []))
  }, [orderId, refreshKey])

  if (!messages || messages.length === 0) return null

  async function copy(store) {
    try {
      await navigator.clipboard.writeText(store.message)
      showToast(`Message for ${store.name} copied. Paste it in Messenger.`)
    } catch {
      showToast('Could not copy. Select the message and copy it by hand.')
    }
  }

  async function markSent(store) {
    setBusyId(store.restaurant_id)
    const result = await markSentToStore(orderId, store.restaurant_id)
    setBusyId(null)
    if (result.error) return showToast(errorText(result, result.message || 'Could not mark it as sent.'))
    showToast(`${store.name} marked as sent`)
    onSent()
  }

  return (
    <section aria-labelledby="send-title" className="rounded-xl bg-white p-4 shadow-card md:p-5">
      <h2 id="send-title" className="flex items-center gap-2 font-display text-base font-bold">
        <Send className="size-5 text-sonic-blue" aria-hidden="true" />
        Send to store
      </h2>
      <p className="mt-1 text-small text-sonic-muted">
        Copy the message, open the store&apos;s Messenger chat, paste it and send. Then mark the store as sent.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {messages.map((store) => (
          <div key={store.restaurant_id} className="rounded-lg border border-sonic-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-small font-semibold">{store.name}</p>
              {store.sent_to_store_at ? (
                <span className="flex items-center gap-1 rounded-full bg-green-600/10 px-2.5 py-0.5 text-caption font-semibold text-green-700">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Sent {formatTimestampTime(store.sent_to_store_at)} by {store.sent_by_name}
                </span>
              ) : (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-caption font-semibold text-amber-700">Not sent yet</span>
              )}
            </div>
            <pre className="mt-2 rounded-lg bg-sonic-bg p-3 font-sans text-small whitespace-pre-wrap text-sonic-ink">{store.message}</pre>
            <div className="mt-2 flex flex-wrap gap-2 print:hidden">
              <Button variant="secondary" size="sm" onClick={() => copy(store)}>
                <Copy className="size-4" aria-hidden="true" />
                Copy message
              </Button>
              {store.messenger_link && (
                <a
                  href={store.messenger_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-sonic-blue bg-white px-4 font-display text-small font-semibold text-sonic-blue transition hover:bg-sonic-blue-50"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Open Messenger
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              )}
              {!store.sent_to_store_at && (
                <Button size="sm" disabled={busyId === store.restaurant_id} onClick={() => markSent(store)}>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Mark as sent
                </Button>
              )}
            </div>
            {!store.messenger_link && (
              <p className="mt-2 text-caption text-sonic-muted">No Messenger link saved for this store. Add it on the Restaurants page.</p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
