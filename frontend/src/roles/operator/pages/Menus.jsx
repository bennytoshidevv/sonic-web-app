import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, ArrowDown, ArrowUp, ChevronRight, CopyPlus, FolderPlus, Info, Layers, Pencil, Plus, Search, Tag, UtensilsCrossed } from 'lucide-react'
import BottomSheet from '@shared/components/BottomSheet'
import Button from '@shared/components/Button'
import Chip from '@shared/components/Chip'
import EmptyState from '@shared/components/EmptyState'
import Input from '@shared/components/Input'
import Select from '@shared/components/Select'
import StatusBadge from '@shared/components/StatusBadge'
import Toast from '@shared/components/Toast'
import {
  archiveMenuItem,
  getMenuForStaff,
  getRestaurantsForStaff,
  moveMenuCategory,
  saveMenuCategory,
  saveMenuItem,
  setMenuItemAvailable,
} from '@api'
import { errorText } from '@shared/utils/errors'
import { formatMoney } from '@shared/utils/format'
import PhotoPicker from '@operator/components/PhotoPicker'
import { MENU_PHOTO } from '@shared/utils/photo'
import { groupsProblem, menuCards, toEditableGroups, toSavedGroups } from '@shared/utils/menu'
import OptionGroupsEditor from '@operator/components/OptionGroupsEditor'
import PageSkeleton from '@shared/components/Skeleton'

