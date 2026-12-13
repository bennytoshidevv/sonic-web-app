import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bike, ChevronRight, KeyRound, LogOut, Mail, Pencil, Phone, ShieldCheck, UserRound, Zap } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import DeleteAccount from '@shared/components/DeleteAccount'
import PasswordForm from '@shared/components/PasswordForm'
import ProfileForm from '@shared/components/ProfileForm'
import Toast from '@shared/components/Toast'
import { useAuth } from '@shared/auth/AuthContext'
import { changePassword, getRiderDashboard, updateUserProfile } from '@api'
import { errorText } from '@shared/utils/errors'
import { formatPhoneNumber } from '@shared/utils/format'

const ROLE_LABELS = { admin: 'Admin', operator: 'Operator', rider: 'Rider' }

// "Maria Santos" → "MS"
function initials(name) {
  const words = name.trim().split(/\s+/)
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
}

// My profile for riders, operators and the admin (/rider/profile, /operator/profile, /admin/profile), opened from the
// round initials button in the top bar. Riders also see their vehicle and plate number (from their rider profile).
// Shows the account details and holds Edit profile, Change password and Log out (they used to be in the top bar).
// Riders and operators can also delete their own account (DeleteAccount). The admin can't: the system needs its admin.
// loginPath: where to go after logging out. logoutNote: extra line in the log-out question (riders: the shift stays open).
export default function AccountProfile({ loginPath, logoutNote }) {
  const navigate = useNavigate()
  const { user, signIn, signOut } = useAuth()
  const [sheet, setSheet] = useState(null) // 'profile' | 'password' | 'logout' | null
  const [vehicle, setVehicle] = useState(null) // riders: { vehicle_type, plate_number }
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // Riders: the vehicle comes with the dashboard data (rider_profiles), not with the logged-in user.
  useEffect(() => {
    if (user.role !== 'rider') return
    getRiderDashboard().then((data) => {
      if (data?.profile) setVehicle({ vehicle_type: data.profile.vehicle_type, plate_number: data.profile.plate_number })
    })
  }, [user.role])

  function showToast(message) {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2500)
  }

  async function saveProfile(values) {
    const result = await updateUserProfile(values)
    if (!result.error) {
      signIn(result.user) // keep the name in the top bar up to date
      setSheet(null)
      showToast('Profile saved')
    } else if (result.error !== 'email_taken') {
      showToast(errorText(result, result.message))
    }
    return result
  }

  async function savePassword(current, next) {
    const result = await changePassword(current, next)
    if (!result.error) {
      setSheet(null)
      showToast(user.has_password === false ? 'Password set' : 'Password changed')
      signIn({ ...user, has_password: true })
    } else if (result.error !== 'wrong_password') {
      showToast(errorText(result, result.message)) // wrong_password is shown inside the form
    }
    return result
  }

  function handleLogout() {
    signOut()
    navigate(loginPath)
  }

  const memberSince = user.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null
  const rowClass =
    'flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-sonic-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sonic-blue'

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <h1 className="font-display text-h1 font-bold">My profile</h1>

      {/* Account card */}
      <section aria-label="Account" className="rounded-xl bg-white p-5 shadow-card md:p-6">
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="flex size-16 shrink-0 items-center justify-center rounded-full bg-linear-135 from-sonic-blue to-sonic-violet font-display text-h3 font-bold text-white shadow-card"
          >
            {initials(user.full_name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-h2 font-bold">{user.full_name}</p>
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-sonic-blue-50 px-3 py-1 text-caption font-semibold text-sonic-blue">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {ROLE_LABELS[user.role] || user.role}
            </span>
          </div>
        </div>

        <dl className="mt-5 divide-y divide-sonic-border border-t border-sonic-border">
          {[
            { Icon: UserRound, label: 'Full name', value: user.full_name },
            { Icon: Mail, label: 'Email address', value: user.email },
            { Icon: Phone, label: 'Contact number', value: formatPhoneNumber(user.contact_number) },
            ...(vehicle
              ? [{ Icon: Bike, label: 'Vehicle', value: [vehicle.vehicle_type, vehicle.plate_number].filter(Boolean).join(' · ') }]
              : []),
          ].map(({ Icon, label, value }) => (
            <div key={label} className="flex items-start gap-3 py-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-caption font-medium text-sonic-muted">{label}</dt>
                <dd className="truncate text-body">{value}</dd>
              </div>
            </div>
          ))}
        </dl>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {memberSince && (
            <span className="flex items-center gap-1.5 text-caption font-medium text-sonic-muted">
              <Zap className="size-3.5 fill-sonic-bolt text-amber-500" aria-hidden="true" />
              With Sonic since {memberSince}
            </span>
          )}
          <Button variant="secondary" size="sm" onClick={() => setSheet('profile')}>
            <Pencil className="size-4" aria-hidden="true" />
            Edit profile
          </Button>
        </div>
      </section>

      {/* Settings */}
      <section aria-labelledby="settings-title" className="flex flex-col gap-3">
        <h2 id="settings-title" className="font-display text-h3 font-bold">
          Settings
        </h2>
        <div className="overflow-hidden rounded-xl bg-white shadow-card">
          <button type="button" onClick={() => setSheet('password')} className={rowClass}>
            <span className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-sonic-blue-50 text-sonic-blue">
                <KeyRound className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-display text-small font-semibold">{user.has_password === false ? 'Set a password' : 'Change password'}</span>
                <span className="block text-small text-sonic-muted">Keep your account secure</span>
              </span>
            </span>
            <ChevronRight className="size-5 text-sonic-muted" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSheet('logout')}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-red-600 bg-white font-display font-semibold text-red-600 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          <LogOut className="size-5" aria-hidden="true" />
          Log out
        </button>
      </section>

      <DeleteAccount loginPath={loginPath} />

      <BottomSheet open={sheet === 'profile'} onClose={() => setSheet(null)} icon={Pencil} title="Edit profile">
        {sheet === 'profile' && <ProfileForm user={user} onSave={saveProfile} onCancel={() => setSheet(null)} />}
      </BottomSheet>

      <BottomSheet open={sheet === 'password'} onClose={() => setSheet(null)} icon={KeyRound} title={user.has_password === false ? 'Set a password' : 'Change password'}>
        {sheet === 'password' && <PasswordForm hasPassword={user.has_password !== false} onSave={savePassword} onCancel={() => setSheet(null)} />}
      </BottomSheet>

      <BottomSheet open={sheet === 'logout'} onClose={() => setSheet(null)} icon={LogOut} title="Log out?" description={logoutNote}>
        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button variant="danger" fullWidth autoFocus onClick={handleLogout}>
            Log out
          </Button>
          <Button variant="secondary" fullWidth onClick={() => setSheet(null)}>
            Stay logged in
          </Button>
        </div>
      </BottomSheet>

      <Toast message={toast} />
    </div>
  )
}
