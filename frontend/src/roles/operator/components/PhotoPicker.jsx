import { useRef, useState } from 'react'
import { AlertTriangle, ImagePlus } from 'lucide-react'
import { uploadPhoto } from '@api'
import { errorText } from '@shared/utils/errors'
import { fitPhoto } from '@shared/utils/photo'

// Same limits as the backend (backend/src/modules/uploads): checked here too, so a wrong file
// gets a clear message right away instead of a wasted upload.
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE = 2 * 1024 * 1024 // 2 MB
// A photo that is resized first (fit) may be bigger when chosen: it is only a few hundred KB after resizing.
const MAX_SIZE_BEFORE_FIT = 20 * 1024 * 1024 // 20 MB, e.g. a phone camera photo

// Picture field for the restaurant logo and menu item photos (operator and admin forms).
// The photo is uploaded as soon as it is chosen; the form gets back its URL through onChange(url)
// and saves that URL with the rest of the details. onUploading(true/false) lets the form wait.
// fit = { width, height } (e.g. MENU_PHOTO): the photo is cut to that shape and size before upload (fitPhoto), so
// every photo of that kind is the same, whatever size the operator picks. The preview then shows that shape.
export default function PhotoPicker({ label, folder, value, onChange, onUploading, shape = 'square', fit }) {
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
    const maxSize = fit ? MAX_SIZE_BEFORE_FIT : MAX_SIZE
    if (file.size > maxSize) return setError(`Photo must be ${maxSize / 1024 / 1024} MB or smaller.`)

    setError('')
    setBusy(true)
    let photo = file
    if (fit) {
      try {
        photo = await fitPhoto(file, fit)
      } catch {
        setBusy(false)
        return setError('Could not read this photo. Try another one.')
      }
    }
    const result = await uploadPhoto(folder, photo)
    setBusy(false)
    if (result.error) return setError(errorText(result, result.message || 'Could not upload the photo. Please try again.'))
    onChange(result.url)
  }

  // The preview has the same shape as the final photo: 4:3 for menu photos (fit), otherwise square or round.
  const frame = fit ? 'w-28 aspect-4/3 rounded-xl' : shape === 'round' ? 'size-20 rounded-full' : 'size-20 rounded-xl'

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-body font-medium">{label}</span>
      <div className="flex items-center gap-4">
        <span className={`flex shrink-0 items-center justify-center overflow-hidden border border-sonic-border bg-sonic-bg ${frame}`}>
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
          <span className="text-caption text-sonic-muted">
            {fit ? 'JPG, PNG or WEBP. Cut to the same size as every menu photo (the middle is kept).' : 'JPG, PNG or WEBP, up to 2 MB'}
          </span>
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