// Small on/off switch for "available" (is_available = false means sold out)
function AvailabilitySwitch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="flex items-center gap-2">
      <span className={`relative h-6 w-11 rounded-full transition ${checked ? 'bg-green-600' : 'bg-sonic-border'}`}>
        <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-card transition ${checked ? 'translate-x-5' : ''}`} />
      </span>
      <span className={`text-caption font-semibold ${checked ? 'text-green-700' : 'text-red-600'}`}>{checked ? 'Available' : 'Sold out'}</span>
    </button>
  )
}

// "Dish (size)", the item name a new size gets: "Americano (22oz)"
const sizeItemName = (dish, size) => (size.trim() ? `${dish.trim()} (${size.trim()})` : dish.trim())

// Add/edit a menu item.
// sizeOf: "Add another size" of this item: a NEW item with the same dish name, category, description and photo
// already filled in, so staff only type the size and price. When sizeOf is not a dish with sizes yet, the form also
// asks for ITS size (firstSize), and both are saved: they become one dish.
function ItemForm({ item, sizeOf, categories, defaultCategoryId, copyFrom, onSave, onCancel }) {
  const base = item || sizeOf
  const [form, setForm] = useState({
    name: item?.name || '',
    menu_category_id: String(base?.menu_category_id || defaultCategoryId || ''),
    price: item ? String(item.price) : '',
    description: base?.description || '',
    is_available: item ? item.is_available : true,
    photo_url: base?.photo_url || '',
    // Sizes of one dish: items with the same dish name in one category are one card for customers
    variant_group: base?.variant_group || (sizeOf ? sizeOf.name : ''),
    variant_name: item?.variant_name || '',
  })
  // Choices (flavor, drink type, sides, add-ons). A new size starts with the choices of the size it was added to.
  const [groups, setGroups] = useState(() => toEditableGroups(base?.option_groups ?? [], !item))
  const [firstSize, setFirstSize] = useState('') // size of sizeOf when it was a single item
  const [nameTouched, setNameTouched] = useState(!sizeOf) // adding a size: the name follows "Dish (size)" until typed
  const needsFirstSize = Boolean(sizeOf && !sizeOf.variant_group)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  function handleChange(e) {
    let { value } = e.target
    if (e.target.name === 'price') value = value.replace(/[^\d.]/g, '')
    const next = { ...form, [e.target.name]: value }
    if (e.target.name === 'name') setNameTouched(true)
    else if (!nameTouched && ['variant_group', 'variant_name'].includes(e.target.name)) next.name = sizeItemName(next.variant_group, next.variant_name)
    setForm(next)
    setErrors({ ...errors, [e.target.name]: '' })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = {}
    if (!form.name.trim()) found.name = 'Item name is required.'
    if (!form.menu_category_id) found.menu_category_id = 'Choose a category.'
    if (!(Number(form.price) > 0)) found.price = 'Enter a price above ₱0.00.'
    if (form.variant_group.trim() && !form.variant_name.trim()) found.variant_name = 'Type the size, e.g. 16oz.'
    if (form.variant_name.trim() && !form.variant_group.trim()) found.variant_group = 'Type the dish name, e.g. Americano.'
    if (sizeOf && !form.variant_name.trim()) found.variant_name = 'Type the new size, e.g. 22oz.'
    if (needsFirstSize && !firstSize.trim()) found.firstSize = `Type the size of ${sizeOf.name}, e.g. 16oz.`
    if (needsFirstSize && firstSize.trim().toLowerCase() === form.variant_name.trim().toLowerCase()) found.variant_name = 'The two sizes must be different.'
    if (groupsProblem(groups)) found.groups = groupsProblem(groups)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setSaving(true)
    await onSave({
      item_id: item?.item_id,
      ...form,
      menu_category_id: Number(form.menu_category_id),
      price: Number(form.price),
      photo_url: form.photo_url || undefined, // no photo chosen: leave it out (the API keeps the current one)
      variant_group: form.variant_group.trim() || null,
      variant_name: form.variant_name.trim() || null,
      option_groups: toSavedGroups(groups),
    }, needsFirstSize ? { item: sizeOf, variant_group: form.variant_group.trim(), variant_name: firstSize.trim() } : null)
    setSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <PhotoPicker
        label="Item photo"
        folder="menu-items"
        fit={MENU_PHOTO}
        value={form.photo_url}
        onChange={(url) => setForm({ ...form, photo_url: url })}
        onUploading={setUploading}
      />
      <Input label="Item name" id="name" icon={UtensilsCrossed} required value={form.name} onChange={handleChange} error={errors.name} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Select label="Category" id="menu_category_id" icon={Tag} required value={form.menu_category_id} onChange={handleChange} error={errors.menu_category_id}>
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.menu_category_id} value={c.menu_category_id}>
              {c.category_name}
            </option>
          ))}
        </Select>
        <Input label="Price" id="price" inputMode="decimal" prefix="₱" placeholder="0.00" required value={form.price} onChange={handleChange} error={errors.price} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-body font-medium">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          rows={3}
          maxLength={200}
          value={form.description}
          onChange={handleChange}
          className="w-full resize-none rounded-xl border border-sonic-border p-3 text-base outline-none focus:border-sonic-blue focus:ring-3 focus:ring-sonic-blue/25 md:text-body"
        />
        <p className="text-right text-caption text-sonic-muted">{form.description.length}/200</p>
      </div>
      <fieldset className="flex flex-col gap-3 rounded-xl border border-sonic-border p-3">
        <legend className="px-1 text-body font-medium">{sizeOf ? 'The new size' : 'Sizes of one dish (optional)'}</legend>
        <p className="text-small text-sonic-muted">
          {sizeOf
            ? `A new size of ${form.variant_group || sizeOf.name}: type the size and its price. Customers see one card and choose the size.`
            : 'Sizes are separate items with their own price. Give them the same dish name (and category): customers see one card, e.g. "Americano · from ₱69.00", and choose the size.'}
        </p>
        {needsFirstSize && (
          <Input
            label={`Size of the existing "${sizeOf.name}" (${formatMoney(sizeOf.price)})`}
            id="firstSize"
            placeholder="e.g. 16oz, Regular, 1pc"
            maxLength={50}
            value={firstSize}
            onChange={(e) => {
              setFirstSize(e.target.value)
              setErrors({ ...errors, firstSize: '' })
            }}
            error={errors.firstSize}
          />
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <Input label="Dish name" id="variant_group" placeholder="e.g. Americano" maxLength={150} value={form.variant_group} onChange={handleChange} error={errors.variant_group} />
          <Input label={sizeOf ? 'New size' : 'Size'} id="variant_name" placeholder="e.g. 16oz, Large, 2pcs" maxLength={50} value={form.variant_name} onChange={handleChange} error={errors.variant_name} />
        </div>
      </fieldset>
      <OptionGroupsEditor
        groups={groups}
        onChange={(next) => {
          setGroups(next)
          setErrors({ ...errors, groups: '' })
        }}
        copyFrom={copyFrom.filter((other) => other.item_id !== item?.item_id)}
        error={errors.groups}
      />
      <div className="flex items-center justify-between gap-3 rounded-xl bg-sonic-bg p-3">
        <span>
          <span className="block text-body font-medium">Available for ordering</span>
          <span className="block text-small text-sonic-muted">Switch off when it runs out (shows as Sold out)</span>
        </span>
        <AvailabilitySwitch checked={form.is_available} onChange={(value) => setForm({ ...form, is_available: value })} label="Available for ordering" />
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-sonic-blue-50 p-3 text-small">
        <Info className="mt-0.5 size-4 shrink-0 text-sonic-blue" aria-hidden="true" />
        Price changes (and choice prices) apply to new carts. Orders already placed keep the prices and choices they were placed with.
      </p>
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button type="submit" fullWidth disabled={saving || uploading}>
          {saving ? 'Saving…' : uploading ? 'Uploading photo…' : 'Save item'}
        </Button>
        <Button variant="secondary" fullWidth onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

// "₱69.00 – ₱79.00": the price range of a dish's sizes (one price when they are all the same)
function priceRange(sizes) {
  const prices = sizes.map((s) => Number(s.price))
  const low = Math.min(...prices)
  const high = Math.max(...prices)
  return low === high ? formatMoney(low) : `${formatMoney(low)} – ${formatMoney(high)}`
}

// Small "3 sizes" badge: the indicator that a menu item is a dish with sizes
function SizesBadge({ count }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sonic-blue-50 px-2 py-0.5 text-caption font-semibold text-sonic-blue">
      <Layers className="size-3.5" aria-hidden="true" />
      {count} sizes
    </span>
  )
}

// The sheet of one dish with sizes, opened by clicking the dish on Menus: every size with its price and
// availability, Edit / Archive per size, "Add a size", and renaming the dish (all its sizes at once).
function DishSizes({ dish, sizes, onEdit, onAddSize, onArchive, onToggle, onRename, onClose }) {
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(dish)
  const [error, setError] = useState('')

  async function saveName(e) {
    e.preventDefault()
    if (!newName.trim()) return setError('Type the dish name.')
    const problem = await onRename(newName.trim())
    if (problem) return setError(problem)
    setRenaming(false)
  }

  return (
    <div className="flex flex-col gap-4">
      {renaming ? (
        <form onSubmit={saveName} className="flex flex-col gap-2 rounded-xl border border-sonic-border bg-sonic-bg p-3">
          <Input
            label="Dish name"
            id="rename_dish"
            maxLength={150}
            autoFocus
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value)
              setError('')
            }}
            error={error}
            hint="Changes the dish name of every size. Each size keeps its own item name."
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Save name
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setRenaming(true)} className="flex items-center gap-1.5 self-start text-small font-semibold text-sonic-blue hover:underline">
          <Pencil className="size-3.5" aria-hidden="true" />
          Rename dish
        </button>
      )}

      <ul className="flex flex-col divide-y divide-sonic-border rounded-xl border border-sonic-border">
        {sizes.map((size) => (
          <li key={size.item_id} className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${size.is_available ? '' : 'bg-red-50/40'}`}>
            <div className="min-w-0 flex-1">
              <p className="font-display font-semibold">{size.variant_name}</p>
              <p className="truncate text-caption text-sonic-muted">{size.name}</p>
            </div>
            <span className="font-display font-bold text-sonic-blue">{formatMoney(size.price)}</span>
            <AvailabilitySwitch checked={size.is_available} onChange={() => onToggle(size)} label={`${size.name} available`} />
            <span className="flex gap-1">
              <button
                type="button"
                onClick={() => onEdit(size)}
                aria-label={`Edit ${size.variant_name}`}
                className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold text-sonic-blue hover:bg-sonic-blue-50"
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onArchive(size)}
                aria-label={`Archive ${size.variant_name}`}
                className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold text-red-600 hover:bg-red-50"
              >
                <Archive className="size-3.5" aria-hidden="true" />
                Archive
              </button>
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 md:flex-row-reverse">
        <Button fullWidth onClick={() => onAddSize(sizes[0])}>
          <CopyPlus className="size-5" aria-hidden="true" />
          Add a size
        </Button>
        <Button variant="secondary" fullWidth onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  )
}

