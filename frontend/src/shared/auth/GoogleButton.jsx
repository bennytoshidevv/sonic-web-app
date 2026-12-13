import { useEffect, useRef, useState } from 'react'
import { GOOGLE_CLIENT_ID, loadGoogleScript } from '@shared/auth/google'

// Google's own "Continue with Google" button (Google requires its own look). onCredential(credential) runs after the
// person chose their Google account. text: 'continue_with' | 'signup_with'.
export default function GoogleButton({ onCredential, text = 'continue_with' }) {
  const box = useRef(null)
  const callback = useRef(onCredential)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    callback.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let alive = true
    loadGoogleScript()
      .then((google) => {
        if (!alive || !box.current) return
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (answer) => callback.current(answer.credential) })
        google.accounts.id.renderButton(box.current, {
          theme: 'outline',
          // 'medium': Google never shows its personalized "Continue as <name>" version at this size (Google's docs,
          // "Personalized button"), so everyone sees the plain "Continue with Google" / "Sign up with Google" button.
          size: 'medium',
          shape: 'pill',
          text,
          logo_alignment: 'center',
          locale: 'en', // same language as the rest of the app (Google would follow the browser's language)
          width: Math.min(400, box.current.offsetWidth || 320),
        })
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [text])

  if (failed) {
    return <p className="text-center text-small text-sonic-muted">Google sign-in could not load. Check your connection, or use your email below.</p>
  }
  return <div ref={box} className="flex min-h-11 w-full justify-center" />
}
