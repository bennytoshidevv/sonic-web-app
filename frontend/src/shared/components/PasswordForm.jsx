import { useState } from 'react'
import { Lock } from 'lucide-react'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'

// Change password form: current password, new password (min 8, same rule as the API), confirm.
// Used by the customer Profile and the rider / operator / admin profile page (AccountProfile).
//   onSave(current, next) -> the API result; { error: 'wrong_password' } is shown under the first field
//   hasPassword = false: an account made with Google sets its first password (no "Current password" field)
export default function PasswordForm({ onSave, onCancel, hasPassword = true }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
    setErrors({ ...errors, [e.target.name]: '' })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = {}
    if (hasPassword && !form.current_password) found.current_password = 'Please enter your current password.'
    if (!form.new_password) found.new_password = 'Please enter a new password.'
    else if (form.new_password.length < 8) found.new_password = 'Password must be at least 8 characters.'
    else if (form.new_password === form.current_password) found.new_password = 'Use a different password from your current one.'
    if (!form.confirm_password) found.confirm_password = 'Please confirm your new password.'
    else if (form.confirm_password !== form.new_password) found.confirm_password = 'Passwords do not match.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    const result = await onSave(hasPassword ? form.current_password : undefined, form.new_password)
    setSaving(false)
    if (result.error === 'wrong_password') setErrors({ current_password: 'Your current password is incorrect.' })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {!hasPassword && (
        <p className="rounded-lg bg-sonic-bg px-3 py-2 text-small text-sonic-muted">
          You sign in with Google. A password lets you also log in with your email and password.
        </p>
      )}
      {hasPassword && <Input label="Current password" id="current_password" type="password" icon={Lock} autoComplete="current-password" required value={form.current_password} onChange={handleChange} error={errors.current_password} />}
      <Input label="New password" id="new_password" type="password" icon={Lock} autoComplete="new-password" required hint="At least 8 characters" value={form.new_password} onChange={handleChange} error={errors.new_password} />
      <Input label="Confirm new password" id="confirm_password" type="password" icon={Lock} autoComplete="new-password" required value={form.confirm_password} onChange={handleChange} error={errors.confirm_password} />
      <div className="mt-1 flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving}>
          {saving ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
