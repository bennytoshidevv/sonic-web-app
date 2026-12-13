import { useState } from 'react'
import { Copy, ListPlus, Plus, Trash2, X } from 'lucide-react'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import { newGroup, newOption, toEditableGroups } from '@shared/utils/menu'

// Suggestions for a new group: the name, and the first choices (Drink type comes with Iced and Hot)
const SUGGESTIONS = [
  { name: 'Flavor', options: [''] },
  { name: 'Drink type', options: ['Iced', 'Hot'] },
  { name: 'Sides', options: [''] },
  { name: 'Add-ons', options: [''] },
]

// The "Choices" part of the staff item form: groups such as Flavor, Drink type, Sides or Add-ons, each with its choices
// and an optional extra price. "Pick 1" = the customer chooses one; "Pick up to N" = several. Required = they must choose.
// Staff add, edit and delete groups and choices here; nothing is saved until "Save item".
//   groups / onChange: the form's groups (toEditableGroups() in shared/utils/menu.js)
//   copyFrom: other items of this restaurant that have choices, for "Copy choices from another item"
export default function OptionGroupsEditor({ groups, onChange, copyFrom, error }) {
  const [copyId, setCopyId] = useState('')

  const changeGroup = (key, change) => onChange(groups.map((g) => (g.key === key ? { ...g, ...change } : g)))
  const changeOption = (group, optionKey, change) =>
    changeGroup(group.key, { options: group.options.map((o) => (o.key === optionKey ? { ...o, ...change } : o)) })

  function copyChoices() {
    const source = copyFrom.find((i) => i.item_id === Number(copyId))
    if (!source) return
    onChange([...groups, ...toEditableGroups(source.option_groups, true)])
    setCopyId('')
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-sonic-border p-3">
      <legend className="px-1 text-body font-medium">Choices (optional)</legend>
      <p className="text-small text-sonic-muted">
        Flavor, drink type (iced / hot), sides or add-ons. Customers pick them when they tap the item. An extra price is
        added to the item price (leave it empty for free).
      </p>

      {groups.map((group, index) => (
        <div key={group.key} className="flex flex-col gap-3 rounded-xl bg-sonic-bg p-3">
          <div className="flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-small font-medium">Group {index + 1}</span>
              <input
                value={group.name}
                maxLength={60}
                placeholder="e.g. Flavor"
                onChange={(e) => changeGroup(group.key, { name: e.target.value })}
                className="h-11 rounded-xl border border-sonic-border bg-white px-3 text-base outline-none focus:border-sonic-blue focus:ring-3 focus:ring-sonic-blue/25 md:text-body"
              />
            </label>
            <button
              type="button"
              onClick={() => onChange(groups.filter((g) => g.key !== group.key))}
              aria-label={`Delete the group ${group.name || index + 1}`}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-red-600 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-sonic-blue"
            >
              <Trash2 className="size-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={group.required}
                onChange={(e) => changeGroup(group.key, { required: e.target.checked })}
                className="size-4 accent-sonic-blue"
              />
              Required
            </label>
            <label className="flex items-center gap-2">
              Customer picks
              <select
                value={group.many ? String(group.max) : '1'}
                onChange={(e) => changeGroup(group.key, e.target.value === '1' ? { many: false } : { many: true, max: Number(e.target.value) })}
                className="h-9 rounded-lg border border-sonic-border bg-white px-2 outline-none focus:border-sonic-blue"
              >
                <option value="1">1 only</option>
                {Array.from({ length: Math.max(group.options.length - 1, 0) }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    up to {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <ul className="flex flex-col gap-2">
            {group.options.map((option) => (
              <li key={option.key} className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2">
                <input
                  value={option.name}
                  maxLength={60}
                  placeholder="Choice, e.g. Chocolate"
                  aria-label="Choice name"
                  onChange={(e) => changeOption(group, option.key, { name: e.target.value })}
                  className="h-10 min-w-0 flex-1 basis-40 rounded-lg border border-sonic-border px-3 text-base outline-none focus:border-sonic-blue md:text-body"
                />
                <span className="flex h-10 w-32 shrink-0 items-center rounded-lg border border-sonic-border px-2 focus-within:border-sonic-blue">
                  <span className="shrink-0 whitespace-nowrap text-sonic-muted">+₱</span>
                  <input
                    value={option.extra_price}
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Extra price of ${option.name || 'this choice'}`}
                    onChange={(e) => changeOption(group, option.key, { extra_price: e.target.value.replace(/[^\d.]/g, '') })}
                    className="w-full min-w-0 bg-transparent pl-1 text-base outline-none md:text-body"
                  />
                </span>
                <label className="flex items-center gap-1.5 text-small">
                  <input
                    type="checkbox"
                    checked={option.is_available}
                    onChange={(e) => changeOption(group, option.key, { is_available: e.target.checked })}
                    className="size-4 accent-sonic-blue"
                  />
                  In stock
                </label>
                <button
                  type="button"
                  onClick={() => changeGroup(group.key, { options: group.options.filter((o) => o.key !== option.key) })}
                  aria-label={`Delete the choice ${option.name || ''}`}
                  className="flex size-9 items-center justify-center rounded-full text-sonic-muted transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-sonic-blue"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div>
            <Button variant="secondary" size="sm" onClick={() => changeGroup(group.key, { options: [...group.options, newOption()] })}>
              <Plus className="size-4" aria-hidden="true" />
              Add a choice
            </Button>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-small font-medium">
          <ListPlus className="size-4 text-sonic-blue" aria-hidden="true" />
          Add a group:
        </span>
        {SUGGESTIONS.map((s) => (
          <Chip key={s.name} onClick={() => onChange([...groups, newGroup(s.name, s.options)])}>
            {s.name}
          </Chip>
        ))}
        <Chip onClick={() => onChange([...groups, newGroup()])}>Other…</Chip>
      </div>

      {copyFrom.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={copyId}
            onChange={(e) => setCopyId(e.target.value)}
            aria-label="Item to copy choices from"
            className="h-10 min-w-0 flex-1 rounded-lg border border-sonic-border bg-white px-2 text-small outline-none focus:border-sonic-blue"
          >
            <option value="">Copy choices from another item…</option>
            {copyFrom.map((i) => (
              <option key={i.item_id} value={i.item_id}>
                {i.name} ({i.option_groups.map((g) => g.name).join(', ')})
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" disabled={!copyId} onClick={copyChoices}>
            <Copy className="size-4" aria-hidden="true" />
            Copy
          </Button>
        </div>
      )}

      {error && <p className="text-small font-medium text-red-600">{error}</p>}
    </fieldset>
  )
}
