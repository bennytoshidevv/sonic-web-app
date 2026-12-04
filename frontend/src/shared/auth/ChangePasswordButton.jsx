import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { KeyRound } from 'lucide-react'
import { changePassword } from '@api'
import BottomSheet from '@shared/components/BottomSheet'
import PasswordForm from '@shared/components/PasswordForm'
import Toast from '@shared/components/Toast'
import { errorText } from '@shared/utils/errors'

// "Change password" in the top bar of the admin, operator and rider screens (customers have it on their Profile page).
// Needed most by the first admin of a blank start, who logs in with the password set by `npm run db:reset`.
// Opens the same form as the customer Profile page; the API checks the current password.
// The sheet is drawn at the end of <body> (createPortal): the top bar uses backdrop-blur, which would otherwise trap a
// "fixed" sheet inside the bar and cut it off.
export default function ChangePasswordButton() {
  const [open, setOpen] = useState(false)
  const [toast, setToast] = useState('')

  // Hide the toast again after a few seconds
  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  async function save(current, next) {
    const result = await changePassword(current, next)
    if (!result.error) {
      setOpen(false)
      setToast('Password changed')
    } else if (result.error !== 'wrong_password') {
      setToast(errorText(result, result.message)) // wrong_password is shown inside the form
    }
    return result
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 font-display text-small font-semibold text-sonic-muted transition hover:bg-sonic-blue-50 hover:text-sonic-blue focus-visible:outline-2 focus-visible:outline-sonic-blue"
      >
        <KeyRound className="size-5" aria-hidden="true" />
        <span className="hidden md:inline">Change password</span>
        <span className="sr-only md:hidden">Change password</span>
      </button>
      {createPortal(
        <>
          <BottomSheet open={open} onClose={() => setOpen(false)} icon={KeyRound} title="Change password">
            {open && <PasswordForm onSave={save} onCancel={() => setOpen(false)} />}
          </BottomSheet>
          <Toast message={toast} />
        </>,
        document.body,
      )}
    </>
  )
}
