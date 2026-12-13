import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Phone } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import GoogleButton from '@shared/auth/GoogleButton'
import { HOME_BY_ROLE, useAuth } from '@shared/auth/AuthContext'
import { loginWithGoogle } from '@api'
import { isValidPhMobile } from '@shared/utils/validate'

// "Continue with Google" for the customer and rider login pages and the customer sign-up page: an "or" line, then
// Google's button (placed under the email form).
// A new customer gives their mobile number once (Sonic calls about deliveries; Google doesn't share it): the API first
// answers needs_contact, this sheet asks for the number, and the same Google credential is sent again with it.
// onError(result | null): the page shows the message (wrong login page, suspended, no rider account, ...).
export default function GoogleSignIn({ role, text = 'continue_with', onError }) {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [pending, setPending] = useState(null) // { credential, profile } while asking for the number

  function finish(result) {
    if (result.error) return onError(result)
    signIn(result.user, result.token)
    navigate(HOME_BY_ROLE[result.user.role])
  }

  async function handleCredential(credential) {
    onError(null)
    const result = await loginWithGoogle(credential, role)
    if (result.needs_contact) setPending({ credential, profile: result.profile })
    else finish(result)
  }

  return (
    <>
      <div className="my-5 flex items-center gap-3 text-small text-sonic-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-sonic-border" />
        or
        <span className="h-px flex-1 bg-sonic-border" />
      </div>
      <GoogleButton onCredential={handleCredential} text={text} />
      <BottomSheet
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        icon={Phone}
        title="One more step"
        description={pending && `Hi ${pending.profile.full_name}! Add your mobile number so your rider and Sonic can call you about your orders.`}
      >
        {pending && (
          <ContactForm
            email={pending.profile.email}
            onCancel={() => setPending(null)}
            onSave={async (contactNumber) => {
              const result = await loginWithGoogle(pending.credential, role, contactNumber)
              if (result.error === 'invalid_contact_number') return result
              setPending(null)
              finish(result) // also an expired Google sign-in: the page says to try again
              return result
            }}
          />
        )}
      </BottomSheet>
    </>
  )
}

function ContactForm({ email, onSave, onCancel }) {
  const [digits, setDigits] = useState('') // typed after +63, e.g. 9171234567
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!isValidPhMobile(digits)) return setError('Enter a 10-digit mobile number starting with 9.')
    setSaving(true)
    const result = await onSave('0' + digits) // saved as 09171234567
    setSaving(false)
    if (result.error === 'invalid_contact_number') setError('Enter a 10-digit mobile number starting with 9.')
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <p className="rounded-lg bg-sonic-bg px-3 py-2 text-small">
        Your account: <span className="font-semibold">{email}</span>
      </p>
      <Input
        label="Mobile number"
        id="google_contact_number"
        type="tel"
        inputMode="numeric"
        icon={Phone}
        prefix="+63"
        placeholder="9171234567"
        autoComplete="tel-national"
        autoFocus
        required
        value={digits}
        onChange={(e) => {
          setDigits(e.target.value.replace(/\D/g, '').replace(/^0/, '').slice(0, 10))
          setError('')
        }}
        error={error}
      />
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving}>
          {saving ? 'Creating your account…' : 'Continue'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
