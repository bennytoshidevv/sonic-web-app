import { useEffect, useState } from 'react'
import { Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import Button from '@shared/components/Button'
import Input from '@shared/components/Input'
import PhotoPicker from '@operator/components/PhotoPicker'
import { addCuisineType, deleteCuisineType, getCuisineTypesForStaff, updateCuisineType } from '@api'
import { sortCuisines } from '@shared/utils/cuisines'
import { errorText } from '@shared/utils/errors'
import PageSkeleton from '@shared/components/Skeleton'

// Food categories manager (operators and admin), shown in a sheet on the Restaurants page.
// These are the tabs on the customer Home page, each with a photo. Add, edit (name, photo) or delete them here;
// which restaurant has which category is picked in the restaurant form.
// The photo is uploaded first (PhotoPicker, folder "cuisines"); its URL is saved with the category.
// onChanged(message) lets the page reload its lists and show a toast.
const EMPTY_FORM = { cuisine_id: null, cuisine_name: '', image_url: null }

function Thumbnail({ url }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sonic-blue-50 text-sonic-blue">
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <UtensilsCrossed className="size-5" aria-hidden="true" />}
    </span>
  )
}

// The add / edit form: name and photo.
function CategoryForm({ initial, busy, onSave, onCancel }) {
  const [form, setForm] = useState(initial)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.cuisine_name.trim()) return setError('Type a category name, e.g. Pasta.')
    const problem = await onSave({ ...form, cuisine_name: form.cuisine_name.trim() })
    if (problem) setError(problem)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-sonic-border bg-sonic-bg p-3">
      <Input
        label="Category name"
        id={`cuisine-name-${form.cuisine_id ?? 'new'}`}
        placeholder="e.g. Pasta"
        maxLength={50}
        autoFocus={form.cuisine_id !== null}
        value={form.cuisine_name}
        onChange={(e) => {
          setForm({ ...form, cuisine_name: e.target.value })
          setError('')
        }}
        error={error}
      />
      <PhotoPicker
        label="Tab photo"
        folder="cuisines"
        value={form.image_url}
        onChange={(url) => setForm({ ...form, image_url: url })}
        onUploading={setUploading}
      />
      {form.image_url && (
        <button type="button" onClick={() => setForm({ ...form, image_url: null })} className="self-start text-small font-medium text-red-600 hover:underline">
          Remove photo
        </button>
      )}
      <p className="text-caption text-sonic-muted">A square photo of the food works best, e.g. a slice of pizza on a plain background.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || uploading}>
          {form.cuisine_id === null ? (
            <>
              <Plus className="size-4" aria-hidden="true" />
              Add category
            </>
          ) : (
            'Save changes'
          )}
        </Button>
        {onCancel && (
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}

export default function FoodCategories({ onChanged }) {
  const [list, setList] = useState(null)
  const [addKey, setAddKey] = useState(0) // a new key empties the add form after a save
  const [editingId, setEditingId] = useState(null)
  const [deleting, setDeleting] = useState(null) // the category waiting for "Yes, delete"
  const [busy, setBusy] = useState(false)

  function load() {
    return getCuisineTypesForStaff().then((rows) => {
      if (Array.isArray(rows)) setList(sortCuisines(rows))
    })
  }

  useEffect(() => {
    load()
  }, [])

  // Runs a save or delete; returns an error message for the form, or nothing when it worked.
  async function run(action, message) {
    setBusy(true)
    const result = await action()
    setBusy(false)
    if (result?.error) return errorText(result, result.message)
    await load()
    onChanged(message)
  }

  async function handleAdd(form) {
    const problem = await run(() => addCuisineType(form), `"${form.cuisine_name}" added. Tag restaurants with it in their form.`)
    if (!problem) setAddKey(addKey + 1)
    return problem
  }

  async function handleEdit(form) {
    const problem = await run(() => updateCuisineType(form.cuisine_id, form), `"${form.cuisine_name}" saved`)
    if (!problem) setEditingId(null)
    return problem
  }

  async function handleDelete(cuisine) {
    const problem = await run(() => deleteCuisineType(cuisine.cuisine_id), `"${cuisine.cuisine_name}" deleted`)
    setDeleting(null)
    if (problem) onChanged(problem)
  }

  if (!list) return <PageSkeleton variant="list" count={3} compact label="Loading categories…" />

  const missingPhotos = list.filter((c) => !c.image_url).length

  return (
    <div className="flex flex-col gap-4">
      <CategoryForm key={addKey} initial={EMPTY_FORM} busy={busy} onSave={handleAdd} />

      {missingPhotos > 0 && (
        <p className="text-small text-sonic-muted">
          {missingPhotos} {missingPhotos === 1 ? 'category has' : 'categories have'} no photo yet: customers see a plain icon. Tap the pencil to add one.
        </p>
      )}

      <ul className="flex max-h-[50vh] flex-col divide-y divide-sonic-border overflow-y-auto rounded-xl border border-sonic-border">
        {list.map((c) => (
          <li key={c.cuisine_id} className="flex flex-col gap-2 px-3 py-2.5">
            {editingId === c.cuisine_id ? (
              <CategoryForm initial={c} busy={busy} onSave={handleEdit} onCancel={() => setEditingId(null)} />
            ) : (
              <div className="flex items-center gap-3">
                <Thumbnail url={c.image_url} />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-semibold">{c.cuisine_name}</p>
                  <p className="text-caption text-sonic-muted">
                    {c.restaurant_count === 0 ? 'No restaurant yet (hidden on Home)' : `${c.restaurant_count} restaurant${c.restaurant_count === 1 ? '' : 's'}`}
                    {!c.image_url && ' · no photo'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleting(null)
                    setEditingId(c.cuisine_id)
                  }}
                  aria-label={`Edit ${c.cuisine_name}`}
                  className="rounded-full p-2.5 text-sonic-blue hover:bg-sonic-blue-50"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null)
                    setDeleting(c)
                  }}
                  aria-label={`Delete ${c.cuisine_name}`}
                  className="rounded-full p-2.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {deleting?.cuisine_id === c.cuisine_id && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2.5 text-small text-red-700">
                <span className="flex-1">
                  Delete "{c.cuisine_name}"?
                  {c.restaurant_count > 0 && ` It is removed from ${c.restaurant_count} restaurant${c.restaurant_count === 1 ? '' : 's'}; the restaurants stay.`}
                </span>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => handleDelete(c)}>
                  Yes, delete
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setDeleting(null)}>
                  Cancel
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
