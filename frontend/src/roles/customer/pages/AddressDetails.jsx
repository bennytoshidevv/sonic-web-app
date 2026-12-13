import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, Bike, Briefcase, CheckCircle2, ExternalLink, House, Landmark, LocateFixed, MapPin, MapPinned, Paintbrush, Pencil, Signpost, Trash2, Trees } from 'lucide-react'
import AddressForm from '@customer/components/AddressForm'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import EmptyState from '@shared/components/EmptyState'
import Toast from '@shared/components/Toast'
import { deleteCustomerAddress, getBarangays, setDefaultAddress, updateCustomerAddress } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatDeliveryFee, mapsLink } from '@shared/utils/format'
import PageSkeleton from '@shared/components/Skeleton'

const LABEL_ICONS = { Home: House, Work: Briefcase }

// One line of the details card: an icon, a small label and the value ("Not given" when empty).
function Detail({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-caption font-medium text-sonic-muted">{label}</p>
        <p className={value ? 'text-body text-sonic-ink' : 'text-body text-sonic-muted italic'}>{value || 'Not given'}</p>
      </div>
    </div>
  )
}

// /customer/addresses/:addressId: everything saved for one address, opened by tapping it in Profile > Saved addresses.
// From here the customer delivers there, makes it the default, edits or deletes it.
// The address comes from CustomerLayout (the saved addresses it already loaded), so no extra request is needed.
export default function AddressDetails() {
  const { addressId } = useParams()
  const navigate = useNavigate()
  const { address: deliveryAddress, addresses, addressesLoaded, setAddressId, reloadAddresses } = useOutletContext()
  const [barangays, setBarangays] = useState([])
  const [sheet, setSheet] = useState(null) // 'edit' | 'delete' | null
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)

  useEffect(() => {
    getBarangays().then(setBarangays)
    return () => clearTimeout(toastTimer.current)
  }, [])

  const address = addresses.find((a) => a.address_id === Number(addressId))

  if (!addressesLoaded) return <PageSkeleton variant="form" label="Loading address…" />
  if (!address) {
    return (
      <EmptyState title="Address not found" text="It may have been deleted.">
        <Link to="/customer/profile#addresses" className="font-display font-semibold text-sonic-blue hover:underline">
          Back to saved addresses
        </Link>
      </EmptyState>
    )
  }

  const LabelIcon = LABEL_ICONS[address.label] || MapPin
  const deliveringHere = deliveryAddress?.address_id === address.address_id

  function showToast(message) {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2500)
  }

  async function saveAddress(values) {
    const result = await updateCustomerAddress(address.address_id, values)
    if (result.error) return result // the form shows why
    await reloadAddresses()
    setSheet(null)
    showToast('Address updated')
    return result
  }

  async function makeDefault() {
    const result = await setDefaultAddress(address.address_id)
    if (result.error) return showToast(errorText(result, 'Could not change the default address.'))
    await reloadAddresses()
    showToast(`${address.label || 'Address'} is now your default address`)
  }

  function deliverHere() {
    setAddressId(address.address_id)
    showToast(`Delivering to ${address.label || 'this address'} · ${address.barangay_name}`)
  }

  async function confirmDelete() {
    const result = await deleteCustomerAddress(address.address_id)
    if (result.error) return showToast(errorText(result, 'Could not delete the address.'))
    await reloadAddresses()
    navigate('/customer/profile#addresses')
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link
          to="/customer/profile#addresses"
          aria-label="Back to saved addresses"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-sonic-ink transition hover:bg-sonic-blue-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
        >
          <ArrowLeft className="size-6" />
        </Link>
        <h1 className="font-display text-h2 font-bold">Address details</h1>
      </div>

      <section className="flex flex-col rounded-xl bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <span className="flex items-center gap-1 rounded-full bg-sonic-blue-50 px-2.5 py-1 text-small font-semibold text-sonic-blue">
            <LabelIcon className="size-4" aria-hidden="true" />
            {address.label || 'Address'}
          </span>
          {address.is_default && (
            <span className="flex items-center gap-1 rounded-full bg-green-600/10 px-2.5 py-1 text-caption font-semibold text-green-700">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              Default
            </span>
          )}
          {deliveringHere && (
            <span className="flex items-center gap-1 rounded-full bg-sonic-blue px-2.5 py-1 text-caption font-semibold text-white">
              <MapPin className="size-3.5" aria-hidden="true" />
              Delivering here
            </span>
          )}
        </div>

        <div className="divide-y divide-sonic-border">
          <Detail icon={House} label="House no. / street" value={address.street_address} />
          <Detail icon={Signpost} label="Zone / purok" value={address.zone} />
          <Detail icon={Trees} label="Sitio" value={address.sitio} />
          <Detail
            icon={MapPinned}
            label={address.unlisted ? 'Barangay (not on our list yet)' : 'Barangay'}
            value={`${address.barangay_name}, ${address.city_municipality}, Camarines Sur`}
          />
          <Detail icon={Landmark} label="Nearest landmark" value={address.landmark} />
          <Detail icon={Paintbrush} label="What the house looks like" value={address.house_description} />
          <div className="flex items-start gap-3 py-3">
            <LocateFixed className="mt-0.5 size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-caption font-medium text-sonic-muted">Exact location</p>
              {mapsLink(address.latitude, address.longitude) ? (
                <a
                  href={mapsLink(address.latitude, address.longitude)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-body font-semibold text-sonic-blue hover:underline"
                >
                  Pinned · View on map
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-body text-sonic-muted italic">Not pinned. Edit the address and tap "Use my current location".</p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-3 py-3">
            <Bike className="mt-0.5 size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
            <div>
              <p className="text-caption font-medium text-sonic-muted">Delivery fee</p>
              <p className="font-display text-h3 font-bold text-sonic-blue">{formatDeliveryFee(address.delivery_fee)}</p>
              {address.unlisted && (
                <p className="text-small text-sonic-muted">This place is not on our list yet. Sonic is setting its delivery fee and will notify you. Then you see the fee here and decide whether to order.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-2 md:flex-row">
        {!deliveringHere && (
          <Button fullWidth onClick={deliverHere}>
            <MapPin className="size-5" aria-hidden="true" />
            Deliver here
          </Button>
        )}
        {!address.is_default && (
          <Button variant="secondary" fullWidth onClick={makeDefault}>
            <CheckCircle2 className="size-5" aria-hidden="true" />
            Set as default
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-2 md:flex-row">
        <Button variant="secondary" fullWidth onClick={() => setSheet('edit')}>
          <Pencil className="size-5" aria-hidden="true" />
          Edit address
        </Button>
        <Button variant="danger-outline" fullWidth onClick={() => setSheet('delete')}>
          <Trash2 className="size-5" aria-hidden="true" />
          Delete address
        </Button>
      </div>

      <BottomSheet open={sheet === 'edit'} onClose={() => setSheet(null)} icon={Pencil} title="Edit address" description="Your barangay decides the delivery fee.">
        <AddressForm key={address.address_id} barangays={barangays} initial={address} showDefault onSave={saveAddress} onCancel={() => setSheet(null)} />
      </BottomSheet>

      <BottomSheet
        open={sheet === 'delete'}
        onClose={() => setSheet(null)}
        icon={Trash2}
        title="Delete this address?"
        description={`${address.label || 'Address'} · ${address.barangay_name}. Past orders are not affected.`}
      >
        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button variant="danger" fullWidth autoFocus onClick={confirmDelete}>
            Delete address
          </Button>
          <Button variant="secondary" fullWidth onClick={() => setSheet(null)}>
            Keep it
          </Button>
        </div>
      </BottomSheet>

      <Toast message={toast} />
    </div>
  )
}
