import { useEffect, useRef, useState } from 'react'
import { GOOGLE_CLIENT_ID, loadGoogleScript } from '@shared/auth/google'

const LABELS = { continue_with: 'Continue with Google', signup_with: 'Sign up with Google' }
const GOOGLE_HEIGHT = 32 // px, Google's medium button
const HEIGHT = 48 // px, the app's buttons (h-12), like "Log in"

// The Google "G" logo. Its four colors are Google's own (branding rules), the one place hex colors are allowed.
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

// "Continue with Google" / "Sign up with Google". onCredential(credential) runs after the person chose their Google
// account. text: 'continue_with' | 'signup_with'.
// Google draws its own button in a frame we can't restyle (only 32px or 40px tall, its own font). So the button you see
// is ours, the same size as "Log in" (text in Inter, not bold) with the Google logo (allowed by Google's branding rules), and Google's
// real button lies on top of it, invisible and stretched to cover it: a tap or click still goes straight to Google.
export default function GoogleButton({ onCredential, text = 'continue_with' }) {
  const outer = useRef(null)
  const box = useRef(null) // where Google draws its (invisible) button
  const callback = useRef(onCredential)
  const [failed, setFailed] = useState(false)
  const [stretch, setStretch] = useState(null) // CSS transform that makes Google's button cover ours

  useEffect(() => {
    callback.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let alive = true
    loadGoogleScript()
      .then((google) => {
        if (!alive || !box.current) return
        const width = outer.current?.offsetWidth || 320
        const drawn = Math.round(Math.max(200, Math.min(400, width))) // Google allows 200–400px
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (answer) => callback.current(answer.credential) })
        google.accounts.id.renderButton(box.current, {
          theme: 'outline',
          // 'medium': Google never shows its personalized "Continue as <name>" version at this size
          size: 'medium',
          shape: 'pill',
          text,
          locale: 'en',
          width: drawn,
        })
        setStretch(`scale(${width / drawn}, ${HEIGHT / GOOGLE_HEIGHT})`)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [text])

  if (failed) {
    return <p className="text-center text-small text-sonic-muted">Google sign-in could not load. Check your connection, or use your email below.</p>
  }
  return (
    <div ref={outer} className="group relative h-12 w-full">
      {/* What people see (hover and keyboard focus show through from Google's invisible button) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center gap-3 rounded-full border border-sonic-border bg-white font-sans text-base font-medium text-sonic-ink transition group-hover:bg-sonic-bg group-focus-within:outline-2 group-focus-within:outline-offset-2 group-focus-within:outline-sonic-blue"
      >
        <GoogleLogo />
        {LABELS[text] ?? LABELS.continue_with}
      </span>
      {/* Google's real button: invisible, stretched over ours (screen readers still read it) */}
      <div className="absolute inset-0 overflow-hidden rounded-full opacity-0">
        <div ref={box} style={{ transform: stretch ?? undefined, transformOrigin: 'top left' }} />
      </div>
    </div>
  )
}
