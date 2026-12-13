// Sonic's contact details, from the website's settings (frontend .env), so they can change without touching code:
//   VITE_SONIC_HOTLINE=09xxxxxxxxx                       → "Call Sonic" / "Text Sonic"
//   VITE_SONIC_FACEBOOK=https://www.facebook.com/<page>  → "Message us on Facebook"
// Used by ContactSonic (order help) and the landing page footer. Empty = not shown.
export const HOTLINE = (import.meta.env.VITE_SONIC_HOTLINE || '').replace(/\D/g, '') // digits only
const FACEBOOK_LINK = (import.meta.env.VITE_SONIC_FACEBOOK || '').trim()
export const FACEBOOK = FACEBOOK_LINK.startsWith('https://') ? FACEBOOK_LINK : '' // only a full https:// link
