import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, Trash2 } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import { useAuth } from '@shared/auth/AuthContext'
import GoogleButton from '@shared/auth/GoogleButton'
import { deleteOwnAccount } from '@api'
import { errorText } from '@shared/utils/errors'

// What must be finished first, and who can bring the account back, per role (the API checks the same).
const ROLE_TEXT = {
  customer: {
    before: 'Wait until your orders are delivered or cancelled first.',
    back: 'Changed your mind later? Contact Sonic to reactivate it.',
  },
  rider: {
    before: 'End your shift and have Sonic settle all your shifts first.',
    back: 'Changed your mind later? Ask an operator to reactivate it.',
  },
  operator: {
    before: null,
    back: 'Changed your mind later? Ask the admin to reactivate it.',
  },
}

// "Delete account" on the customer, rider and operator profile pages (not the admin: the system needs its admin).
// The account is not erased: it becomes inactive, so orders, shifts and records stay correct. The password is asked
// again. After it worked the person is logged out and sent to loginPath.
export default function DeleteAccount({ loginPath }) {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const text = ROLE_TEXT[user.role]
  if (!text) return null

  function openSheet() {
    setPassword('')
    setError('')
    setOpen(true)
  }

  async function handleDelete(e) {
    e.preventDefault()
    if (!password) return setError('Type your password to confirm.')
    setDeleting(true)
    const result = await deleteOwnAccount({ password })
    setDeleting(false)
    if (result.error === 'wrong_password') return setError('That password is wrong.')
    afterDelete(result)
  }

  // An account made with Google has no password: the person confirms with the same Google account instead.
  async function deleteWithGoogle(credential) {
    setError('')
    setDeleting(true)
    const result = await deleteOwnAccount({ google_credential: credential })
    setDeleting(false)
    if (result.error === 'wrong_google') return setError('Choose the Google account you log in with.')
    afterDelete(result)
  }

  function afterDelete(result) {
    // active_orders, shift_open, unsettled_shift: the API says what to finish first
    if (result.error) return setError(errorText(result, result.message))
    signOut() // the account can't be used any more
    navigate(loginPath)
  }

  return (
    <>
      <section aria-labelledby="delete-title" className="flex flex-col gap-2 rounded-xl border border-red-200 bg-white p-4">
        <h2 id="delete-title" className="font-display text-base font-semibold text-red-700">
          Delete account
        </h2>
        <p className="text-small text-sonic-muted">
          You will be logged out and can no longer log in. Your past orders and records stay. {text.before} {text.back}
        </p>
        <Button variant="danger-outline" size="sm" className="self-start" onClick={openSheet}>
          <Trash2 className="size-4" aria-hidden="true" />
          Delete my account
        </Button>
      </section>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        icon={Trash2}
        title="Delete your account?"
        description={`You will be logged out and can no longer log in. ${text.back}`}
      >
        {user.has_password === false ? (
          <div className="flex flex-col gap-4">
            <p className="text-small text-sonic-muted">To confirm it is you, continue with the Google account you log in with.</p>
            {deleting ? <p className="text-center text-small">Deleting…</p> : <GoogleButton onCredential={deleteWithGoogle} />}
            {error && (
              <p role="alert" className="text-small font-medium text-red-600">
                {error}
              </p>
            )}
            <Button variant="secondary" fullWidth onClick={() => setOpen(false)}>
              Keep my account
            </Button>
          </div>
        ) : (
        <form onSubmit={handleDelete} noValidate className="flex flex-col gap-4">
          <Input
            label="Your password"
            id="delete-password"
            type="password"
            icon={Lock}
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setError('')
            }}
            error={error}
          />
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="submit" variant="danger" fullWidth disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete my account'}
            </Button>
            <Button variant="secondary" fullWidth onClick={() => setOpen(false)}>
              Keep my account
            </Button>
          </div>
        </form>
        )}
      </BottomSheet>
    </>
  )
}