export default function Menus() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [restaurants, setRestaurants] = useState(null)
  const [menu, setMenu] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [categoryId, setCategoryId] = useState(null)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [editingItem, setEditingItem] = useState(null) // item or 'new'
  const [editingCategory, setEditingCategory] = useState(null) // category or 'new'
  const [categoryName, setCategoryName] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [archiving, setArchiving] = useState(null)
  const [openDish, setOpenDish] = useState(null) // { menu_category_id, dish }: the dish whose sizes are shown
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)

  const restaurantId = Number(searchParams.get('restaurant')) || null

  useEffect(() => {
    getRestaurantsForStaff().then(setRestaurants)
  }, [])

  // Load the chosen restaurant's menu (the first restaurant if none is chosen)
  const effectiveRestaurantId = restaurantId || restaurants?.[0]?.restaurant_id || null
  useEffect(() => {
    if (!effectiveRestaurantId) return
    getMenuForStaff(effectiveRestaurantId).then(setMenu)
  }, [effectiveRestaurantId, refreshKey])

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  if (!restaurants) return <PageSkeleton variant="table" label="Loading menus…" />

  const restaurant = restaurants.find((r) => r.restaurant_id === effectiveRestaurantId)
  const category = menu.find((c) => c.menu_category_id === categoryId) || menu[0] || null
  const allItems = menu.flatMap((c) => c.items)
  const availableCount = allItems.filter((i) => i.is_available).length

  function showToast(message) {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2500)
  }

  function reload() {
    setRefreshKey(refreshKey + 1)
  }

  function chooseRestaurant(id) {
    setSearchParams({ restaurant: String(id) })
    setCategoryId(null)
  }

  // tagFirst ("Add another size" of a single item): that item first gets its own size, so both become one dish.
  async function handleSaveItem(data, tagFirst) {
    if (tagFirst) {
      const { item } = tagFirst
      const tagged = await saveMenuItem({
        item_id: item.item_id,
        menu_category_id: item.menu_category_id,
        name: item.name,
        description: item.description || '',
        price: Number(item.price),
        is_available: item.is_available,
        variant_group: tagFirst.variant_group,
        variant_name: tagFirst.variant_name,
      })
      if (tagged.error) return showToast(errorText(tagged, tagged.message))
    }
    const result = await saveMenuItem(data)
    if (result.error) {
      if (tagFirst) reload() // the first item was saved: show it
      return showToast(errorText(result, result.message)) // the form stays open
    }
    setEditingItem(null)
    setCategoryId(data.menu_category_id)
    showToast(data.item_id ? 'Item saved' : data.variant_name ? `Size "${data.variant_name}" added to ${data.variant_group}` : 'Item added')
    reload()
  }

  async function toggleAvailable(item) {
    const result = await setMenuItemAvailable(item.item_id, !item.is_available)
    if (result.error) showToast(errorText(result, result.message))
    reload()
  }

  // Renames a dish: the new dish name on every size (each size is saved; its item name stays).
  async function renameDish(sizes, name) {
    for (const size of sizes) {
      const result = await saveMenuItem({
        item_id: size.item_id,
        menu_category_id: size.menu_category_id,
        name: size.name,
        description: size.description || '',
        price: Number(size.price),
        is_available: size.is_available,
        variant_group: name,
        variant_name: size.variant_name,
      })
      if (result.error) {
        reload()
        return errorText(result, result.message)
      }
    }
    setOpenDish({ ...openDish, dish: name })
    showToast(`Renamed to ${name}`)
    reload()
  }

  async function handleArchive() {
    const result = await archiveMenuItem(archiving.item_id)
    if (result.error) return showToast(errorText(result, result.message))
    showToast(`${archiving.name} archived`)
    setArchiving(null)
    reload()
  }

  async function handleSaveCategory(e) {
    e.preventDefault()
    if (!categoryName.trim()) {
      setCategoryError('Category name is required.')
      return
    }
    const result = await saveMenuCategory(restaurant.restaurant_id, {
      menu_category_id: editingCategory === 'new' ? null : editingCategory.menu_category_id,
      category_name: categoryName,
    })
    if (result.error) return setCategoryError(errorText(result, result.message))
    setEditingCategory(null)
    setCategoryId(result.category.menu_category_id)
    showToast('Category saved')
    reload()
  }

  async function move(c, direction) {
    const result = await moveMenuCategory(c.menu_category_id, direction)
    if (result.error) showToast(errorText(result, result.message))
    reload()
  }

  const q = query.trim().toLowerCase()
  const items = (category?.items || [])
    .filter((i) => filter === 'all' || (filter === 'available' ? i.is_available : !i.is_available))
    .filter((i) => !q || i.name.toLowerCase().includes(q) || i.variant_group?.toLowerCase().includes(q))
  // Sizes of one dish are one row (like the customer menu); clicking it opens the dish's sizes (DishSizes)
  const rows = menuCards(items)
  // The open dish's sizes, read from the whole menu (not the filtered rows), so the sheet always shows every size
  const dishSizes = openDish
    ? menuCards(menu.find((c) => c.menu_category_id === openDish.menu_category_id)?.items || []).find(
        (card) => card.sizes && card.dish.toLowerCase() === openDish.dish.toLowerCase(),
      )?.sizes || []
    : []

  return (
    <div className="flex flex-col gap-5">
      {/* Header: choose a restaurant */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-h1 font-bold">Menus</h1>
          <label className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-sonic-border bg-white px-3 shadow-card focus-within:border-sonic-blue focus-within:ring-3 focus-within:ring-sonic-blue/25">
            <span className="text-small text-sonic-muted">Restaurant</span>
            <select
              value={effectiveRestaurantId || ''}
              onChange={(e) => chooseRestaurant(Number(e.target.value))}
              className="min-w-0 bg-transparent font-display font-semibold outline-none"
            >
              {restaurants.map((r) => (
                <option key={r.restaurant_id} value={r.restaurant_id}>
                  {r.name}
                  {r.is_active ? '' : ' (disabled)'}
                </option>
              ))}
            </select>
          </label>
          {restaurant && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-small text-sonic-muted">
              {restaurant.cuisines.join(' · ')}
              <StatusBadge status={restaurant.open_status} variant="soft" />
            </p>
          )}
        </div>
        <Button onClick={() => setEditingItem('new')} disabled={menu.length === 0}>
          <Plus className="size-5" aria-hidden="true" />
          Add item
        </Button>
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[300px_1fr] lg:items-start">
        {/* ---- Categories ---- */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-24">
          <section aria-labelledby="categories-title" className="rounded-xl bg-white p-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <h2 id="categories-title" className="font-display text-base font-bold">
                Categories ({menu.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCategoryName('')
                  setCategoryError('')
                  setEditingCategory('new')
                }}
                aria-label="Add category"
                className="flex size-9 items-center justify-center rounded-full text-sonic-blue hover:bg-sonic-blue-50"
              >
                <FolderPlus className="size-5" />
              </button>
            </div>
            <ul className="mt-3 flex flex-col gap-1.5">
              {menu.length === 0 && <li className="text-small text-sonic-muted">No categories yet. Add one to start the menu.</li>}
              {menu.map((c, index) => (
                <li key={c.menu_category_id} className={`flex items-center gap-1 rounded-lg ${category?.menu_category_id === c.menu_category_id ? 'bg-sonic-blue-50 ring-1 ring-sonic-blue' : 'bg-sonic-bg'}`}>
                  <button type="button" onClick={() => setCategoryId(c.menu_category_id)} className="min-h-12 min-w-0 flex-1 px-3 text-left">
                    <span className="block truncate font-display text-small font-semibold">{c.category_name}</span>
                    <span className="block text-caption text-sonic-muted">
                      {c.items.length} {c.items.length === 1 ? 'item' : 'items'}
                    </span>
                  </button>
                  <button type="button" disabled={index === 0} onClick={() => move(c, -1)} aria-label={`Move ${c.category_name} up`} className="flex size-8 items-center justify-center rounded-full text-sonic-muted hover:bg-white disabled:opacity-30">
                    <ArrowUp className="size-4" />
                  </button>
                  <button type="button" disabled={index === menu.length - 1} onClick={() => move(c, 1)} aria-label={`Move ${c.category_name} down`} className="flex size-8 items-center justify-center rounded-full text-sonic-muted hover:bg-white disabled:opacity-30">
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryName(c.category_name)
                      setCategoryError('')
                      setEditingCategory(c)
                    }}
                    aria-label={`Rename ${c.category_name}`}
                    className="mr-1 flex size-8 items-center justify-center rounded-full text-sonic-muted hover:bg-white hover:text-sonic-blue"
                  >
                    <Pencil className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-caption text-sonic-muted">Use the arrows to change the order customers see.</p>
          </section>

          <section className="rounded-xl bg-white p-4 shadow-card">
            <h2 className="font-display text-small font-semibold">Menu availability</h2>
            <p className="mt-1 text-small">
              <span className="font-semibold text-green-700">{availableCount} available</span> ·{' '}
              <span className="font-semibold text-red-600">{allItems.length - availableCount} sold out</span>
            </p>
          </section>
        </div>

        {/* ---- Items ---- */}
        <section aria-labelledby="items-title" className="flex min-w-0 flex-col gap-3">
          {!category ? (
            <EmptyState icon={UtensilsCrossed} title="No menu yet" text="Add a category, then add the restaurant's items." />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="items-title" className="mr-auto font-display text-h3 font-bold">
                  {category.category_name}
                </h2>
                {[
                  ['all', `All (${category.items.length})`],
                  ['available', `Available (${category.items.filter((i) => i.is_available).length})`],
                  ['soldout', `Sold out (${category.items.filter((i) => !i.is_available).length})`],
                ].map(([key, label]) => (
                  <Chip key={key} selected={filter === key} onClick={() => setFilter(key)}>
                    {label}
                  </Chip>
                ))}
              </div>
              <label className="flex min-h-11 items-center gap-2 rounded-xl border border-sonic-border bg-white px-3 focus-within:border-sonic-blue focus-within:ring-3 focus-within:ring-sonic-blue/25">
                <Search className="size-4 shrink-0 text-sonic-muted" aria-hidden="true" />
                <span className="sr-only">Search items</span>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search items in this category" className="h-11 w-full bg-transparent outline-none" />
              </label>

              <div className="overflow-hidden rounded-xl bg-white shadow-card">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-small">
                    <thead className="bg-sonic-bg text-caption tracking-wide text-sonic-muted uppercase">
                      <tr>
                        {['Item', 'Price', 'Availability', ''].map((h) => (
                          <th key={h} scope="col" className="px-4 py-2.5 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sonic-border">
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-sonic-muted">
                            No items here yet.
                          </td>
                        </tr>
                      )}
                      {rows.map((row) => {
                        if (row.sizes) {
                          const available = row.sizes.filter((s) => s.is_available).length
                          const photo = row.sizes.find((s) => s.photo_url)?.photo_url
                          const open = () => setOpenDish({ menu_category_id: row.sizes[0].menu_category_id, dish: row.dish })
                          return (
                            <tr key={row.key} onClick={open} className={`cursor-pointer hover:bg-sonic-bg ${available === 0 ? 'bg-red-50/40' : ''}`}>
                              <td className="px-4 py-3">
                                <div className="flex items-start gap-3">
                                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sonic-blue-50">
                                    {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <Layers className="size-5 text-sonic-blue/50" aria-hidden="true" />}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                                      {row.dish}
                                      <SizesBadge count={row.sizes.length} />
                                    </p>
                                    <p className="text-caption text-sonic-muted">{row.sizes.map((s) => s.variant_name).join(' · ')}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-display font-bold whitespace-nowrap text-sonic-blue">{priceRange(row.sizes)}</td>
                              <td className="px-4 py-3">
                                <span className={`text-caption font-semibold ${available === row.sizes.length ? 'text-green-700' : available === 0 ? 'text-red-600' : 'text-amber-700'}`}>
                                  {available === row.sizes.length ? 'All available' : available === 0 ? 'All sold out' : `${available} of ${row.sizes.length} available`}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      open()
                                    }}
                                    className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold whitespace-nowrap text-sonic-blue hover:bg-sonic-blue-50"
                                  >
                                    Sizes
                                    <ChevronRight className="size-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        }
                        const item = row.item
                        return (
                        <tr key={item.item_id} className={item.is_available ? '' : 'bg-red-50/40'}>
                          <td className="px-4 py-3">
                            <div className="flex items-start gap-3">
                              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sonic-blue-50">
                                {item.photo_url ? (
                                  <img src={item.photo_url} alt="" className="size-full object-cover" />
                                ) : (
                                  <UtensilsCrossed className="size-5 text-sonic-blue/50" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold">{item.name}</p>
                                {item.variant_group && (
                                  <p className="text-caption font-medium text-sonic-blue">
                                    Size "{item.variant_name}" of {item.variant_group}
                                  </p>
                                )}
                                {item.description && <p className="line-clamp-2 max-w-md text-caption text-sonic-muted">{item.description}</p>}
                                {item.option_groups?.length > 0 && (
                                  <p className="text-caption font-medium text-sonic-blue">Choices: {item.option_groups.map((g) => g.name).join(', ')}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-display font-bold text-sonic-blue">{formatMoney(item.price)}</td>
                          <td className="px-4 py-3">
                            <AvailabilitySwitch checked={item.is_available} onChange={() => toggleAvailable(item)} label={`${item.name} available`} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingItem(item)}
                                className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold text-sonic-blue hover:bg-sonic-blue-50"
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingItem({ sizeOf: item })}
                                title={`Add another size of ${item.variant_group || item.name}`}
                                className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold whitespace-nowrap text-sonic-blue hover:bg-sonic-blue-50"
                              >
                                <CopyPlus className="size-3.5" aria-hidden="true" />
                                Add size
                              </button>
                              <button
                                type="button"
                                onClick={() => setArchiving(item)}
                                className="flex min-h-9 items-center gap-1 rounded-full px-3 font-display text-caption font-semibold text-red-600 hover:bg-red-50"
                              >
                                <Archive className="size-3.5" aria-hidden="true" />
                                Archive
                              </button>
                            </div>
                          </td>
                        </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Before the item form and archive sheets, so those open on top of it */}
      <BottomSheet
        open={openDish !== null && dishSizes.length > 0}
        onClose={() => setOpenDish(null)}
        icon={Layers}
        title={openDish?.dish ?? ''}
        description={`${dishSizes.length} sizes · customers see one card and choose the size`}
        wide
      >
        {openDish && dishSizes.length > 0 && (
          <DishSizes
            key={openDish.dish}
            dish={openDish.dish}
            sizes={dishSizes}
            onEdit={setEditingItem}
            onAddSize={(size) => setEditingItem({ sizeOf: size })}
            onArchive={setArchiving}
            onToggle={toggleAvailable}
            onRename={(name) => renameDish(dishSizes, name)}
            onClose={() => setOpenDish(null)}
          />
        )}
      </BottomSheet>

      <BottomSheet
        open={editingItem !== null}
        onClose={() => setEditingItem(null)}
        icon={editingItem?.sizeOf ? CopyPlus : UtensilsCrossed}
        title={editingItem === 'new' ? 'Add menu item' : editingItem?.sizeOf ? `Add a size of ${editingItem.sizeOf.variant_group || editingItem.sizeOf.name}` : 'Edit menu item'}
        description={restaurant?.name}
        wide
      >
        {editingItem && (
          <ItemForm
            key={editingItem === 'new' ? 'new' : editingItem.sizeOf ? `size-${editingItem.sizeOf.item_id}` : editingItem.item_id}
            item={editingItem === 'new' || editingItem.sizeOf ? null : editingItem}
            sizeOf={editingItem.sizeOf}
            categories={menu}
            defaultCategoryId={category?.menu_category_id}
            copyFrom={menu.flatMap((c) => c.items).filter((i) => i.option_groups?.length > 0)}
            onSave={handleSaveItem}
            onCancel={() => setEditingItem(null)}
          />
        )}
      </BottomSheet>

      <BottomSheet open={editingCategory !== null} onClose={() => setEditingCategory(null)} icon={FolderPlus} title={editingCategory === 'new' ? 'Add category' : 'Rename category'}>
        <form onSubmit={handleSaveCategory} noValidate className="flex flex-col gap-4">
          <Input
            label="Category name"
            id="category_name"
            required
            placeholder="e.g. Rice Bowls"
            value={categoryName}
            onChange={(e) => {
              setCategoryName(e.target.value)
              setCategoryError('')
            }}
            error={categoryError}
          />
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="submit" fullWidth>
              Save category
            </Button>
            <Button variant="secondary" fullWidth onClick={() => setEditingCategory(null)}>
              Cancel
            </Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet open={archiving !== null} onClose={() => setArchiving(null)} icon={Archive} title={archiving ? `Archive ${archiving.name}?` : ''} description="It disappears from the menu. Past orders keep their copy of the name and price.">
        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <Button variant="danger" fullWidth autoFocus onClick={handleArchive}>
            Archive item
          </Button>
          <Button variant="secondary" fullWidth onClick={() => setArchiving(null)}>
            Cancel
          </Button>
        </div>
      </BottomSheet>

      <Toast message={toast} />
    </div>
  )
}
