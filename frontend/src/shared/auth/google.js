// "Continue with Google" (decision Dec 14, 2026: customer and rider login / sign-up).
// Google Identity Services: Google's own script draws the button and opens Google's account chooser. After the person
// picks an account, Google hands us a signed ID token ("credential"). We send it to our API, which checks it with
// Google (backend/src/modules/auth/google.js) before trusting it. Our site never sees the Google password.
// VITE_GOOGLE_CLIENT_ID = the OAuth client id from Google Cloud Console (public, not a secret). Not set = no buttons.
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
export const googleEnabled = Boolean(GOOGLE_CLIENT_ID)

let loading = null
// Loads https://accounts.google.com/gsi/client once and resolves with window.google.
export function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client?hl=en' // hl=en: English text, like the rest of the app
    script.async = true
    script.onload = () => resolve(window.google)
    script.onerror = () => {
      loading = null // try again next time
      reject(new Error('Google sign-in could not load'))
    }
    document.head.appendChild(script)
  })
  return loading
}

// After logging out: Google records that the person signed out of our site (Google's docs ask for this on log out),
// so it doesn't pick the same account again by itself. Only if Google's script was loaded on this page.
export function googleSignedOut() {
  window.google?.accounts?.id?.disableAutoSelect()
}

// Reads the name and email inside a credential, ONLY to show them on the page (e.g. "Applying as …").
// The API never trusts this: it checks the credential with Google itself.
export function readGoogleProfile(credential) {
  try {
    const part = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0))
    const data = JSON.parse(new TextDecoder().decode(bytes))
    return { full_name: data.name || '', email: data.email || '' }
  } catch {
    return { full_name: '', email: '' }
  }
}
