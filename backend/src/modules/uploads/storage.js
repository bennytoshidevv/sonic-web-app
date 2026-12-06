import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../../config.js'

// Saves an uploaded photo and returns its public URL.
// That URL is what goes into restaurants.logo_url or menu_items.photo_url.
//
// Three drivers, chosen by UPLOAD_DRIVER:
//   local    – writes to backend/uploads/ and Express serves it at /uploads/... (for development)
//   gcs      – writes to a Google Cloud Storage bucket (for the deployed app on Cloud Run,
//              whose own disk is wiped on every restart)
//   supabase – writes to a public Supabase Storage bucket, so every groupmate sharing the Supabase database
//              sees the same photos (a photo saved on one laptop would only open on that laptop)

export const LOCAL_UPLOAD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../uploads')

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export const ALLOWED_TYPES = Object.keys(EXTENSIONS)

let bucket = null
async function getBucket() {
  if (!bucket) {
    if (!config.gcsBucket) throw new Error('UPLOAD_DRIVER=gcs needs GCS_BUCKET')
    const { Storage } = await import('@google-cloud/storage')
    bucket = new Storage().bucket(config.gcsBucket)
  }
  return bucket
}

// folder: 'restaurants', 'menu-items' or 'cuisines'
export async function savePhoto(file, folder) {
  const name = `${folder}/${randomUUID()}.${EXTENSIONS[file.mimetype]}`

  if (config.uploadDriver === 'gcs') {
    const b = await getBucket()
    await b.file(name).save(file.buffer, { contentType: file.mimetype, resumable: false })
    return `https://storage.googleapis.com/${config.gcsBucket}/${name}`
  }

  if (config.uploadDriver === 'supabase') return saveToSupabase(file, name)

  const target = path.join(LOCAL_UPLOAD_DIR, name)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, file.buffer)
  return `${config.publicUrl}/uploads/${name}`
}

// Supabase Storage through its web API (plain fetch, no extra package). The secret key lets the API write into the
// bucket; it stays in backend/.env, never in the website. The bucket is public, so the returned URL opens for everyone.
async function saveToSupabase(file, name) {
  const { supabaseUrl, supabaseSecretKey, supabaseBucket } = config
  if (!supabaseUrl || !supabaseSecretKey) throw new Error('UPLOAD_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SECRET_KEY')
  const res = await fetch(`${supabaseUrl}/storage/v1/object/${supabaseBucket}/${name}`, {
    method: 'POST',
    headers: {
      apikey: supabaseSecretKey,
      Authorization: `Bearer ${supabaseSecretKey}`,
      'Content-Type': file.mimetype,
      'Cache-Control': 'max-age=31536000', // the name is new for every upload, so browsers may keep it for a year
    },
    body: file.buffer,
  })
  if (!res.ok) throw new Error(`Supabase Storage upload failed: ${res.status} ${await res.text()}`)
  return `${supabaseUrl}/storage/v1/object/public/${supabaseBucket}/${name}`
}
