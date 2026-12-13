import { rateLimit } from 'express-rate-limit'

// Login attempt limit (decision Dec 14, 2026): stops someone from guessing passwords, e.g. on /admin/login.
// After 5 WRONG passwords for the same email within 15 minutes, every login with that email is refused for the rest of
// those 15 minutes (429 too_many_attempts), even with the right password. Only wrong passwords count (401): a
// successful login, the wrong login page or a blocked account don't use up attempts.
// Counted per email, not per visitor address, so it also works behind Render's proxy. The counts are kept in the API's
// memory (reset when the API restarts), enough for one server.

export const LOGIN_ATTEMPTS = 5
export const LOGIN_WINDOW_MINUTES = 15

export const loginLimit = rateLimit({
  windowMs: LOGIN_WINDOW_MINUTES * 60 * 1000,
  limit: LOGIN_ATTEMPTS,
  keyGenerator: (req) => `login:${String(req.body?.email ?? '').trim().toLowerCase()}`,
  // Count only wrong email / password answers
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  standardHeaders: 'draft-8', // tells the page when it may try again (RateLimit header)
  legacyHeaders: false,
  // The key is the email, not the IP address, so the proxy header checks don't apply
  validate: { xForwardedForHeader: false },
  handler: (req, res) => {
    const minutes = Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / 60000))
    res.status(429).json({
      error: 'too_many_attempts',
      message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      retry_after_minutes: minutes,
    })
  },
})
