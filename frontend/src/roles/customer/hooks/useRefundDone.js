import { useState } from 'react'

// "Your refund is complete" popup on the order page: once per refund, the first time the page sees it completed
// (also right when it finishes while the page is open, thanks to the 30 s reload). Which refunds were already shown
// is remembered on this device (localStorage). Returns [the refund to show or null, close()].
const SEEN_KEY = 'sonic-refunds-seen'

function readSeen() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')
  } catch {
    return []
  }
}

export function useRefundDone(refunds) {
  const [closed, setClosed] = useState([]) // closed on this visit (also when storage is blocked)
  const seen = readSeen()
  const refund = refunds?.find((r) => r.refund_status === 'completed' && !seen.includes(r.refund_id) && !closed.includes(r.refund_id)) ?? null

  function close() {
    if (!refund) return
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, refund.refund_id].slice(-50)))
    } catch {
      // Private browsing may block storage: closing still hides it for this visit.
    }
    setClosed([...closed, refund.refund_id])
  }
  return [refund, close]
}
