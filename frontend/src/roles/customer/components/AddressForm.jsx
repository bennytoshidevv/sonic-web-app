import { useState } from 'react'
import { AlertTriangle, Building2, CheckCircle2, Home, Info, Landmark, MapPin, Paintbrush, Save, Signpost, Trees } from 'lucide-react'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import Input from '@shared/components/Input'
import Select from '@shared/components/Select'
import LocateMe from '@customer/components/LocateMe'
import { errorText } from '@shared/utils/errors'
import { formatMoney } from '@shared/utils/format'

const LABELS = ['Home', 'Work', 'Other']

// The fields "Save address" checks, in the order they appear on the form: the error key, the field's id and its name
// in the "Please fill in" message. The first one with an error is scrolled into view and gets the cursor.
const REQUIRED_FIELDS = [
  { key: 'place', id: 'barangay_id', label: 'Barangay' },
  { key: 'other_barangay', id: 'other_barangay', label: 'Barangay' },
  { key: 'other_city', id: 'other_city', label: 'Town / municipality' },
  { key: 'zone', id: 'zone', label: 'Zone / Purok' },
]

// "North Centro", "Brgy. North Centro" and "north centro" are the same barangay: compare names without these differences.
function sameName(a, b) {
  const clean = (s) => String(s || '').toLowerCase().replace(/\b(barangay|brgy|bgy)\b\.?/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()
  return clean(a) !== '' && clean(a) === clean(b)
}

// The place on Sonic's list (a barangay with a set delivery fee) with this barangay and town name, or undefined.
function findListed(barangays, barangayName, town) {
  return barangays.find((b) => sameName(b.barangay_name, barangayName) && sameName(b.city_municipality, town))
}

// Form for adding or editing a customer_addresses row. The place (barangay + town) can be given two ways:
//   1. the dropdown of places on Sonic's list (barangays with a set delivery fee), or
//   2. typing the barangay and town by hand.
// Both stay in step: picking from the list fills the typed fields, and typed names that match a listed place pick it
// in the list (so its fee applies). A typed place that is not on the list is saved as "unlisted": staff set its fee
// (which adds it to the list), and the customer sees it before they can order there. "Use my current location" fills the typed fields the same way.
//   initial:     values of the address being edited (leave out to add a new one)
//   showDefault: show the "Set as default address" switch
// onSave receives { label, barangay_id (null when unlisted), other_barangay, other_city, street_address, zone, sitio,
// landmark (the nearest one), house_description (how the house looks), latitude, longitude, is_default }, and returns { error } when it was not saved.
export default function AddressForm({ barangays, initial, showDefault = false, onSave, onCancel }) {
  const [form, setForm] = useState({
    label: initial?.label || 'Home',
    barangay_id: initial?.barangay_id ? String(initial.barangay_id) : '', // the listed place ('' = none)
    // the typed barangay and town (for a listed place: its names, so both ways show the same place)
    other_barangay: (initial?.barangay_id ? initial.barangay_name : initial?.other_barangay) || '',
    other_city: (initial?.barangay_id ? initial.city_municipality : initial?.other_city) || '',
    street_address: initial?.street_address || '',
    zone: initial?.zone || '',
    sitio: initial?.sitio || '',
    landmark: initial?.landmark || '',
    house_description: initial?.house_description || '',
    latitude: initial?.latitude ?? null,
    longitude: initial?.longitude ?? null,
    is_default: initial?.is_default || false,
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [locateNote, setLocateNote] = useState(null) // { text, fee } after "Use my current location" filled the form

  const barangay = barangays.find((b) => b.barangay_id === Number(form.barangay_id)) // the listed place, if any
  const typed = form.other_barangay.trim() !== '' && form.other_city.trim() !== ''
  const unlisted = !barangay && typed // a typed place that is not on the list: staff set the fee

  // Picking a place from the list fills the typed barangay and town with its names; picking none empties them.
  function handlePlaceChange(e) {
    const picked = barangays.find((b) => b.barangay_id === Number(e.target.value))
    setForm({
      ...form,
      barangay_id: e.target.value,
      other_barangay: picked ? picked.barangay_name : '',
      other_city: picked ? picked.city_municipality : '',
    })
    setErrors({ ...errors, place: '' })
  }

  // Typing the barangay or town: when both match a place on the list, that place is picked; otherwise none is.
  function handleTypedPlace(e) {
    const next = { ...form, [e.target.name]: e.target.value }
    const match = findListed(barangays, next.other_barangay, next.other_city)
    next.barangay_id = match ? String(match.barangay_id) : ''
    setForm(next)
    setErrors({ ...errors, place: '', [e.target.name]: '' })
  }

  function handleChange(e) {
    const { name, value } = e.target
    setForm({ ...form, [name]: value })
    setErrors({ ...errors, [name]: '' })
  }

  // "Use my current location" found the house: save the point and fill in the barangay, town, street and sitio.
  // A barangay on the price list is picked (its fee shows right away); one that is not becomes "My barangay isn't listed"
  // with the name and town typed in, so Sonic's staff set the fee after the order (as when the customer types it).
  // Street and sitio are filled only when still empty, so nothing the customer typed is lost.
  function handleLocated(point, place) {
    // the first name found there that is a listed place in that town (OpenStreetMap may give a few)
    const found = place && place.barangays.map((name) => findListed(barangays, name, place.city)).find(Boolean)
    const name = place?.barangays[0]
    setForm((current) => {
      const next = { ...current, ...point }
      if (!place) return next
      if (found) Object.assign(next, { barangay_id: String(found.barangay_id), other_barangay: found.barangay_name, other_city: found.city_municipality })
      else if (name && place.city) Object.assign(next, { barangay_id: '', other_barangay: name, other_city: place.city })
      if (!current.street_address.trim() && place.road) next.street_address = place.road.slice(0, 150)
      if (!current.sitio.trim() && place.hamlet) next.sitio = place.hamlet.slice(0, 100)
      return next
    })
    setErrors({})
    if (point.latitude === null) return setLocateNote(null) // pin removed
    if (found) setLocateNote({ text: `Filled in: ${found.barangay_name}, ${found.city_municipality}. Delivery fee`, fee: found.delivery_fee })
    else if (name && place.city) {
      setLocateNote({ text: `Filled in: ${name}, ${place.city}. It is not on our list yet: Sonic sets its delivery fee after you save and notifies you, then you decide whether to order. Check the details below and add your zone / purok.` })
    } else setLocateNote({ text: 'Your location is pinned, but we could not read the barangay name. Please choose or type it below.' })
  }

  // Scrolls the first missing field to the middle of the screen (also inside a sheet that scrolls) and puts the cursor
  // in it, so the customer sees right away what to fill in.
  function showFirstMissing(found) {
    const first = REQUIRED_FIELDS.find((field) => found[field.key])
    const element = first && document.getElementById(first.id)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    element.focus({ preventScroll: true })
  }

  // "Please fill in: Barangay, Zone / Purok" above the Save button (the names of the fields with an error)
  const missing = [...new Set(REQUIRED_FIELDS.filter((field) => errors[field.key]).map((field) => field.label))]

  async function handleSubmit(e) {
    e.preventDefault()
    const found = {}
    const typedBarangay = form.other_barangay.trim() !== ''
    const typedCity = form.other_city.trim() !== ''
    if (!barangay && !typedBarangay && !typedCity) found.place = 'Choose your place from the list, or type your barangay and town below.'
    else if (!barangay && !typedCity) found.other_city = 'Type the town / municipality of your barangay.'
    else if (!barangay && !typedBarangay) found.other_barangay = 'Type your barangay.'
    if (!form.zone.trim()) found.zone = 'Please enter your zone or purok.'
    setErrors(found)
    if (Object.keys(found).length > 0) {
      showFirstMissing(found)
      return
    }

    setSaving(true)
    const result = await onSave({
      label: form.label,
      barangay_id: barangay ? barangay.barangay_id : null,
      other_barangay: barangay ? null : form.other_barangay.trim(),
      other_city: barangay ? null : form.other_city.trim(),
      street_address: form.street_address.trim() || null,
      zone: form.zone.trim() || null,
      sitio: form.sitio.trim() || null,
      landmark: form.landmark.trim() || null,
      house_description: form.house_description.trim() || null,
      latitude: form.latitude,
      longitude: form.longitude,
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

      <LocateMe value={{ latitude: form.latitude, longitude: form.longitude }} onChange={handleLocated} />
      {locateNote && (
        <p role="status" className="-mt-2 text-small text-sonic-muted">
          {locateNote.text}
          {locateNote.fee !== undefined && (
            <>
              {' '}
              <span className="font-display font-bold text-sonic-blue">{formatMoney(locateNote.fee)}</span>. Check the details below and add
              your zone / purok.
            </>
          )}
        </p>
      )}

      <Select
        label="Place with a set delivery fee"
        id="barangay_id"
        icon={MapPin}
        value={form.barangay_id}
        onChange={handlePlaceChange}
        error={errors.place}
      >
        <option value="">{typed ? 'Not on the list (typed below)' : 'Choose your barangay'}</option>
        {barangays.map((b) => (
          <option key={b.barangay_id} value={b.barangay_id}>
            {b.barangay_name}, {b.city_municipality} — {formatMoney(b.delivery_fee)} fee
          </option>
        ))}
      </Select>

      <fieldset className="flex flex-col gap-3 rounded-xl border border-sonic-border p-3">
        <legend className="px-1 text-small font-medium text-sonic-muted">Or type your barangay and town</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Barangay"
            id="other_barangay"
            icon={MapPin}
            placeholder="e.g. North Centro"
            maxLength={100}
            value={form.other_barangay}
            onChange={handleTypedPlace}
            error={errors.other_barangay}
          />
          <Input
            label="Town / municipality"
            id="other_city"
            icon={Building2}
            placeholder="e.g. Sipocot"
            maxLength={100}
            value={form.other_city}
            onChange={handleTypedPlace}
            error={errors.other_city}
          />
        </div>
      </fieldset>

      {barangay && (
        <p className="-mt-2 flex items-start gap-2 text-small text-sonic-muted">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden="true" />
          <span>
            {barangay.barangay_name}, {barangay.city_municipality} is on our list. Delivery fee:{' '}
            <span className="font-display font-bold text-sonic-blue">{formatMoney(barangay.delivery_fee)}</span>
          </span>
        </p>
      )}
      {unlisted && (
        <p className="-mt-2 flex items-start gap-2 rounded-lg bg-sonic-blue-50 p-3 text-small text-sonic-ink">
          <Info className="mt-0.5 size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
          <span>
            This place is not on our list yet. After you save it, Sonic sets its delivery fee and notifies you. You see the fee
            on your address first, then decide whether to order.
          </span>
        </p>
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
        label="Nearest landmark"
        id="landmark"
        icon={Landmark}
        placeholder="e.g. Across the church, beside the 7-Eleven"
        hint="The well-known place or store closest to you, so the rider finds you faster. Optional."
        maxLength={255}
        value={form.landmark}
        onChange={handleChange}
      />
      <Input
        label="What your house looks like"
        id="house_description"
        icon={Paintbrush}
        placeholder="e.g. Pink roof, orange gate, mango tree in front"
        hint="Colors, gate, trees or a sign, so the rider knows which house is yours. Optional."
        maxLength={255}
        value={form.house_description}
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

      {missing.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-small font-medium text-red-700">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Please fill in: {missing.join(', ')}. The fields are marked in red above.</span>
        </p>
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
