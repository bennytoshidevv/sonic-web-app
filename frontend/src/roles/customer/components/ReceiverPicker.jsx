import { Phone, User, UserRound, Users } from 'lucide-react'
import Input from '@shared/components/Input'
import { formatPhoneNumber } from '@shared/utils/format'

// "Who will receive the order?" at checkout. Sometimes the person who orders is not the one at the address
// (e.g. ordering for a parent at home): then the rider needs that person's name and number.
//   user:     the logged-in customer (shown for "Me")
//   value:    { someoneElse, name, digits }  (digits = the 10 digits typed after +63, e.g. 9171234567)
//   onChange: receives the new value
//   errors:   { name, digits } messages from the checkout's check
export default function ReceiverPicker({ user, value, onChange, errors = {} }) {
  const option = (someoneElse, Icon, title, text) => {
    const selected = value.someoneElse === someoneElse
    return (
      <label
        className={`flex min-h-14 flex-1 cursor-pointer items-center gap-3 rounded-xl p-3 transition ${
          selected ? 'bg-sonic-blue-50 ring-1 ring-sonic-blue' : 'bg-sonic-bg hover:bg-sonic-blue-50/60'
        }`}
      >
        <input
          type="radio"
          name="receiver"
          checked={selected}
          onChange={() => onChange({ ...value, someoneElse })}
          className="size-4 accent-sonic-blue"
        />
        <Icon className="size-5 shrink-0 text-sonic-blue" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block font-display text-small font-semibold text-sonic-ink">{title}</span>
          <span className="block truncate text-caption text-sonic-muted">{text}</span>
        </span>
      </label>
    )
  }

  return (
    <section aria-labelledby="receiver-title" className="rounded-xl bg-white p-4 shadow-card md:p-6">
      <h2 id="receiver-title" className="font-display text-h3 font-semibold">
        Who will receive the order?
      </h2>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-labelledby="receiver-title">
        {option(false, UserRound, 'Me', `${user?.full_name || 'You'} · ${formatPhoneNumber(user?.contact_number || '')}`)}
        {option(true, Users, 'Someone else', 'A family member, friend or co-worker')}
      </div>
      {value.someoneElse && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input
            label="Receiver's name"
            id="receiver_name"
            icon={User}
            placeholder="e.g. Juan Dela Cruz"
            required
            maxLength={100}
            autoComplete="off"
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            error={errors.name}
          />
          <Input
            label="Receiver's mobile number"
            id="receiver_contact"
            icon={Phone}
            prefix="+63"
            type="tel"
            inputMode="numeric"
            placeholder="9171234567"
            required
            maxLength={10}
            autoComplete="off"
            value={value.digits}
            onChange={(e) => onChange({ ...value, digits: e.target.value.replace(/\D/g, '').replace(/^0/, '') })}
            error={errors.digits}
            hint="The rider calls or texts this number on arrival."
          />
        </div>
      )}
    </section>
  )
}
