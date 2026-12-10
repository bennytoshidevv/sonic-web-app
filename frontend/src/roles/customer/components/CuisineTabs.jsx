import { LayoutGrid, UtensilsCrossed } from 'lucide-react'
import { ALL_CUISINES as ALL } from '@shared/utils/cuisines'

// Food category tabs on the Home page: a square photo with rounded corners and the name under it, in one row that scrolls sideways.
// options: [{ cuisine_name, image_url }] ('All' is added first here). value: the selected name ('All' = every restaurant).
// The photos are uploaded by staff (Restaurants > Food categories); a category without one shows a plain icon.


export default function CuisineTabs({ options, value, onChange }) {
  return (
    <div
      className="scrollbar-none relative -mx-4 flex gap-2 overflow-x-auto px-4 py-2 md:mx-0 md:px-0"
      role="group"
      aria-label="Food categories"
    >
      {[{ cuisine_name: ALL, image_url: null }, ...options].map(({ cuisine_name: name, image_url }) => {
        const selected = value === name
        const Icon = name === ALL ? LayoutGrid : UtensilsCrossed
        return (
          <button
            key={name}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(name)}
            className="group flex w-24 shrink-0 flex-col items-center gap-2 rounded-2xl p-1 md:w-28 focus-visible:outline-2 focus-visible:outline-sonic-blue"
          >
            <span
              className={`flex size-22 items-center justify-center overflow-hidden rounded-2xl shadow-sm transition md:size-26 ${
                selected ? 'ring-2 ring-sonic-blue ring-offset-2' : 'ring-1 ring-sonic-border group-hover:ring-sonic-blue/40'
              } ${image_url ? 'bg-sonic-bg' : selected ? 'bg-sonic-blue text-white' : 'bg-sonic-blue-50 text-sonic-blue'}`}
            >
              {image_url ? (
                <img src={image_url} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <Icon className="size-8" aria-hidden="true" />
              )}
            </span>
            <span
              className={`text-center text-small leading-tight ${selected ? 'font-semibold text-sonic-blue' : 'font-medium text-sonic-ink'}`}
            >
              {name}
            </span>
          </button>
        )
      })}
    </div>
  )
}
