import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Store, Tag, UtensilsCrossed } from 'lucide-react'
import Input from '@shared/components/Input'
import { formatMoney } from '@shared/utils/format'

const MAX_RESTAURANTS = 4
const MAX_CUISINES = 3

// Home's search box with live suggestions in a dropdown while typing (like Grab/Foodpanda):
// - Restaurants and Cuisines: matched in the browser, from the lists Home already loaded.
// - Dishes: `dishes` = Home's latest answer from GET /api/search/items ({ text, items }), because Home doesn't
//   load every menu. Home asks the server (not this box) since it also uses the answer to filter its list.
// Picking a restaurant or a dish opens that restaurant; picking a cuisine selects its filter chip.
// Keyboard: ↓ ↑ move through the suggestions, Enter picks one, Esc closes the list.
// (ARIA "combobox" pattern, so screen readers announce the suggestions too.)
export default function SearchBox({ value, onChange, restaurants, cuisines, dishes, onPickCuisine }) {
  const navigate = useNavigate()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1) // index of the highlighted suggestion, -1 = none

  const text = value.trim().toLowerCase()

  // Build one flat list of suggestions (easy to move through with the arrow keys), each with its group name.
  const suggestions =
    text.length === 0
      ? []
      : [
          ...restaurants
            .filter((r) => r.name.toLowerCase().includes(text))
            .slice(0, MAX_RESTAURANTS)
            .map((r) => ({ group: 'Restaurants', key: `r${r.restaurant_id}`, restaurant: r })),
          ...cuisines
            .filter((c) => c.cuisine_name.toLowerCase().includes(text))
            .slice(0, MAX_CUISINES)
            .map((c) => ({ group: 'Cuisines', key: `c${c.cuisine_id}`, cuisine: c.cuisine_name })),
          ...(dishes.text === text ? dishes.items : []).map((d) => ({ group: 'Dishes', key: `d${d.item_id}`, dish: d })),
        ]
  const searchingDishes = text.length >= 2 && dishes.text !== text
  const showList = open && text.length > 0

  function pick(s) {
    setOpen(false)
    setActive(-1)
    if (s.cuisine) onPickCuisine(s.cuisine)
    else navigate(`/customer/restaurants/${(s.restaurant ?? s.dish).restaurant_id}`)
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      if (suggestions.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (i + step + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter') {
      if (showList && suggestions[active]) pick(suggestions[active])
      else setOpen(false) // plain Enter: keep the filtered restaurant list below
    } else if (e.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <div className="relative z-30">
      <Input
        label="Search restaurants or food"
        hideLabel
        id="search"
        icon={Search}
        placeholder="Search restaurants or food"
        autoComplete="off"
        enterKeyHint="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        onClear={() => {
          onChange('')
          setActive(-1)
        }}
      />

      {showList && (
        // onMouseDown + preventDefault: clicking a suggestion must not blur the input first (that would close the list)
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full mt-2 max-h-[60vh] overflow-y-auto rounded-xl bg-white py-2 shadow-[0_8px_24px_rgba(11,16,51,0.14)]"
        >
          <ul id={listId} role="listbox" aria-label="Search suggestions">
            {suggestions.map((s, i) => (
              <li key={s.key} role="presentation">
                {(i === 0 || suggestions[i - 1].group !== s.group) && (
                  <p role="presentation" className="px-4 pt-2 pb-1 text-caption font-semibold tracking-wide text-sonic-muted uppercase">
                    {s.group}
                  </p>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onClick={() => pick(s)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 ${i === active ? 'bg-sonic-blue-50' : ''}`}
                >
                  <Suggestion suggestion={s} text={text} />
                </div>
              </li>
            ))}
          </ul>
          {searchingDishes && <p className="px-4 py-2 text-small text-sonic-muted">Looking for dishes…</p>}
          {!searchingDishes && suggestions.length === 0 && (
            <p className="px-4 py-3 text-small text-sonic-muted">No matches for “{value.trim()}”</p>
          )}
        </div>
      )}
    </div>
  )
}

// One row of the dropdown: icon or logo, the name with the typed part in bold, and a short detail line.
function Suggestion({ suggestion: s, text }) {
  if (s.restaurant) {
    const r = s.restaurant
    return (
      <>
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sonic-blue-50">
          {r.logo_url ? (
            <img src={r.logo_url} alt="" className="size-full object-cover" />
          ) : (
            <Store className="size-5 text-sonic-blue" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0">
          <Highlight name={r.name} text={text} />
          <span className={`block text-caption ${r.open_status === 'open' ? 'text-green-600' : 'text-red-600'}`}>
            {r.open_status === 'open' ? 'Open' : 'Closed'}
            {r.cuisines.length > 0 && <span className="text-sonic-muted"> · {r.cuisines.join(', ')}</span>}
          </span>
        </span>
      </>
    )
  }
  if (s.cuisine) {
    return (
      <>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sonic-blue-50">
          <Tag className="size-5 text-sonic-blue" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <Highlight name={s.cuisine} text={text} />
          <span className="block text-caption text-sonic-muted">Show all {s.cuisine} places</span>
        </span>
      </>
    )
  }
  const d = s.dish
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sonic-blue-50">
        <UtensilsCrossed className="size-5 text-sonic-blue" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <Highlight name={d.name} text={text} />
        <span className="block truncate text-caption text-sonic-muted">at {d.restaurant_name}</span>
      </span>
      <span className="shrink-0 font-display text-small font-bold text-sonic-blue">{formatMoney(d.price)}</span>
    </>
  )
}

// The name with the part the customer typed in bold, e.g. "Taro <b>Milk Tea</b>".
function Highlight({ name, text }) {
  const at = name.toLowerCase().indexOf(text)
  if (at === -1) return <span className="block truncate text-body text-sonic-ink">{name}</span>
  return (
    <span className="block truncate text-body text-sonic-ink">
      {name.slice(0, at)}
      <strong className="font-semibold text-sonic-blue">{name.slice(at, at + text.length)}</strong>
      {name.slice(at + text.length)}
    </span>
  )
}
