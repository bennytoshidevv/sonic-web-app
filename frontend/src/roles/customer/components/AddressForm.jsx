import { useState } from 'react'
import { Building2, Home, Info, Landmark, MapPin, Save, Signpost, Trees } from 'lucide-react'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import Input from '@shared/components/Input'
import Select from '@shared/components/Select'
import { errorText } from '@shared/utils/errors'
import { formatMoney } from '@shared/utils/format'

const LABELS = ['Home', 'Work', 'Other']
const NOT_LISTED = 'other' // the barangay select's value for "My barangay isn't listed"

// Form for adding or editing a customer_addresses row. The barangay decides the delivery fee,
// so it is shown as soon as one is picked. A customer whose barangay is not on the price list picks
// "My barangay isn't listed" and types it (with the town): Sonic then sets the fee of each order to it.
//   initial:     values of the address being edited (leave out to add a new one)
//   showDefault: show the "Set as default address" switch
// onSave receives { label, barangay_id (null when typed), other_barangay, other_city, street_address, zone, sitio,
// landmark, is_default }, and returns { error } when it was not saved.
export default function AddressForm({ barangays, initial, showDefault = false, onSave, onCancel }) {
  const [form, setForm] = useState({
    label: initial?.label || 'Home',
    barangay_id: initial ? (initial.barangay_id ? String(initial.barangay_id) : NOT_LISTED) : '',
    other_barangay: initial?.other_barangay || '',
    other_city: initial?.other_city || 'Sipocot',
    street_address: initial?.street_address || '',
    zone: initial?.zone || '',
    sitio: initial?.sitio || '',
    landmark: initial?.landmark || '',
    is_default: initial?.is_default || false,
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const barangay = barangays.find((b) => b.barangay_id === Number(form.barangay_id))
  const notListed = form.barangay_id === NOT_LISTED

  function handleChange(e) {
    const { name, value } = e.target
    setForm({ ...form, [name]: value })
    setErrors({ ...errors, [name]: '' })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = {}
    if (!form.barangay_id) found.barangay_id = 'Please choose your barangay.'
    if (notListed && !form.other_barangay.trim()) found.other_barangay = 'Please type your barangay.'
    if (notListed && !form.other_city.trim()) found.other_city = 'Please type your town or city.'
    if (!form.zone.trim()) found.zone = 'Please enter your zone or purok.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    const result = await onSave({
      label: form.label,
      barangay_id: notListed ? null : Number(form.barangay_id),
      other_barangay: notListed ? form.other_barangay.trim() : null,
      other_city: notListed ? form.other_city.trim() : null,
      street_address: form.street_address.trim() || null,
      zone: form.zone.trim() || null,
      sitio: form.sitio.trim() || null,
      landmark: form.landmark.trim() || null,
      is_default: form.is_default,
    })
    setSaving(false)
    if (result?.error) setErrors({ form: errorText(result, result.message) })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-body font-medium text-sonic-ink" id="address-label-title">
          Save as
        </span>
        <div className="flex gap-2" role="group" aria-labelledby="address-label-title">
          {LABELS.map((label) => (
            <Chip key={label} selected={form.label === label} onClick={() => setForm({ ...form, label })}>
              {label}
            </Chip>
          ))}
        </div>
      </div>

      <Select
        label="Barangay"
        id="barangay_id"
        icon={MapPin}
        required
        value={form.barangay_id}
        onChange={handleChange}
        error={errors.barangay_id}
      >
        <option value="">Choose your barangay</option>
        {barangays.map((b) => (
          <option key={b.barangay_id} value={b.barangay_id}>
            {b.barangay_name}, {b.city_municipality} — {formatMoney(b.delivery_fee)} fee
          </option>
        ))}
        <option value={NOT_LISTED}>My barangay isn't listed — type it below</option>
      </Select>
      {barangay && (
        <p className="-mt-2 text-small text-sonic-muted">
          Delivery fee to {barangay.barangay_name}:{' '}
          <span className="font-display font-bold text-sonic-blue">{formatMoney(barangay.delivery_fee)}</span>
        </p>
      )}

      {notListed && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Your barangay"
              id="other_barangay"
              icon={MapPin}
              placeholder="e.g. Barangay Tara"
              required
              maxLength={100}
              value={form.other_barangay}
              onChange={handleChange}
              error={errors.other_barangay}
            />
            <Input
              label="Town / city"
              id="other_city"
              icon={Building2}
              placeholder="e.g. Sipocot"
              required
              maxLength={100}
              value={form.other_city}
              onChange={handleChange}
              error={errors.other_city}
            />
          </div>
          <p className="-mt-2 flex items-start gap-2 rounded-lg bg-sonic-blue-50 p-3 text-small text-sonic-ink">
            <Info className="mt-0.5 size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
            <span>
              Sonic will tell you the delivery fee before your order is confirmed. Orders to this address are paid with cash
              on delivery.
            </span>
          </p>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Zone / Purok"
          id="zone"
          icon={Signpost}
          placeholder="e.g. Zone 3 or Purok 5"
          required
          maxLength={50}
          value={form.zone}
          onChange={handleChange}
          error={errors.zone}
        />
        <Input
          label="Sitio"
          id="sitio"
          icon={Trees}
          placeholder="e.g. Sitio Malinao"
          maxLength={100}
          hint="Optional"
          value={form.sitio}
          onChange={handleChange}
        />
      </div>
      <Input
        label="House no. / street"
        id="street_address"
        icon={Home}
        placeholder="e.g. #24 Mabini St. or Blk 3 Lot 7"
        autoComplete="street-address"
        hint="Optional"
        maxLength={150}
        value={form.street_address}
        onChange={handleChange}
      />
      <Input
        label="Landmark"
        id="landmark"
        icon={Landmark}
        placeholder="e.g. Across the church, beside the 7-Eleven"
        hint="A well-known place or establishment near you, so the rider finds you faster. Optional."
        value={form.landmark}
        onChange={handleChange}
      />

      {showDefault && (
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-sonic-bg p-3">
          <span>
            <span className="block text-body font-medium text-sonic-ink">Set as default address</span>
            <span className="block text-small text-sonic-muted">Used first at checkout</span>
          </span>
          <input
            type="checkbox"
            checked={form.is_default}
            onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
            className="peer sr-only"
          />
          {/* Switch drawn with the peer-checked state of the hidden checkbox */}
          <span
            aria-hidden="true"
            className="relative h-6 w-11 shrink-0 rounded-full bg-sonic-border transition peer-checked:bg-sonic-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sonic-blue after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-card after:transition peer-checked:after:translate-x-5"
          />
        </label>
      )}

      {errors.form && (
        <p role="alert" className="text-small font-medium text-red-600">
          {errors.form}
        </p>
      )}

      <div className="mt-1 flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving}>
          <Save className="size-4" aria-hidden="true" />
          {saving ? 'Saving…' : barangay ? `Save address · ${formatMoney(barangay.delivery_fee)} fee` : 'Save address'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
