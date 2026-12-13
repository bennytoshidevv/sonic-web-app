import { useEffect, useRef, useState } from 'react'
import { GOOGLE_CLIENT_ID, loadGoogleScript } from '@shared/auth/google'

// Google draws its button in a frame we can't restyle, and its sizes are 32px (medium) or 40px (large, which may become
// the personalized "Continue as <name>" button). So the plain medium button is drawn smaller and then enlarged with CSS:
// 32px × 1.4 ≈ 45px tall, close to the app's 48px buttons. The enlarged button can be clicked everywhere it shows.
const SCALE = 1.4
const GOOGLE_HEIGHT = 32 // px, Google's medium button

// Google's own "Continue with Google" button (Google requires its own look). onCredential(credential) runs after the
// person chose their Google account. text: 'continue_with' | 'signup_with'.
export default function GoogleButton({ onCredential, text = 'continue_with' }) {
  const outer = useRef(null) // the full-width space the enlarged button fills
  const box = useRef(null) // where Google draws its button, before it is enlarged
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
          // drawn at (space ÷ 1.4) so that, once enlarged, it fills the space (Google allows 200–400px)
          width: Math.round(Math.max(200, Math.min(400, (outer.current?.offsetWidth || 320) / SCALE))),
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
  return (
    <div ref={outer} className="flex w-full justify-center" style={{ height: GOOGLE_HEIGHT * SCALE }}>
      <div ref={box} style={{ transform: `scale(${SCALE})`, transformOrigin: 'top center' }} />
    </div>
  )
}
