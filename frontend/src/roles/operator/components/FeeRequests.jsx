import { useEffect, useState } from 'react'
import { BellRing, MapPinPlus } from 'lucide-react'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import { getFeeRequests, setFeeRequest } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatTimestampTime } from '@shared/utils/format'

// "Places waiting for a delivery fee" card on Live orders (operators and admin).
// A customer saved an address in a barangay that is not on Sonic's list, so they can't order yet: staff set the fee
// here. Saving adds the place to the list of barangays (with this fee) and links every waiting address to it; those
// customers are notified, see the fee on their address and decide whether to order. Staff may fix the spelling first.
// Hidden when nothing is waiting. refreshKey: reloads with the page; onDone(message): the page shows a toast.

// One waiting place: its name, town and fee, then "Set fee".
function FeeRequestRow({ request, onDone }) {
  const [form, setForm] = useState({ barangay_name: request.other_barangay, city_municipality: request.other_city, delivery_fee: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const id = `${request.other_barangay}-${request.other_city}`.replace(/\W+/g, '-')

  function change(field, value) {
    setForm({ ...form, [field]: value })
    setError('')
  }

  async function save(e) {
    e.preventDefault()
    const fee = Number(form.delivery_fee)
    if (form.delivery_fee === '' || !(fee >= 0)) return setError('Type the delivery fee, e.g. 80.')
    setSaving(true)
    const result = await setFeeRequest({ ...request, ...form, delivery_fee: fee })
    setSaving(false)
    if (result.error) return setError(errorText(result, result.message))
    onDone(`${result.barangay.barangay_name} is now on the list. ${result.address_count === 1 ? 'The customer was' : `${result.address_count} customers were`} notified.`)
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      {request.waiting_since && (
        <span className="flex items-center gap-1.5 self-start rounded-full bg-red-50 px-2.5 py-1 text-caption font-semibold text-red-700">
          <BellRing className="size-3.5" aria-hidden="true" />
          Customer waiting to order · since {formatTimestampTime(request.waiting_since)}
        </span>
      )}
      <p className="text-small text-sonic-muted">
        <span className="font-display font-semibold text-sonic-ink">
          {request.other_barangay}, {request.other_city}
        </span>{' '}
        · {request.address_count} {request.address_count === 1 ? 'address' : 'addresses'} ({request.customers.join(', ')})
        {request.hidden_barangay_id && ' · hidden on the list: setting a fee shows it again'}
      </p>
      <form onSubmit={save} className="grid items-start gap-2 md:grid-cols-[1fr_1fr_9rem_auto]">
        <Input label="Barangay" id={`${id}-name`} maxLength={100} value={form.barangay_name} onChange={(e) => change('barangay_name', e.target.value)} />
        <Input label="Town / city" id={`${id}-city`} maxLength={100} value={form.city_municipality} onChange={(e) => change('city_municipality', e.target.value)} />
        <Input
          label="Delivery fee (₱)"
          id={`${id}-fee`}
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          placeholder="e.g. 80"
          value={form.delivery_fee}
          onChange={(e) => change('delivery_fee', e.target.value)}
          error={error}
        />
        <Button type="submit" size="sm" disabled={saving} className="md:mt-7">
          {saving ? 'Saving…' : 'Set fee'}
        </Button>
      </form>
    </li>
  )
}

export default function FeeRequests({ refreshKey, onDone }) {
  const [requests, setRequests] = useState([])

  useEffect(() => {
    getFeeRequests().then((rows) => {
      if (Array.isArray(rows)) setRequests(rows)
    })
  }, [refreshKey])

  if (requests.length === 0) return null

  return (
    <section aria-labelledby="fee-requests-title" className="rounded-xl bg-white p-4 shadow-card">
      <h2 id="fee-requests-title" className="flex items-center gap-2 font-display text-h3 font-semibold">
        <MapPinPlus className="size-5 text-sonic-blue" aria-hidden="true" />
        Places waiting for a delivery fee ({requests.length})
      </h2>
      <p className="text-small text-sonic-muted">
        Customers saved these addresses and can't order until the fee is set. They see your fee first and decide whether to order. Setting it adds the place to the list of barangays.
      </p>
      <ul className="divide-y divide-sonic-border">
        {requests.map((r) => (
          <FeeRequestRow key={`${r.other_barangay}|${r.other_city}`} request={r} onDone={onDone} />
        ))}
      </ul>
    </section>
  )
}
