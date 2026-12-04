// Shared by the import scripts (import-menus.js, import-photos.js): talk to the API the same way the staff pages do,
// so every change gets the same checks and audit_logs entry as when someone does it by hand.
//
// Options (environment variables, e.g. in backend/.env):
//   IMPORT_API_URL   default http://localhost:<PORT or 4000>
//   IMPORT_EMAIL     default admin@sonic.ph
//   IMPORT_PASSWORD  default ADMIN_PASSWORD, or sonic1234 on a local API only

const port = process.env.PORT || 4000
export const apiUrl = (process.env.IMPORT_API_URL || `http://localhost:${port}`).replace(/\/$/, '')
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(apiUrl)
let token = null

// One API call. A FormData body is sent as a file upload, anything else as JSON. Errors stop the script.
export async function api(method, route, body) {
  const isForm = body instanceof FormData
  const res = await fetch(`${apiUrl}/api${route}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && !isForm && { 'Content-Type': 'application/json' }) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${route} -> ${res.status} ${data.error ?? ''} ${data.message ?? ''}`.trim())
  return data
}

// Log in as an operator/admin; later api() calls carry the token.
export async function login() {
  const email = process.env.IMPORT_EMAIL || 'admin@sonic.ph'
  const password = process.env.IMPORT_PASSWORD || process.env.ADMIN_PASSWORD || (isLocal ? 'sonic1234' : '')
  if (!password) throw new Error('Set IMPORT_PASSWORD (the staff password) to import into a non-local API')
  token = (await api('POST', '/auth/login', { email, password })).token
  console.log(`Logged in at ${apiUrl} as ${email}`)
}

// Upload an image like the Restaurants/Menus pages do (POST /api/uploads/<folder>) -> the photo's URL.
export async function uploadPhoto(folder, bytes, type, fileName) {
  const form = new FormData()
  form.append('photo', new Blob([bytes], { type }), fileName)
  return (await api('POST', `/uploads/${folder}`, form)).url
}

export const key = (name) => name.trim().toLowerCase()
