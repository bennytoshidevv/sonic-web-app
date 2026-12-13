import { OAuth2Client } from 'google-auth-library'
import { config } from '../../config.js'
import { badRequest, conflict, unauthorized } from '../../middleware/errors.js'

// "Continue with Google" (decision Dec 14, 2026: customers and riders).
// The browser shows Google's own button (Google Identity Services). After the person picks their account, Google gives
// the browser a signed ID token ("credential"): a JWT that says who they are. The browser sends it to us, and here we
// check it with Google's official library: the signature is Google's, it was made for OUR client id (audience), and it
// has not expired. Only then do we trust the email and name inside. Our site never sees the Google password.

let client
async function googleVerifier(credential) {
  client ??= new OAuth2Client()
  const ticket = await client.verifyIdToken({ idToken: credential, audience: config.googleClientId })
  return ticket.getPayload()
}

// The tests can't get real Google tokens, so they swap in a fake checker (test/google.test.js).
let verifier = googleVerifier
export function setGoogleVerifier(fn) {
  verifier = fn ?? googleVerifier
}

// Returns { googleId, email, fullName } for a valid credential.
// 409 google_unavailable (not set up), 400 missing_fields, 401 invalid_google (fake, expired, or for another app).
export async function verifyGoogleCredential(credential) {
  if (!config.googleClientId) throw conflict('google_unavailable', 'Google sign-in is not set up yet')
  if (typeof credential !== 'string' || !credential) throw badRequest('missing_fields', 'Missing: Google credential')
  let profile
  try {
    profile = await verifier(credential)
  } catch {
    throw unauthorized('invalid_google', 'Google sign-in failed. Please try again.')
  }
  // email_verified: Google confirmed the person owns this email, so it is safe to match it with an existing account.
  if (!profile?.sub || !profile.email || profile.email_verified === false) {
    throw unauthorized('invalid_google', 'Google sign-in failed. Please try again.')
  }
  return {
    googleId: String(profile.sub),
    email: String(profile.email).trim().toLowerCase(),
    fullName: String(profile.name || profile.email.split('@')[0]).trim().slice(0, 100),
  }
}
