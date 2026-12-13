import { badRequest } from '../middleware/errors.js'

// Small helpers to check request bodies. Each throws a 400 error with a clear message.

export function requireFields(body, fields) {
  const missing = fields.filter((f) => body?.[f] === undefined || body[f] === null || String(body[f]).trim() === '')
  if (missing.length) throw badRequest('missing_fields', `Missing: ${missing.join(', ')}`)
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Philippine mobile number: 09XXXXXXXXX (11 digits)
const PH_MOBILE = /^09\d{9}$/

export function cleanEmail(email) {
  const value = String(email).trim().toLowerCase()
  if (!EMAIL.test(value)) throw badRequest('invalid_email', 'Enter a valid email address')
  return value
}

export function checkContactNumber(number) {
  const value = String(number).replace(/[\s-]/g, '')
  if (!PH_MOBILE.test(value)) throw badRequest('invalid_contact_number', 'Use an 11-digit mobile number like 09171234567')
  return value
}

// "Who will receive the order?": { receiver_name, receiver_contact } of someone else, or both empty (the customer
// receives it). Returns { name, contact } (both null when empty); 400 when only one is given or the number is wrong.
export function checkReceiver(body) {
  const name = optionalText(body?.receiver_name, 'Receiver name', 100)
  const rawContact = body?.receiver_contact === null || body?.receiver_contact === undefined ? '' : String(body.receiver_contact).trim()
  if (!name && !rawContact) return { name: null, contact: null }
  if (!name || !rawContact) throw badRequest('receiver_incomplete', "Give the receiver's name and mobile number")
  return { name, contact: checkContactNumber(rawContact) }
}

export function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw badRequest('weak_password', 'Password must be at least 8 characters')
  }
  return password
}

export function toId(value, name = 'id') {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw badRequest('invalid_id', `Invalid ${name}`)
  return id
}

// Optional text: trimmed, '' becomes null, and it must fit the column (e.g. varchar(255)).
export function optionalText(value, name, maxLength) {
  if (value === undefined || value === null) return null
  const text = String(value).trim()
  if (text.length > maxLength) throw badRequest('too_long', `${name} must be at most ${maxLength} characters`)
  return text === '' ? null : text
}

// A cancel / reject reason, which the customer or staff read: required, at most 300 characters, and a real reason:
// at least 5 characters with at least 3 letters, not one character repeated ("x", "....", "12345", "aaaaa" are refused).
// Same rule as isValidReason() in the frontend's shared/utils/validate.js.
export function reasonText(value) {
  const text = optionalText(value, 'Reason', 300)
  if (!text) throw badRequest('reason_required', 'Choose a reason')
  if (!isRealReason(text)) throw badRequest('invalid_reason', 'Write a clear reason, in words (at least 5 characters)')
  return text
}
export function isRealReason(text) {
  const letters = text.match(/\p{L}/gu) ?? []
  return text.length >= 5 && letters.length >= 3 && new Set(letters.map((l) => l.toLowerCase())).size >= 2
}

// Optional web link (e.g. a store's m.me Messenger link): must start with https:// so the page never opens an
// unsafe or javascript: link. '' becomes null.
export function optionalHttpsLink(value, name, maxLength = 255) {
  const text = optionalText(value, name, maxLength)
  if (text !== null && !/^https:\/\/\S+$/.test(text)) throw badRequest('invalid', `${name} must start with https://`)
  return text
}

// Required text with the same length check.
export function requiredText(value, name, maxLength) {
  const text = optionalText(value, name, maxLength)
  if (text === null) throw badRequest('missing_fields', `Missing: ${name}`)
  return text
}

// A GPS point from the phone ("Use my current location"): { latitude, longitude } as numbers, or both null/left out.
// Returns { latitude, longitude } rounded to 6 decimals (about 10 cm), or both null.
export function checkLocation(latitude, longitude) {
  const empty = (v) => v === null || v === undefined || v === ''
  if (empty(latitude) && empty(longitude)) return { latitude: null, longitude: null }
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (empty(latitude) || empty(longitude) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw badRequest('invalid_location', 'The pinned location is not valid. Try "Use my current location" again.')
  }
  return { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lng * 1e6) / 1e6 }
}

// Money typed in a form: a number of at most 2 decimals, at least `min`. Returns it rounded to centavos.
export function checkMoney(value, name, { min = 0 } = {}) {
  const amount = Math.round(Number(value) * 100) / 100
  if (value === '' || value === null || value === undefined || !Number.isFinite(amount) || amount < min || amount >= 100000000) {
    throw badRequest('invalid', `${name} must be a valid amount`)
  }
  return amount
}

export function checkBoolean(value, name) {
  if (typeof value !== 'boolean') throw badRequest('invalid', `${name} must be true or false`)
  return value
}

// COPY of tierRangeProblem in frontend/src/shared/utils/validate.js – keep the two the same.
// Gas allowance tiers must be contiguous: sorted by the lowest fee, each tier starts exactly ₱1.00 after
// the previous one ends, only the last tier may have no upper limit, and amounts can't be negative.
// Returns a message to show, or null when the tiers are fine.
export function tierRangeProblem(tiers) {
  if (tiers.length === 0) return 'Add at least one tier.'
  const sorted = [...tiers].sort((a, b) => a.min_delivery_fee - b.min_delivery_fee)
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i]
    const last = i === sorted.length - 1
    if (!(t.min_delivery_fee >= 0) || !(t.allowance_amount >= 0)) return 'Fees and allowances must be ₱0.00 or more.'
    if (t.max_delivery_fee === null && !last) return 'Only the highest tier can have no upper limit.'
    if (t.max_delivery_fee !== null && t.max_delivery_fee < t.min_delivery_fee) return 'A tier ends before it starts.'
    if (!last && sorted[i + 1].min_delivery_fee !== t.max_delivery_fee + 1) {
      return `Tiers must connect: after ₱${t.max_delivery_fee}, the next tier should start at ₱${t.max_delivery_fee + 1}.`
    }
  }
  return null
}
