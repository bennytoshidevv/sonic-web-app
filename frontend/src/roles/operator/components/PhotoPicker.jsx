import { useRef, useState } from 'react'
import { AlertTriangle, ImagePlus } from 'lucide-react'
import { uploadPhoto } from '@api'
import { errorText } from '@shared/utils/errors'

// Same limits as the backend (backend/src/modules/uploads): checked here too, so a wrong file
// gets a clear message right away instead of a wasted upload.
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE = 2 * 1024 * 1024 // 2 MB

// Picture field for the restaurant logo and menu item photos (operator and admin forms).
// The photo is uploaded as soon as it is chosen; the form gets back its URL through onChange(url)
// and saves that URL with the rest of the details. onUploading(true/false) lets the form wait.
export default function PhotoPicker({ label, folder, value, onChange, onUploading, shape = 'square' }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  function setBusy(busy) {
    setUploading(busy)
    onUploading?.(busy)
  }

  async function handleFile(e) {
    const file = e.target.files[0]
    e.target.value = '' // so choosing the same file again still triggers a change
    if (!file) return
    if (!TYPES.includes(file.type)) return setError('Use a JPG, PNG or WEBP image.')
    if (file.size > MAX_SIZE) return setError('Photo must be 2 MB or smaller.')

    setError('')
    setBusy(true)
    const result = await uploadPhoto(folder, file)
    setBusy(false)
    if (result.error) return setError(errorText(result, result.message || 'Could not upload the photo. Please try again.'))
    onChange(result.url)
  }

  const frame = shape === 'round' ? 'rounded-full' : 'rounded-xl'

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-body font-medium">{label}</span>
      <div className="flex items-center gap-4">
        <span className={`flex size-20 shrink-0 items-center justify-center overflow-hidden border border-sonic-border bg-sonic-bg ${frame}`}>
          {value ? <img src={value} alt={`${label} preview`} className="size-full object-cover" /> : <ImagePlus className="size-7 text-sonic-muted" aria-hidden="true" />}
        </span>
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={() => inputRef.current.click()}
            disabled={uploading}
            className="flex min-h-10 items-center gap-1.5 rounded-full border border-sonic-blue px-4 font-display text-small font-semibold text-sonic-blue hover:bg-sonic-blue-50 disabled:opacity-50"
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {uploading ? 'Uploading…' : value ? 'Change photo' : 'Choose photo'}
          </button>
          <span className="text-caption text-sonic-muted">JPG, PNG or WEBP, up to 2 MB</span>
        </div>
        <input ref={inputRef} type="file" accept={TYPES.join(',')} onChange={handleFile} className="hidden" aria-label={label} />
      </div>
      {error && (
        <p className="flex items-center gap-1.5 text-small font-medium text-red-600">
          <AlertTriangle className="size-4" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}
