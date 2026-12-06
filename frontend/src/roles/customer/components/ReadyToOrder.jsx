import { useState } from 'react'
import { BellRing, CheckCircle2 } from 'lucide-react'
import Button from '@shared/components/Button'
import { notifyReadyToOrder } from '@api'
import { errorText } from '@shared/utils/errors'

// Checkout is blocked because the address's barangay is not on Sonic's list yet (no delivery fee). This button tells
// the operators and admin that the customer is waiting with a full cart, so they set the fee sooner; Live orders then
// shows "Customer waiting" on that place. The server allows it once every 5 minutes per address ('too_soon').
//   addressId: the waiting address; itemCount, total: the cart, for the staff's message (fee not included)
export default function ReadyToOrder({ addressId, itemCount, total }) {
  const [state, setState] = useState({ sent: false, sending: false, message: '' })

  async function tellSonic() {
    setState({ sent: false, sending: true, message: '' })
    const result = await notifyReadyToOrder(addressId, { item_count: itemCount, total })
    if (!result.error || result.error === 'too_soon') {
      return setState({ sent: true, sending: false, message: 'Sonic was told. We will notify you when the delivery fee is set.' })
    }
    setState({ sent: false, sending: false, message: errorText(result, result.message) })
  }

  if (state.sent) {
    return (
      <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-green-600/10 p-3 text-small font-medium text-green-700">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {state.message}
      </p>
    )
  }
  return (
    <div className="mt-3 flex flex-col gap-1.5">
      <Button variant="secondary" size="sm" disabled={state.sending} onClick={tellSonic}>
        <BellRing className="size-4" aria-hidden="true" />
        {state.sending ? 'Telling Sonic…' : "Tell Sonic I'm ready to order"}
      </Button>
      {state.message && (
        <p role="alert" className="text-small text-red-600">
          {state.message}
        </p>
      )}
    </div>
  )
}
