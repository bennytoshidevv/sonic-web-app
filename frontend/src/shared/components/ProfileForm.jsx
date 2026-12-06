import { useState } from 'react'
import { Mail, Phone, User } from 'lucide-react'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import { isValidEmail, isValidPhMobile } from '@shared/utils/validate'

// Edit name, email and contact number (users table). Used by the customer Profile and the staff profile pages.
// onSave({ full_name, email, contact_number }) returns the API result; email_taken is shown under the email box.
export default function ProfileForm({ user, onSave, onCancel }) {
  const [form, setForm] = useState({
    full_name: user.full_name,
    email: user.email,
    contact_number: user.contact_number.replace(/^0/, ''), // digits after +63
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  function handleChange(e) {
    const { name } = e.target
    let { value } = e.target
    if (name === 'contact_number') value = value.replace(/\D/g, '').replace(/^0/, '').slice(0, 10)
    setForm({ ...form, [name]: value })
    setErrors({ ...errors, [name]: '' })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = {}
    if (!form.full_name.trim()) found.full_name = 'Full name is required.'
    if (!form.email.trim()) found.email = 'Email is required.'
    else if (!isValidEmail(form.email)) found.email = 'Enter a valid email address.'
    if (!form.contact_number) found.contact_number = 'Contact number is required.'
    else if (!isValidPhMobile(form.contact_number)) found.contact_number = 'Enter a 10-digit mobile number starting with 9.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    const result = await onSave({ ...form, contact_number: '0' + form.contact_number })
    setSaving(false)
    if (result.error === 'email_taken') setErrors({ email: 'This email is already used by another account.' })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input label="Full name" id="full_name" icon={User} autoComplete="name" required value={form.full_name} onChange={handleChange} error={errors.full_name} />
      <Input label="Email address" id="email" type="email" icon={Mail} autoComplete="email" required value={form.email} onChange={handleChange} error={errors.email} />
      <Input
        label="Contact number"
        id="contact_number"
        type="tel"
        inputMode="numeric"
        icon={Phone}
        prefix="+63"
        autoComplete="tel-national"
        required
        value={form.contact_number}
        onChange={handleChange}
        error={errors.contact_number}
      />
      <div className="mt-1 flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
