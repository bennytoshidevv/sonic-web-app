import {
  cancelDeadline,
  deliveryGross,
  gasAllowanceFor,
  orderExtraStoreFees,
  orderFulfillmentType,
  orderItemsSubtotal,
  orderTotal,
  pettyCashOnHand,
  savingsBalance,
  settlementAmounts,
  sumAmounts,
} from '@shared/utils/calc.js'
import { ORDER_STATUS_LABELS } from '@shared/utils/labels.js'
import { tierRangeProblem } from '@shared/utils/validate.js'

// Mock data shaped like the ERD tables (backend/db/schema.sql, ERD v7).
// The functions at the bottom will be swapped for real API calls (JWT auth) later.

// ---------- users ----------
// password_hash: SHA-256 of the demo password (the real backend will use bcrypt).
// Passwords are never stored in plain text. Demo login details are in README.md.
const DEMO_HASH = '5ae9754fc4d92edcac657e114f39eaf35aefa245c1054dafc75a00e042b49c37'

export const users = [
  {
    user_id: 1,
    full_name: 'Maria Santos',
    email: 'customer@sonic.ph',
    contact_number: '09171234567',
    password_hash: DEMO_HASH,
    role: 'customer',
    account_status: 'active',
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    user_id: 2,
    full_name: 'Marcelo Reyes',
    email: 'rider@sonic.ph',
    contact_number: '09181234567',
    password_hash: DEMO_HASH,
    role: 'rider',
    account_status: 'active',
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    user_id: 3,
    full_name: 'Ana Villanueva',
    email: 'operator@sonic.ph',
    contact_number: '09191234567',
    password_hash: DEMO_HASH,
    role: 'operator',
    account_status: 'active',
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    user_id: 4,
    full_name: 'Jose Dela Cruz',
    email: 'admin@sonic.ph',
    contact_number: '09201234567',
    password_hash: DEMO_HASH,
    role: 'admin',
    account_status: 'active',
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    user_id: 5,
    full_name: 'Pedro Garcia',
    email: 'suspended@sonic.ph',
    contact_number: '09211234567',
    password_hash: DEMO_HASH,
    role: 'rider',
    account_status: 'suspended',
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-15T08:00:00',
  },
  {
    user_id: 6,
    full_name: 'Liza Bautista',
    email: 'liza@sonic.ph',
    contact_number: '09221234567',
    password_hash: DEMO_HASH,
    role: 'customer',
    account_status: 'active',
    created_at: '2026-10-05T08:00:00',
    updated_at: '2026-10-05T08:00:00',
  },
  {
    // Rider application waiting for an operator's approval (inactive until approved)
    user_id: 7,
    full_name: 'Ramon Cruz',
    email: 'ramon@sonic.ph',
    contact_number: '09231234567',
    password_hash: DEMO_HASH,
    role: 'rider',
    account_status: 'inactive',
    created_at: '2026-11-21T09:00:00',
    updated_at: '2026-11-21T09:00:00',
  },
]

// ---------- barangays ----------
// The delivery fee depends only on the customer's barangay (dummy fees for now).
export const barangays = [
  { barangay_id: 1, barangay_name: 'North Centro', city_municipality: 'Sipocot', delivery_fee: 40.0, is_active: true },
  { barangay_id: 2, barangay_name: 'South Centro', city_municipality: 'Sipocot', delivery_fee: 40.0, is_active: true },
  { barangay_id: 3, barangay_name: 'Impig', city_municipality: 'Sipocot', delivery_fee: 80.0, is_active: true },
  { barangay_id: 4, barangay_name: 'Tara', city_municipality: 'Sipocot', delivery_fee: 150.0, is_active: true },
  { barangay_id: 5, barangay_name: 'Mangga', city_municipality: 'Sipocot', delivery_fee: 250.0, is_active: true },
]

// ---------- customer_addresses ----------
export const customer_addresses = [
  {
    address_id: 1,
    user_id: 1,
    barangay_id: 1,
    label: 'Home',
    street_address: '12 Rizal St.',
    landmark: 'Near the public market',
    is_default: true,
    is_active: true,
  },
  {
    address_id: 2,
    user_id: 1,
    barangay_id: 3,
    label: 'Work',
    street_address: 'Impig Elementary School',
    landmark: 'Beside the barangay hall',
    is_default: false,
    is_active: true,
  },
]

// ---------- cuisine_types ----------
// The food categories (Home page tabs). image_url: the tab's photo, uploaded by staff (null = a plain icon).
export const cuisine_types = [
  { cuisine_id: 1, cuisine_name: 'Filipino' },
  { cuisine_id: 2, cuisine_name: 'Fast food' },
  { cuisine_id: 3, cuisine_name: 'Silog' },
  { cuisine_id: 4, cuisine_name: 'Milk tea' },
  { cuisine_id: 5, cuisine_name: 'Pizza' },
  { cuisine_id: 6, cuisine_name: 'Desserts' },
]

// ---------- restaurants ----------
// Dummy restaurants from the Stitch design. Replace with the real partner restaurants.
// logo_url: put images in src/assets (or a URL) later; null shows a placeholder.
// fulfillment_type: 'to_buy' = the rider orders and pays at the store with petty cash;
// 'to_pickup' = the operator sends the order to the store by Messenger (messenger_link) and the rider picks it up.
export const restaurants = [
  {
    restaurant_id: 1,
    name: 'Kusina ni Aling Rosa',
    description: 'Comfort breakfast and all-day silog meals',
    address: 'Rizal St., North Centro, Sipocot',
    contact_number: '09171110001',
    logo_url: null,
    open_status: 'open',
    fulfillment_type: 'to_buy',
    messenger_link: null,
    is_active: true,
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    restaurant_id: 2,
    name: 'Golden Roast Express',
    description: 'Lechon manok and Filipino favorites',
    address: 'Maharlika Hwy., South Centro, Sipocot',
    contact_number: '09171110002',
    logo_url: null,
    open_status: 'open',
    fulfillment_type: 'to_pickup',
    messenger_link: 'https://m.me/sonic.demo.store', // PLACEHOLDER: replace with the store's real m.me link,
    is_active: true,
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    restaurant_id: 3,
    name: 'Sipocot Pearl Milk Tea & Snacks',
    description: 'Milk tea, fries and sweet treats',
    address: 'Mabini St., North Centro, Sipocot',
    contact_number: '09171110003',
    logo_url: null,
    open_status: 'open',
    fulfillment_type: 'to_buy',
    messenger_link: null,
    is_active: true,
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    restaurant_id: 4,
    name: "Lola Nena's Halo-Halo",
    description: 'Halo-halo, turon and native kakanin',
    address: 'Burgos St., South Centro, Sipocot',
    contact_number: '09171110004',
    logo_url: null,
    open_status: 'open',
    fulfillment_type: 'to_buy',
    messenger_link: null,
    is_active: true,
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    restaurant_id: 5,
    name: 'Crispy Crust Pizzeria',
    description: 'Oven-baked pizza and pasta',
    address: 'Maharlika Hwy., Impig, Sipocot',
    contact_number: '09171110005',
    logo_url: null,
    open_status: 'closed',
    fulfillment_type: 'to_pickup',
    messenger_link: 'https://m.me/sonic.demo.store', // PLACEHOLDER: replace with the store's real m.me link,
    is_active: true,
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-10-01T08:00:00',
  },
  {
    restaurant_id: 6,
    name: 'Old Town Bakery',
    description: 'Pandesal and breads',
    address: 'Rizal St., North Centro, Sipocot',
    contact_number: '09171110006',
    logo_url: null,
    open_status: 'closed',
    fulfillment_type: 'to_buy',
    messenger_link: null,
    is_active: false, // disabled by staff: hidden from customers
    created_at: '2026-10-01T08:00:00',
    updated_at: '2026-11-01T08:00:00',
  },
]

function storeType(restaurant_id) {
  return restaurants.find((r) => r.restaurant_id === restaurant_id).fulfillment_type
}

// order_restaurants columns for one store of an order: its type snapshot and, for a to-pickup store,
// when and by whom the order was sent by Messenger (null = not sent yet).
function storeSnapshot(restaurant_id, sent_at = null, sent_by = null) {
  const fulfillment_type = storeType(restaurant_id)
  const sent = fulfillment_type === 'to_pickup' && sent_at
  return { fulfillment_type, sent_to_store_at: sent ? sent_at : null, sent_to_store_by: sent ? sent_by : null }
}

// ---------- restaurant_cuisines ----------
export const restaurant_cuisines = [
  { restaurant_id: 1, cuisine_id: 1 },
  { restaurant_id: 1, cuisine_id: 3 },
  { restaurant_id: 2, cuisine_id: 2 },
  { restaurant_id: 2, cuisine_id: 1 },
  { restaurant_id: 3, cuisine_id: 4 },
  { restaurant_id: 3, cuisine_id: 6 },
  { restaurant_id: 4, cuisine_id: 6 },
  { restaurant_id: 4, cuisine_id: 1 },
  { restaurant_id: 5, cuisine_id: 5 },
  { restaurant_id: 5, cuisine_id: 2 },
  { restaurant_id: 6, cuisine_id: 1 },
]

// ---------- restaurant_hours ----------
// day_of_week: 0 = Sunday ... 6 = Saturday. Times use the MySQL TIME format.
let nextHoursId = 1
function weeklyHours(restaurant_id, open_time, close_time, closedDays = []) {
  return [0, 1, 2, 3, 4, 5, 6]
    .filter((day) => !closedDays.includes(day))
    .map((day_of_week) => ({ hours_id: nextHoursId++, restaurant_id, day_of_week, open_time, close_time }))
}

export const restaurant_hours = [
  ...weeklyHours(1, '07:30:00', '20:00:00'),
  ...weeklyHours(2, '08:00:00', '20:30:00'),
  ...weeklyHours(3, '09:00:00', '19:30:00'),
  ...weeklyHours(4, '10:00:00', '20:00:00', [0]), // closed on Sundays
  ...weeklyHours(5, '10:00:00', '20:30:00'),
  ...weeklyHours(6, '07:30:00', '18:00:00'),
]

// ---------- menu_categories ----------
export const menu_categories = [
  { menu_category_id: 1, restaurant_id: 1, category_name: 'Silog Meals', display_order: 1, is_active: true },
  { menu_category_id: 2, restaurant_id: 1, category_name: 'Rice Bowls', display_order: 2, is_active: true },
  { menu_category_id: 3, restaurant_id: 1, category_name: 'Drinks', display_order: 3, is_active: true },
  { menu_category_id: 4, restaurant_id: 2, category_name: 'Lechon Manok', display_order: 1, is_active: true },
  { menu_category_id: 5, restaurant_id: 2, category_name: 'Sides & Drinks', display_order: 2, is_active: true },
  { menu_category_id: 6, restaurant_id: 3, category_name: 'Milk Tea', display_order: 1, is_active: true },
  { menu_category_id: 7, restaurant_id: 3, category_name: 'Snacks', display_order: 2, is_active: true },
  { menu_category_id: 8, restaurant_id: 4, category_name: 'Halo-Halo', display_order: 1, is_active: true },
  { menu_category_id: 9, restaurant_id: 4, category_name: 'Kakanin', display_order: 2, is_active: true },
  { menu_category_id: 10, restaurant_id: 5, category_name: 'Pizza', display_order: 1, is_active: true },
  { menu_category_id: 11, restaurant_id: 5, category_name: 'Pasta', display_order: 2, is_active: true },
]

// ---------- menu_items ----------
// is_available = false means sold out. photo_url null shows a placeholder.
function menuItem(item_id, menu_category_id, name, price, description, is_available = true) {
  return { item_id, menu_category_id, name, description, price, photo_url: null, is_available, is_active: true, updated_at: '2026-11-01T08:00:00' }
}

export const menu_items = [
  menuItem(1, 1, 'Tapsilog', 95.0, 'Cured beef tapa with garlic fried rice, sunny-side-up egg and spiced vinegar.'),
  menuItem(2, 1, 'Longsilog', 85.0, 'Sweet pork longganisa with garlic rice, egg and atchara.'),
  menuItem(3, 1, 'Bangsilog', 110.0, 'Fried marinated bangus belly with garlic rice and egg.', false),
  menuItem(4, 1, 'Tocilog', 85.0, 'Sweet pork tocino with garlic rice and egg.'),
  menuItem(5, 2, 'Pork Adobo Rice Bowl', 99.0, 'Classic pork adobo over steamed rice.'),
  menuItem(6, 2, 'Bicol Express Rice Bowl', 105.0, 'Pork in spicy coconut milk with chili, over rice.'),
  menuItem(7, 3, 'House Blend Iced Tea', 25.0, 'Black tea with calamansi and honey (16 oz).'),
  menuItem(8, 3, 'Bottled Water', 15.0, '500 ml.'),
  menuItem(9, 4, 'Whole Lechon Manok', 320.0, 'Whole roasted chicken with liver sauce.'),
  menuItem(10, 4, 'Half Lechon Manok', 165.0, 'Half roasted chicken with liver sauce.'),
  menuItem(11, 5, 'Java Rice', 25.0, 'One cup of java rice.'),
  menuItem(12, 5, 'Coke Mismo', 20.0, '295 ml bottle.'),
  menuItem(13, 6, 'Brown Sugar Milk Tea', 79.0, 'Brown sugar syrup, fresh milk and tapioca pearls (16 oz).'),
  menuItem(14, 6, 'Taro Milk Tea', 75.0, 'Creamy taro milk tea with pearls (16 oz).'),
  menuItem(15, 6, 'Wintermelon Milk Tea', 69.0, 'Wintermelon milk tea with pearls (16 oz).', false),
  menuItem(16, 7, 'Cheesy Fries', 55.0, 'Shoestring fries with cheese powder.'),
  menuItem(17, 7, 'Siomai (4 pcs)', 45.0, 'Pork siomai with chili garlic and soy sauce.'),
  menuItem(18, 8, 'Halo-Halo Special', 85.0, 'Shaved ice, leche flan, ube, beans and milk.'),
  menuItem(19, 8, 'Mais con Yelo', 55.0, 'Sweet corn, shaved ice and milk.'),
  menuItem(20, 9, 'Turon (3 pcs)', 30.0, 'Banana and langka in crispy wrapper.'),
  menuItem(21, 9, 'Biko', 40.0, 'Sticky rice cake with latik.'),
  menuItem(22, 10, 'Pepperoni Pizza (10")', 299.0, 'Tomato sauce, mozzarella and pepperoni.'),
  menuItem(23, 10, 'Hawaiian Pizza (10")', 279.0, 'Ham, pineapple and mozzarella.'),
  menuItem(24, 11, 'Carbonara', 149.0, 'Creamy carbonara with bacon and garlic bread.'),
]

// Choices on a menu item (decision Dec 14, 2026): flavor, drink type, sides, add-ons. Set per item by staff.
// max_choices 1 = pick one; more = pick up to N. min_choices 1 = required. extra_price is added to the item price.
export const menu_option_groups = [
  { group_id: 1, item_id: 14, name: 'Sugar level', min_choices: 1, max_choices: 1, sort_order: 0 },
  { group_id: 2, item_id: 14, name: 'Drink type', min_choices: 1, max_choices: 1, sort_order: 1 },
  { group_id: 3, item_id: 14, name: 'Add-ons', min_choices: 0, max_choices: 3, sort_order: 2 },
  { group_id: 4, item_id: 10, name: 'Sides', min_choices: 0, max_choices: 2, sort_order: 0 },
]

export const menu_options = [
  { option_id: 1, group_id: 1, name: '100% sweet', extra_price: 0, is_available: true, sort_order: 0 },
  { option_id: 2, group_id: 1, name: '50% sweet', extra_price: 0, is_available: true, sort_order: 1 },
  { option_id: 3, group_id: 1, name: '25% sweet', extra_price: 0, is_available: true, sort_order: 2 },
  { option_id: 4, group_id: 2, name: 'Iced', extra_price: 0, is_available: true, sort_order: 0 },
  { option_id: 5, group_id: 2, name: 'Hot', extra_price: 0, is_available: true, sort_order: 1 },
  { option_id: 6, group_id: 3, name: 'Extra pearls', extra_price: 10, is_available: true, sort_order: 0 },
  { option_id: 7, group_id: 3, name: 'Nata de coco', extra_price: 10, is_available: true, sort_order: 1 },
  { option_id: 8, group_id: 3, name: 'Cream cheese', extra_price: 20, is_available: false, sort_order: 2 },
  { option_id: 9, group_id: 4, name: 'Java rice', extra_price: 25, is_available: true, sort_order: 0 },
  { option_id: 10, group_id: 4, name: 'Atchara', extra_price: 15, is_available: true, sort_order: 1 },
]

// The picked choices of an order line, copied at checkout (order_items.unit_price already includes them).
export const order_item_options = []

// ---------- restaurant_reviews ----------
// One review per delivered order per restaurant (order_id points to customer_orders, mocked later).
export const restaurant_reviews = [
  { review_id: 1, order_id: 1, restaurant_id: 1, rating: 5, comment: 'Masarap ang tapa!', created_at: '2026-11-02T09:00:00' },
  { review_id: 2, order_id: 2, restaurant_id: 1, rating: 5, comment: 'Fast and still hot.', created_at: '2026-11-05T08:30:00' },
  { review_id: 3, order_id: 3, restaurant_id: 1, rating: 4, comment: null, created_at: '2026-11-09T12:10:00' },
  { review_id: 4, order_id: 4, restaurant_id: 2, rating: 4, comment: 'Juicy chicken.', created_at: '2026-11-06T18:00:00' },
  { review_id: 5, order_id: 5, restaurant_id: 2, rating: 5, comment: null, created_at: '2026-11-10T17:45:00' },
  { review_id: 6, order_id: 6, restaurant_id: 3, rating: 5, comment: 'Sakto ang tamis.', created_at: '2026-11-11T15:20:00' },
  { review_id: 7, order_id: 1005, restaurant_id: 3, rating: 5, comment: 'Mabilis dumating!', created_at: '2026-11-15T16:10:00' },
]

// ---------- rider_reviews ----------
// One review per delivered order. The rider is the rider of the completed delivery assignment.
export const rider_reviews = [
  { review_id: 1, order_id: 1005, rating: 5, comment: 'Polite & friendly, Fast delivery.', created_at: '2026-11-15T16:10:00' },
]

// ---------- rate_settings ----------
// The latest row (by effective_from) is the one in use.
export const rate_settings = [
  { setting_id: 1, extra_store_fee: 10.0, rider_share_pct: 70.0, effective_from: '2026-10-01T00:00:00', created_by: 4 },
]

// ---------- favorite_restaurants (NOT in the ERD yet) ----------
// A customer's liked restaurants. Proposed table for the backend:
//   favorite_restaurants(user_id, restaurant_id, created_at), PRIMARY KEY (user_id, restaurant_id)
export const favorite_restaurants = [{ user_id: 1, restaurant_id: 2, created_at: '2026-11-03T10:00:00' }]

// ---------- helpers ----------

// Turns a password into a SHA-256 hex string (stand-in for bcrypt on the server).
async function hashPassword(password) {
  const bytes = new TextEncoder().encode(password)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Never send password_hash to the pages.
// What the browser may see: never password_hash or google_id. has_password = false for an account made with Google.
function withoutPassword(user) {
  const { password_hash, google_id, ...safeUser } = user
  return { ...safeUser, has_password: Boolean(password_hash), google_linked: Boolean(google_id) }
}

function findUserByEmail(email) {
  const wanted = email.trim().toLowerCase()
  return users.find((u) => u.email.toLowerCase() === wanted)
}

// ---------- data access ----------

// Returns { user } on success or { error } with 'invalid', 'suspended' or 'inactive'.
// role (optional) = the login page used: each page accepts only its own role. A correct password on the wrong page
// returns { error: 'wrong_login_page', role } (the account's role, so the page can link to the right login); checked
// after the password, so a wrong password never reveals the role.
export async function login(email, password, role) {
  const user = findUserByEmail(email)
  if (!user) return { error: 'invalid' }

  const hash = await hashPassword(password)
  if (hash !== user.password_hash) return { error: 'invalid' }
  if (role && user.role !== role) return { error: 'wrong_login_page', role: user.role }

  if (user.account_status === 'suspended') return { error: 'suspended' }
  if (user.account_status === 'inactive') return { error: 'inactive' }

  return { user: withoutPassword(user) }
}

// "Continue with Google" (decision Dec 14, 2026: customer and rider pages; the API's POST /auth/google).
// The API gets Google's signed credential and checks it with Google (google-auth-library); here the already-checked
// person is passed in: google = { sub, email, name }. users.google_id = sub; an account made with Google has
// password_hash null (it may set one later: changePassword without the current password).
//   - an account with this google_id, or this email: logged in (the first time its google_id is saved). Same rules as
//     login: wrong_login_page (+ role), suspended, inactive. Email already linked to another Google id: google_mismatch.
//   - none, customer page: { needs_contact: true, profile: { full_name, email } } until contact_number is given, then a
//     new active customer account. None, rider page: { error: 'no_account' } (riders apply first, also with Google:
//     applyAsStaff with google_credential instead of full_name, email, password).
// Operators and the admin: { error: 'invalid_role' } (they keep email + password).
export async function loginWithGoogle(google, role, contact_number) {
  if (!['customer', 'rider'].includes(role)) return { error: 'invalid_role' }
  const email = google.email.trim().toLowerCase()
  const user = users.find((u) => u.google_id === google.sub) || findUserByEmail(email)
  if (user) {
    if (user.google_id && user.google_id !== google.sub) return { error: 'google_mismatch' }
    if (user.role !== role) return { error: 'wrong_login_page', role: user.role }
    if (user.account_status === 'suspended') return { error: 'suspended' }
    if (user.account_status === 'inactive') return { error: 'inactive' }
    user.google_id = google.sub
    return { user: withoutPassword(user) }
  }
  if (role === 'rider') return { error: 'no_account' }
  if (contact_number === undefined) return { needs_contact: true, profile: { full_name: google.name, email } }
  if (!/^09d{9}$/.test(contact_number)) return { error: 'invalid_contact_number' }
  const now = new Date().toISOString()
  const newUser = {
    user_id: users.length + 1, full_name: google.name, email, contact_number, password_hash: null, google_id: google.sub,
    role: 'customer', account_status: 'active', created_at: now, updated_at: now,
  }
  users.push(newUser)
  return { user: withoutPassword(newUser) }
}

// Customer sign-up: the account is active right away. Returns { user } or { error: 'email_taken' }.
export async function registerCustomer({ full_name, email, contact_number, password }) {
  if (findUserByEmail(email)) return { error: 'email_taken' }

  const now = new Date().toISOString()
  const newUser = {
    user_id: users.length + 1,
    full_name: full_name.trim(),
    email: email.trim().toLowerCase(),
    contact_number,
    password_hash: await hashPassword(password),
    role: 'customer',
    account_status: 'active',
    created_at: now,
    updated_at: now,
  }
  users.push(newUser)
  return { user: withoutPassword(newUser) }
}

// "Is this store open right now?" (decision Dec 10, 2026: staff sometimes forget to switch a store to Closed).
// Open now = staff switched it to Open AND it is within its hours today (Philippine time); a store without hours uses
// Sonic's service hours. The system closes a store outside its hours but never opens one by itself.
// open_time = close_time: open all day; close_time before open_time: closes after midnight (still open under
// yesterday's row). Same rule in the API: backend/src/utils/openHours.js.
export const SERVICE_HOURS = { open: '07:30:00', close: '20:30:00' }
function withinHours(time, open, close) {
  if (open === close) return true
  if (open < close) return time >= open && time < close
  return time >= open
}
export function isOpenNow(r, date = new Date()) {
  if (r.open_status !== 'open') return false
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  const time = `${parts.hour}:${parts.minute}:${parts.second}`
  const hours = restaurant_hours.filter((h) => h.restaurant_id === r.restaurant_id)
  if (hours.length === 0) return time >= SERVICE_HOURS.open && time < SERVICE_HOURS.close
  const yesterday = (day + 6) % 7
  return hours.some(
    (h) =>
      (h.day_of_week === day && withinHours(time, h.open_time, h.close_time)) ||
      (h.day_of_week === yesterday && h.close_time < h.open_time && time < h.close_time),
  )
}

// What customers see: open_status = open right now, closed_reason = 'closed' (switched off) | 'outside_hours' | null.
function customerStatus(r) {
  if (isOpenNow(r)) return { open_status: 'open', closed_reason: null }
  return { open_status: 'closed', closed_reason: r.open_status === 'open' ? 'outside_hours' : 'closed' }
}

// A restaurant as customers see it: with details and the open-right-now status.
function forCustomers(r) {
  return { ...withDetails(r), ...customerStatus(r) }
}

// Adds the cuisine names, opening hours and open_now to a restaurant row
// (like the API will return it: restaurants joined with restaurant_cuisines and restaurant_hours).
// open_status stays the staff switch here; customers get forCustomers().
function withDetails(r) {
  return {
    ...r,
    open_now: isOpenNow(r),
    cuisines: restaurant_cuisines
      .filter((rc) => rc.restaurant_id === r.restaurant_id)
      .map((rc) => cuisine_types.find((c) => c.cuisine_id === rc.cuisine_id).cuisine_name),
    hours: restaurant_hours.filter((h) => h.restaurant_id === r.restaurant_id),
  }
}

// Active restaurants for the customer Home screen.
export async function getRestaurants() {
  return restaurants.filter((r) => r.is_active).map(forCustomers)
}

// One active restaurant, or null if it does not exist or is disabled.
export async function getRestaurant(restaurant_id) {
  const restaurant = restaurants.find((r) => r.restaurant_id === restaurant_id && r.is_active)
  return restaurant ? forCustomers(restaurant) : null
}

// A restaurant's active menu categories (in display order), each with its active items.
// A menu item with its choice groups (option_groups: [{ group_id, name, min_choices, max_choices, options: [...] }]),
// as every menu, cart and staff read returns it.
function withOptionGroups(item) {
  const option_groups = menu_option_groups
    .filter((g) => g.item_id === item.item_id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((g) => ({ ...g, options: menu_options.filter((o) => o.group_id === g.group_id).sort((a, b) => a.sort_order - b.sort_order) }))
  return { ...item, option_groups }
}

export async function getMenu(restaurant_id) {
  return menu_categories
    .filter((c) => c.restaurant_id === restaurant_id && c.is_active)
    .sort((a, b) => a.display_order - b.display_order)
    .map((c) => ({
      ...c,
      items: menu_items.filter((i) => i.menu_category_id === c.menu_category_id && i.is_active).map(withOptionGroups),
    }))
}

// Live search on Home: dishes whose name contains the text (any upper/lower case). Only items a customer could
// order now from a listed restaurant: active and available items in active categories of active restaurants.
// -> { items, restaurant_ids }
//    items: the suggestions under the search box, at most 8, names that START with the text first:
//           [{ item_id, name, price, restaurant_id, restaurant_name }]
//    restaurant_ids: EVERY restaurant with a matching dish (not only the 8), so Home can list them all.
// Text shorter than 2 letters -> { items: [], restaurant_ids: [] }.
export async function searchMenuItems(text) {
  const q = String(text ?? '').trim().toLowerCase().slice(0, 50)
  if (q.length < 2) return { items: [], restaurant_ids: [] }
  const matches = menu_items
    .filter((i) => i.is_active && i.is_available && i.name.toLowerCase().includes(q))
    .map((i) => {
      const category = menu_categories.find((c) => c.menu_category_id === i.menu_category_id)
      const restaurant = restaurants.find((r) => r.restaurant_id === category.restaurant_id)
      return category.is_active && restaurant.is_active
        ? { item_id: i.item_id, name: i.name, price: i.price, restaurant_id: restaurant.restaurant_id, restaurant_name: restaurant.name }
        : null
    })
    .filter(Boolean)
    .sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) || a.name.localeCompare(b.name))
  return {
    items: matches.slice(0, 8),
    restaurant_ids: [...new Set(matches.map((m) => m.restaurant_id))].sort((a, b) => a - b),
  }
}

export async function getRestaurantReviews(restaurant_id) {
  return restaurant_reviews.filter((r) => r.restaurant_id === restaurant_id)
}

// The rate settings in use (the latest effective_from).
// The rate_settings row in use now: the latest one whose effective_from has arrived.
function currentRate() {
  const now = new Date()
  return [...rate_settings]
    .filter((r) => new Date(r.effective_from) <= now)
    .sort((a, b) => new Date(b.effective_from) - new Date(a.effective_from))[0]
}

export async function getRateSettings() {
  return currentRate()
}

export async function isFavoriteRestaurant(user_id, restaurant_id) {
  return favorite_restaurants.some((f) => f.user_id === user_id && f.restaurant_id === restaurant_id)
}

// The customer's liked restaurants (active ones only), most recently liked first.
// Same fields as getRestaurants, so the page can reuse RestaurantCard.
export async function getFavoriteRestaurants(user_id) {
  return favorite_restaurants
    .filter((f) => f.user_id === user_id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((f) => restaurants.find((r) => r.restaurant_id === f.restaurant_id && r.is_active))
    .filter(Boolean)
    .map(forCustomers)
}

// Like (true) or unlike (false) a restaurant.
export async function setFavoriteRestaurant(user_id, restaurant_id, liked) {
  const index = favorite_restaurants.findIndex((f) => f.user_id === user_id && f.restaurant_id === restaurant_id)
  if (liked && index === -1) {
    favorite_restaurants.push({ user_id, restaurant_id, created_at: new Date().toISOString() })
  } else if (!liked && index !== -1) {
    favorite_restaurants.splice(index, 1)
  }
}

export async function getCuisineTypes() {
  return cuisine_types
}

// An address with its barangay name, city and delivery fee. A barangay that is not on the price list was typed by
// the customer (barangay_id null, other_barangay + other_city): then unlisted = true and delivery_fee = null, because
// staff set the fee of each order to it before confirming (setDeliveryFee).
function addressView(a) {
  const barangay = barangays.find((b) => b.barangay_id === a.barangay_id)
  return {
    ...a,
    barangay_name: barangay ? barangay.barangay_name : a.other_barangay,
    city_municipality: barangay ? barangay.city_municipality : a.other_city,
    delivery_fee: barangay ? barangay.delivery_fee : null,
    unlisted: !barangay,
  }
}

// A customer's saved addresses, each with its barangay name and delivery fee.
export async function getCustomerAddresses(user_id) {
  return customer_addresses.filter((a) => a.user_id === user_id && a.is_active).map(addressView)
}

// Current data for the items in a cart: each menu item with its restaurant's status, so the cart
// can show items that became sold out, or whose restaurant closed, since they were added.
// Inactive items and restaurants are included (flagged), so the cart can ask to remove them.
export async function getCartItemDetails(item_ids) {
  return menu_items
    .filter((item) => item_ids.includes(item.item_id))
    .map((item) => {
      const category = menu_categories.find((c) => c.menu_category_id === item.menu_category_id)
      const r = restaurants.find((x) => x.restaurant_id === category.restaurant_id)
      return {
        ...withOptionGroups(item),
        restaurant: {
          restaurant_id: r.restaurant_id,
          name: r.name,
          description: r.description,
          ...customerStatus(r),
          is_active: r.is_active,
        },
      }
    })
}

// ---------- rider_profiles ----------
export const rider_profiles = [
  { user_id: 2, vehicle_type: 'Motorcycle', plate_number: 'ABC 1234', availability_status: 'busy' },
  { user_id: 5, vehicle_type: 'Motorcycle', plate_number: 'XYZ 5678', availability_status: 'offline' },
  { user_id: 7, vehicle_type: 'Motorcycle', plate_number: 'DEF 4321', availability_status: 'offline' }, // application waiting for approval
]

// ---------- orders ----------
// Demo orders for Maria (user 1), one per state the tracking page shows:
//   1001 on_the_way (2 stores, rider assigned), 1002 delivered, 1003 cancelled, 1004 pending,
//   1005 delivered and already rated.
// Orders placed at checkout are added after these (1006, 1007, ...).
// Timestamps without a time zone are read as local time.

// "07:32" → today's date at that local time, e.g. "2026-11-22T07:32:00".
// Used for the demo data of "today" (active orders, the rider's open shift).
function todayAt(time) {
  const d = new Date()
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return `${date}T${time}:00`
}

function demoOrder(order_id, order_status, base_delivery_fee, placed_at, extra = {}) {
  return {
    order_id,
    order_number: `SSD-${placed_at.slice(0, 10).replaceAll('-', '')}-${order_id}`,
    customer_id: 1,
    order_status,
    base_delivery_fee,
    order_notes: null,
    dropoff_street: '12 Rizal St.',
    dropoff_barangay: 'North Centro',
    dropoff_city: 'Sipocot',
    dropoff_landmark: 'Near the public market',
    cancellation_reason: null,
    placed_at,
    ...extra,
  }
}

export const customer_orders = [
  demoOrder(1001, 'on_the_way', 40.0, todayAt('10:05'), { order_notes: 'Extra rice, please call when outside.' }),
  demoOrder(1002, 'delivered', 40.0, '2026-11-20T18:02:00', { received_at: '2026-11-20T18:51:00' }),
  demoOrder(1003, 'cancelled', 40.0, '2026-11-19T12:15:00', { cancellation_reason: 'Ordered by mistake.' }),
  demoOrder(1004, 'pending', 40.0, todayAt('11:20')),
  demoOrder(1005, 'delivered', 40.0, '2026-11-15T15:30:00'), // received_at null: shows "Did you get your order?"
]

export const order_restaurants = [
  { order_id: 1001, restaurant_id: 1, is_primary: true, extra_store_fee: 0, ...storeSnapshot(1) },
  { order_id: 1001, restaurant_id: 3, is_primary: false, extra_store_fee: 10.0, ...storeSnapshot(3) },
  { order_id: 1002, restaurant_id: 2, is_primary: true, extra_store_fee: 0, ...storeSnapshot(2, '2026-11-20T18:05:00', 3) },
  { order_id: 1003, restaurant_id: 5, is_primary: true, extra_store_fee: 0, ...storeSnapshot(5) },
  { order_id: 1004, restaurant_id: 4, is_primary: true, extra_store_fee: 0, ...storeSnapshot(4) },
  { order_id: 1005, restaurant_id: 3, is_primary: true, extra_store_fee: 0, ...storeSnapshot(3) },
]

export const order_items = [
  { order_item_id: 1, order_id: 1001, item_id: 1, quantity: 2, unit_price: 95.0, item_name: 'Tapsilog' },
  { order_item_id: 2, order_id: 1001, item_id: 7, quantity: 1, unit_price: 25.0, item_name: 'House Blend Iced Tea' },
  { order_item_id: 3, order_id: 1001, item_id: 13, quantity: 1, unit_price: 79.0, item_name: 'Brown Sugar Milk Tea' },
  { order_item_id: 4, order_id: 1002, item_id: 10, quantity: 1, unit_price: 165.0, item_name: 'Half Lechon Manok' },
  { order_item_id: 5, order_id: 1002, item_id: 11, quantity: 2, unit_price: 25.0, item_name: 'Java Rice' },
  { order_item_id: 6, order_id: 1003, item_id: 22, quantity: 1, unit_price: 299.0, item_name: 'Pepperoni Pizza (10")' },
  { order_item_id: 7, order_id: 1004, item_id: 18, quantity: 2, unit_price: 85.0, item_name: 'Halo-Halo Special' },
  { order_item_id: 8, order_id: 1005, item_id: 13, quantity: 2, unit_price: 79.0, item_name: 'Brown Sugar Milk Tea' },
]

// changed_by: 1 = customer, 3 = operator, 2 = rider
function history(history_id, order_id, status, changed_at, changed_by, remarks = null) {
  return { history_id, order_id, status, changed_by, changed_at, remarks }
}

export const order_status_history = [
  history(1, 1001, 'pending', todayAt('10:05'), 1),
  history(2, 1001, 'confirmed', todayAt('10:07'), 3),
  history(3, 1001, 'preparing', todayAt('10:10'), 3),
  history(4, 1001, 'ready_for_pickup', todayAt('10:28'), 3),
  history(5, 1001, 'picked_up', todayAt('10:35'), 2),
  history(6, 1001, 'on_the_way', todayAt('10:38'), 2),
  history(7, 1002, 'pending', '2026-11-20T18:02:00', 1),
  history(8, 1002, 'confirmed', '2026-11-20T18:04:00', 3),
  history(9, 1002, 'preparing', '2026-11-20T18:06:00', 3),
  history(10, 1002, 'ready_for_pickup', '2026-11-20T18:25:00', 3),
  history(11, 1002, 'picked_up', '2026-11-20T18:31:00', 2),
  history(12, 1002, 'on_the_way', '2026-11-20T18:33:00', 2),
  history(13, 1002, 'delivered', '2026-11-20T18:49:00', 2),
  history(14, 1003, 'pending', '2026-11-19T12:15:00', 1),
  history(15, 1003, 'cancelled', '2026-11-19T12:18:00', 1),
  history(16, 1004, 'pending', todayAt('11:20'), 1),
  history(17, 1005, 'pending', '2026-11-15T15:30:00', 1),
  history(18, 1005, 'confirmed', '2026-11-15T15:31:00', 3),
  history(19, 1005, 'preparing', '2026-11-15T15:33:00', 3),
  history(20, 1005, 'ready_for_pickup', '2026-11-15T15:45:00', 3),
  history(21, 1005, 'picked_up', '2026-11-15T15:50:00', 2),
  history(22, 1005, 'on_the_way', '2026-11-15T15:51:00', 2),
  history(23, 1005, 'delivered', '2026-11-15T16:04:00', 2),
]

export const payments = [
  { payment_id: 1, order_id: 1001, payment_method: 'cod', amount: 344.0, payment_status: 'pending', provider_reference_id: null, created_at: todayAt('10:05'), paid_at: null },
  { payment_id: 2, order_id: 1002, payment_method: 'cod', amount: 255.0, payment_status: 'paid', provider_reference_id: null, created_at: '2026-11-20T18:02:00', paid_at: '2026-11-20T18:49:00' },
  { payment_id: 3, order_id: 1003, payment_method: 'cod', amount: 339.0, payment_status: 'pending', provider_reference_id: null, created_at: '2026-11-19T12:15:00', paid_at: null },
  { payment_id: 4, order_id: 1004, payment_method: 'gcash', amount: 210.0, payment_status: 'pending', provider_reference_id: null, created_at: todayAt('11:20'), paid_at: null },
  { payment_id: 5, order_id: 1005, payment_method: 'cod', amount: 198.0, payment_status: 'paid', provider_reference_id: null, created_at: '2026-11-15T15:30:00', paid_at: '2026-11-15T16:04:00' },
]

// ---------- deliveries + delivery_assignments ----------
// The current rider of a delivery is the assignment with ended_at = null.
export const deliveries = [
  // rider_latitude/longitude/location_at: the rider's latest point ("See rider's location"), near Sipocot town
  { delivery_id: 1, order_id: 1001, delivery_status: 'on_the_way', created_at: todayAt('10:28'), picked_up_at: todayAt('10:35'), delivered_at: null,
    rider_latitude: 13.768012, rider_longitude: 122.977431, rider_location_at: todayAt('10:41') },
  { delivery_id: 2, order_id: 1002, delivery_status: 'delivered', created_at: '2026-11-20T18:25:00', picked_up_at: '2026-11-20T18:31:00', delivered_at: '2026-11-20T18:49:00' },
  { delivery_id: 3, order_id: 1005, delivery_status: 'delivered', created_at: '2026-11-15T15:45:00', picked_up_at: '2026-11-15T15:50:00', delivered_at: '2026-11-15T16:04:00' },
]

export const delivery_assignments = [
  { assignment_id: 1, delivery_id: 1, rider_id: 2, assigned_by: 3, assigned_at: todayAt('10:28'), response_status: 'accepted', responded_at: todayAt('10:29'), ended_at: null, end_reason: null },
  { assignment_id: 2, delivery_id: 2, rider_id: 2, assigned_by: 3, assigned_at: '2026-11-20T18:25:00', response_status: 'accepted', responded_at: '2026-11-20T18:26:00', ended_at: '2026-11-20T18:49:00', end_reason: 'completed' },
  { assignment_id: 3, delivery_id: 3, rider_id: 2, assigned_by: 3, assigned_at: '2026-11-15T15:45:00', response_status: 'accepted', responded_at: '2026-11-15T15:46:00', ended_at: '2026-11-15T16:04:00', end_reason: 'completed' },
]

export async function getBarangays() {
  return barangays.filter((b) => b.is_active)
}

// Saves a new address for a customer. The first address becomes the default.
// Returns the address with its barangay name, city and delivery fee (like getCustomerAddresses).
// Either barangay_id (from the price list), or barangay_id = null with the typed other_barangay and other_city.
// zone (zone / purok) is required by the form; sitio and street_address (house no. / street) are optional.
// latitude / longitude: the exact point from "Use my current location" (optional, both or none).
export async function addCustomerAddress({ user_id, barangay_id, other_barangay = null, other_city = null, label, street_address, zone = null, sitio = null, landmark, house_description = null, latitude = null, longitude = null, is_default = false }) {
  const isFirst = !customer_addresses.some((a) => a.user_id === user_id && a.is_active)
  if (is_default) clearDefaultAddress(user_id)
  const address = {
    address_id: customer_addresses.length + 1,
    user_id,
    barangay_id: barangay_id ?? null,
    other_barangay: barangay_id ? null : other_barangay,
    other_city: barangay_id ? null : other_city,
    label,
    street_address,
    zone,
    sitio,
    landmark,
    house_description, // how the house looks: "pink roof, orange gate"
    latitude,
    longitude,
    is_default: isFirst || is_default,
    is_active: true,
  }
  customer_addresses.push(address)
  return addressView(address)
}

// Online payment with PayMongo (decision Dec 14, 2026): GCash and QR Ph. COD is always offered; the online methods
// only when the API has both PayMongo keys (else an order could never be paid). The API's setting
// ONLINE_PAYMENT_METHODS (default gcash,qr_ph) can add maya and card, which must also be on in the PayMongo dashboard.
const ONLINE_PAYMENT_METHODS = ['gcash', 'qr_ph']

// POST /payments/orders/:id/check: "is my order paid?" The order page asks when it opens (and a few times right after
// PayMongo sends the customer back with ?payment=done). The API asks PayMongo about the order's open payment page and
// marks it paid if PayMongo says so; it never opens a new page. Returns { payment_status } or { error: 'not_online' }.
export async function checkOnlinePayment(order_id, customer_id) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order) return { error: 'not_found' }
  const payment = payments.filter((p) => p.order_id === order_id).at(-1)
  if (!payment || payment.payment_method === 'cod') return { error: 'not_online' }
  return { payment_status: payment.payment_status }
}

// GET /payments/methods (public): which methods checkout shows right now. Returns { methods: ['cod', 'gcash', 'qr_ph'] }.
export async function getPaymentMethods() {
  return { methods: ['cod', ...ONLINE_PAYMENT_METHODS] }
}

// Places an order: one customer_orders row with an address snapshot, one order_restaurants row per
// store (the first is the primary store, the others pay the extra-store fee; each copies the store's
// fulfillment_type), the order_items with
// frozen name and price, the first order_status_history row and a pending payment.
// Like the real API, it checks again that every item can still be ordered.
// An address whose barangay is not on the list (address.unlisted) can't be ordered to until staff set its fee
// (setFeeRequest); the customer sees the fee first. Older orders may still have unlisted_area = true, with the fee set
// while pending (setDeliveryFee); confirming them adds the place to the list.
// Returns { order } or { error: 'unavailable' | 'fee_not_set' | 'payment_method_unavailable' }.
// payment_method_unavailable: an online method that is not switched on (getPaymentMethods), refused before the order exists.
// receiver_name / receiver_contact: someone else receives the order (both or none; none = the customer).
// Choices: each line may have option_ids (menu_options of that item). Every group's rules must hold (a required group
// without a choice or more than max_choices -> 400 invalid_options), a sold-out or unknown choice -> 409 unavailable.
// unit_price = item price + the choices' extra prices; the choices are copied into order_item_options. The same item
// may be two lines with different choices (same choices twice -> 400 duplicate_item).
export async function placeOrder({ customer_id, address, lines, stores, payment_method, order_notes, amount, receiver_name = null, receiver_contact = null }) {
  if (Boolean(receiver_name) !== Boolean(receiver_contact)) return { error: 'receiver_incomplete' }
  if (!(await getPaymentMethods()).methods.includes(payment_method)) return { error: 'payment_method_unavailable' }
  // A place that is not on the list has no fee yet: staff set it first (setFeeRequest), and the customer sees it.
  if (address.unlisted) return { error: 'fee_not_set' }
  for (const line of lines) {
    const item = menu_items.find((i) => i.item_id === line.item_id)
    const category = item && menu_categories.find((c) => c.menu_category_id === item.menu_category_id)
    const restaurant = category && restaurants.find((r) => r.restaurant_id === category.restaurant_id)
    if (!item || !item.is_active || !item.is_available || !restaurant.is_active || !isOpenNow(restaurant)) {
      return { error: 'unavailable' }
    }
    const picked = line.option_ids ?? []
    for (const group of withOptionGroups(item).option_groups) {
      const inGroup = group.options.filter((o) => picked.includes(o.option_id))
      if (inGroup.some((o) => !o.is_available)) return { error: 'unavailable' }
      if (inGroup.length < group.min_choices || inGroup.length > group.max_choices) return { error: 'invalid_options' }
    }
  }

  const rate = await getRateSettings()
  const now = new Date()
  const order_id = 1001 + customer_orders.length
  const datePart = now.toISOString().slice(0, 10).replaceAll('-', '')

  const order = {
    order_id,
    order_number: `SSD-${datePart}-${order_id}`,
    customer_id,
    order_status: 'pending',
    base_delivery_fee: address.unlisted ? 0 : address.delivery_fee,
    order_notes: order_notes || null,
    // the order's own copy of the address: street, zone / purok and sitio in one line
    dropoff_street: [address.street_address, address.zone, address.sitio].filter(Boolean).join(', ').slice(0, 255),
    dropoff_barangay: address.barangay_name,
    dropoff_city: address.city_municipality,
    dropoff_landmark: address.landmark || null,
    dropoff_house_description: address.house_description || null,
    receiver_name: receiver_name || null,
    receiver_contact: receiver_contact || null,
    dropoff_latitude: address.latitude ?? null, // copy of the address's GPS point
    dropoff_longitude: address.longitude ?? null,
    cancellation_reason: null,
    placed_at: now.toISOString(),
    received_at: null,
    unlisted_area: Boolean(address.unlisted),
    fee_set_at: null,
  }
  customer_orders.push(order)

  stores.forEach((store, index) => {
    order_restaurants.push({
      order_id,
      restaurant_id: store.restaurant_id,
      is_primary: index === 0,
      extra_store_fee: index === 0 ? 0 : rate.extra_store_fee,
      ...storeSnapshot(store.restaurant_id), // type snapshot, not sent yet
    })
  })

  for (const line of lines) {
    const order_item_id = order_items.length + 1
    const picked = menu_options.filter((o) => (line.option_ids ?? []).includes(o.option_id))
    order_items.push({
      order_item_id,
      order_id,
      item_id: line.item_id,
      quantity: line.quantity,
      unit_price: line.price + picked.reduce((sum, o) => sum + o.extra_price, 0),
      item_name: line.name,
    })
    for (const option of picked) {
      const group = menu_option_groups.find((g) => g.group_id === option.group_id)
      order_item_options.push({ order_item_option_id: order_item_options.length + 1, order_item_id, option_id: option.option_id,
        group_name: group.name, option_name: option.name, extra_price: option.extra_price })
    }
  }

  order_status_history.push({
    history_id: order_status_history.length + 1,
    order_id,
    status: 'pending',
    changed_by: customer_id,
    changed_at: now.toISOString(),
    remarks: null,
  })

  // COD stays pending until the rider collects the cash. Online methods stay pending until
  // PayMongo confirms the payment (backend, later).
  payments.push({
    payment_id: payments.length + 1,
    order_id,
    payment_method,
    amount,
    payment_status: 'pending',
    provider_reference_id: null,
    created_at: now.toISOString(),
    paid_at: null,
  })

  return { order }
}

// One order with everything the tracking page shows, or null if it is not this customer's order.
// Returns { order, stores, history, payment, rider }:
//   order.fulfillment_type = 'to_pickup' if any store is to_pickup, else 'to_buy' (calc.js, never stored)
//   stores  = order_restaurants with the restaurant name and that store's order_items
//   history = order_status_history, oldest first
//   payment = the latest payments row
//   rider   = the current (or completing) rider with vehicle details, or null if none yet
//   refunds = money going back to the customer (amount, refund_status, refund_method, provider_status, transfer_link,
//             reference_number, processed_at), oldest first
//   item_changes = order_item_changes (items the store didn't have), oldest first, with changed_by_role;
//   order.waiting_for_customer = an item is not available and the customer has not chosen yet
export async function getOrderDetails(order_id, customer_id) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order) return null

  const items = order_items.filter((i) => i.order_id === order_id)
  const stores = order_restaurants
    .filter((r) => r.order_id === order_id)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((r) => {
      const restaurant = restaurants.find((x) => x.restaurant_id === r.restaurant_id)
      return {
        ...r,
        name: restaurant.name,
        items: items.filter((i) => {
          const item = menu_items.find((m) => m.item_id === i.item_id)
          const category = menu_categories.find((c) => c.menu_category_id === item.menu_category_id)
          return category.restaurant_id === r.restaurant_id
        }),
      }
    })

  // Rows are added in the order they happen, so the list is already oldest first
  const orderHistory = order_status_history.filter((h) => h.order_id === order_id)

  const orderPayments = payments.filter((p) => p.order_id === order_id)
  const payment = orderPayments[orderPayments.length - 1] || null

  let rider = null
  const delivery = deliveries.find((d) => d.order_id === order_id)
  if (delivery) {
    const assignments = delivery_assignments.filter((a) => a.delivery_id === delivery.delivery_id)
    const current =
      assignments.find((a) => a.ended_at === null && a.response_status === 'accepted') ||
      assignments.find((a) => a.end_reason === 'completed')
    if (current) {
      const user = users.find((u) => u.user_id === current.rider_id)
      const profile = rider_profiles.find((p) => p.user_id === current.rider_id)
      rider = {
        user_id: user.user_id,
        full_name: user.full_name,
        contact_number: user.contact_number,
        vehicle_type: profile.vehicle_type,
        plate_number: profile.plate_number,
      }
    }
  }

  // "See rider's location": the rider's latest GPS point, only while picked up / on the way (else null).
  const rider_location =
    delivery && delivery.rider_latitude != null && ['picked_up', 'on_the_way'].includes(order.order_status)
      ? { latitude: delivery.rider_latitude, longitude: delivery.rider_longitude, updated_at: delivery.rider_location_at }
      : null

  const item_changes = order_item_changes
    .filter((c) => c.order_id === order_id)
    .map((c) => ({ ...c, changed_by_role: users.find((u) => u.user_id === c.changed_by)?.role }))
  return {
    order: { ...order, fulfillment_type: orderFulfillmentType(stores), waiting_for_customer: hasUnavailableItem(order_id) },
    stores, history: orderHistory, item_changes, payment, rider, rider_location,
    refunds: refunds.filter((r) => payments.some((p) => p.payment_id === r.payment_id && p.order_id === order_id)),
  }
}

// Customers can cancel while the order is pending and only within 10 minutes of placing it (CANCEL_WINDOW_MINUTES,
// cancelDeadline() in calc.js; decision Dec 14, 2026: after that only Sonic can cancel, so no refund for a late change
// of mind): 'cancel_time_over'. At any time until pickup when the store didn't have an item and the order waits for
// their choice ("Cancel the whole order"). Like staff rejecting it: the rider is freed and a paid online
// payment gets a pending refund of what was not refunded yet (the API's cancel.service.js).
// The reason is required and must be a real one (isRealReason: 5+ characters, 3+ letters, not one letter repeated);
// the page offers a list (CUSTOMER_CANCEL_REASONS in labels.js) or "Other reason" written in words.
// Returns { order } or { error: 'not_cancellable' | 'cancel_time_over' | 'reason_required' | 'invalid_reason' }.
export async function cancelOrder(order_id, customer_id, reason) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  const waitingForMe = order && BEFORE_PICKUP.includes(order.order_status) && hasUnavailableItem(order_id)
  if (!order || (order.order_status !== 'pending' && !waitingForMe)) return { error: 'not_cancellable' }
  if (!waitingForMe && Date.now() >= cancelDeadline(order.placed_at).getTime()) return { error: 'cancel_time_over' }
  if (!reason || !reason.trim()) return { error: 'reason_required' }
  if (!isRealReason(reason.trim())) return { error: 'invalid_reason' }
  reason = reason.trim()
  for (const item of order_items.filter((i) => i.order_id === order_id)) {
    item.unavailable_at = null
    item.unavailable_by = null
  }

  order.order_status = 'cancelled'
  order.cancellation_reason = reason
  order_status_history.push({
    history_id: order_status_history.length + 1,
    order_id,
    status: 'cancelled',
    changed_by: customer_id,
    changed_at: new Date().toISOString(),
    remarks: reason,
  })
  return { order: { ...order } }
}

// ---------- An item the store didn't have (decision Dec 10, 2026; the API's items.service.js) ----------
// The store says, after the order was placed, that an item is not available: the operator hears it on Messenger (to
// pickup), the rider sees it at the store (to buy). Staff or the order's accepted rider REPORT it (unavailable_at); the
// order waits (staff advance and the rider's pickup: 'waiting_for_customer'). The customer CHOOSES: continue without it,
// another item of the same store, or cancel the whole order (cancelOrder). Staff may choose for them after calling
// (a reminder shows after 5 minutes); staff or the rider may say it is available after all. The order's items change
// (totals, store message, rider pay stay right) and every step is kept in order_item_changes. The payment follows:
// COD gets the new amount; a paid online order gets a pending refund of the difference, and a replacement may not
// cost more than what was paid ('over_paid_amount').
// Notifications (API): report → the customer ("Kusina doesn't have Tapsilog ×2 right now. Open your order to choose…")
// + staff and the rider; a choice → staff and the rider (by the customer) or the customer (by staff).
export const order_item_changes = []
// Refunds (the API's refunds table). No demo rows. Staff pay them back on the Refunds page (getRefunds below).
export const refunds = []

// ---------- Refunds page (decision Dec 14, 2026; the API's refunds.service.js) ----------
// A refund row is made when a paid online order is cancelled or rejected, paid after cancelling, or its total gets
// lower (an item the store didn't have). Staff pay it back: "Refund via PayMongo" (PayMongo's refund API sends it to the
// same GCash / QR Ph account; it may finish later: webhook payment.refund.updated or "Check status"; QR Ph gives a
// transfer_link the customer opens within 3 days) or "Mark refunded by hand" (with the reference number).
// Completed → the customer is notified and sees it on the order (getOrderDetails: refunds); audit 'refund_completed'.
const refundView = (refund) => {
  const payment = payments.find((p) => p.payment_id === refund.payment_id)
  const order = customer_orders.find((o) => o.order_id === payment.order_id)
  const customer = users.find((u) => u.user_id === order.customer_id)
  return {
    ...refund, payment_method: payment.payment_method, order_id: order.order_id, order_number: order.order_number,
    paid_online: Boolean(payment.provider_reference_id), customer_name: customer.full_name, customer_contact: customer.contact_number,
  }
}

// GET /staff/refunds -> { refunds }: pending ones (oldest first), then those done in the last 14 days
export async function getRefunds() {
  const recent = (r) => r.processed_at && Date.now() - new Date(r.processed_at) < 14 * 86400000
  return {
    refunds: [
      ...refunds.filter((r) => r.refund_status === 'pending').sort((a, b) => a.created_at.localeCompare(b.created_at)),
      ...refunds.filter((r) => r.refund_status !== 'pending' && recent(r)).sort((a, b) => b.processed_at.localeCompare(a.processed_at)),
    ].map(refundView),
  }
}

// POST /staff/refunds/:id/paymongo -> { refund } or { error: 'not_pending' | 'already_sent' | 'not_online' | 'payments_unavailable' }
// (here PayMongo always answers "processing"; the real one may also succeed at once, or give a QR Ph transfer_link)
export async function refundViaPaymongo(staff_id, refund_id) {
  const refund = refunds.find((r) => r.refund_id === refund_id)
  if (!refund) return { error: 'not_found' }
  if (refund.refund_status !== 'pending') return { error: 'not_pending' }
  if (refund.provider_refund_id && refund.provider_status !== 'failed') return { error: 'already_sent' }
  if (!refundView(refund).paid_online) return { error: 'not_online' }
  Object.assign(refund, { refund_method: 'paymongo', provider_refund_id: `ref_${refund_id}`, provider_status: 'processing', processed_by: staff_id })
  return { refund: refundView(refund) }
}

// POST /staff/refunds/:id/check -> { refund } or { error: 'not_sent' }: asks PayMongo (here: it has finished)
export async function checkRefundStatus(staff_id, refund_id) {
  const refund = refunds.find((r) => r.refund_id === refund_id)
  if (!refund) return { error: 'not_found' }
  if (!refund.provider_refund_id) return { error: 'not_sent' }
  if (refund.refund_status === 'pending') {
    Object.assign(refund, { provider_status: 'succeeded', refund_status: 'completed', processed_at: new Date().toISOString() })
    audit(staff_id, 'refund_completed', 'refunds', refund_id, null, { amount: refund.amount, method: 'paymongo' })
  }
  return { refund: refundView(refund) }
}

// POST /staff/refunds/:id/manual { reference_number } -> { refund } or { error: 'reference_required' | 'not_pending' | 'already_sent' }
export async function markRefundedByHand(staff_id, refund_id, reference_number) {
  const refund = refunds.find((r) => r.refund_id === refund_id)
  if (!refund) return { error: 'not_found' }
  const reference = String(reference_number ?? '').trim()
  if (!reference || reference.length > 100) return { error: 'reference_required' }
  if (refund.refund_status !== 'pending') return { error: 'not_pending' }
  if (refund.provider_refund_id && refund.provider_status !== 'failed') return { error: 'already_sent' }
  Object.assign(refund, { refund_status: 'completed', refund_method: 'manual', reference_number: reference, processed_by: staff_id, processed_at: new Date().toISOString() })
  audit(staff_id, 'refund_completed', 'refunds', refund_id, null, { amount: refund.amount, method: 'manual', reference_number: reference })
  return { refund: refundView(refund) }
}
export const BEFORE_PICKUP = ['pending', 'confirmed', 'preparing', 'ready_for_pickup']

function hasUnavailableItem(order_id) {
  return order_items.some((i) => i.order_id === order_id && i.unavailable_at)
}

function storeOfItem(item_id) {
  const item = menu_items.find((m) => m.item_id === item_id)
  return menu_categories.find((c) => c.menu_category_id === item.menu_category_id).restaurant_id
}

function logItemChange(order_id, action, item, changed_by, replacement = null) {
  order_item_changes.push({
    change_id: order_item_changes.length + 1, order_id, action,
    item_name: item.item_name, quantity: item.quantity, unit_price: item.unit_price,
    new_item_name: replacement?.name ?? null, new_quantity: replacement?.quantity ?? null, new_unit_price: replacement?.price ?? null,
    changed_by, changed_at: new Date().toISOString(),
  })
}

function orderTotalNow(order) {
  const items = order_items.filter((i) => i.order_id === order.order_id)
  const fees = order_restaurants.filter((r) => r.order_id === order.order_id).reduce((sum, r) => sum + r.extra_store_fee, 0)
  return orderTotal(items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0), order.base_delivery_fee, fees)
}

function isAcceptedRider(rider_id, order_id) {
  const delivery = deliveries.find((d) => d.order_id === order_id)
  return !!delivery && delivery_assignments.some((a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted')
}

// Report: { ok } or { error: 'not_found' | 'not_allowed' | 'already_reported' | 'payment_required' }
function reportItem(user_id, order, order_item_id) {
  if (!BEFORE_PICKUP.includes(order.order_status)) return { error: 'not_allowed' }
  const payment = payments.filter((p) => p.order_id === order.order_id).at(-1)
  if (payment && payment.payment_method !== 'cod' && payment.payment_status !== 'paid') return { error: 'payment_required' }
  const item = order_items.find((i) => i.order_id === order.order_id && i.order_item_id === order_item_id)
  if (!item) return { error: 'not_found' }
  if (item.unavailable_at) return { error: 'already_reported' }
  item.unavailable_at = new Date().toISOString()
  item.unavailable_by = user_id
  logItemChange(order.order_id, 'unavailable', item, user_id)
  return { ok: true }
}

// Choose: action 'remove' | 'replace' (replacement { item_id, quantity }) | 'available'.
// Returns { ok, total, refund } or { error: 'invalid_action' | 'not_found' | 'not_allowed' | 'not_unavailable' |
// 'last_item' | 'invalid_item' | 'invalid_quantity' | 'over_paid_amount' }.
function resolveItem(user_id, order, order_item_id, action, replacement) {
  if (!['remove', 'replace', 'available'].includes(action)) return { error: 'invalid_action' }
  if (!BEFORE_PICKUP.includes(order.order_status)) return { error: 'not_allowed' }
  const item = order_items.find((i) => i.order_id === order.order_id && i.order_item_id === order_item_id)
  if (!item) return { error: 'not_found' }
  if (!item.unavailable_at) return { error: 'not_unavailable' }
  const total = () => orderTotalNow(order)
  const payment = payments.filter((p) => p.order_id === order.order_id).at(-1)
  const refunded = () => refunds.filter((r) => r.payment_id === payment?.payment_id).reduce((sum, r) => sum + r.amount, 0)

  if (action === 'available') {
    item.unavailable_at = null
    item.unavailable_by = null
    logItemChange(order.order_id, 'available', item, user_id)
    return { ok: true, total: total(), refund: 0 }
  }
  let chosen = null
  if (action === 'remove') {
    if (order_items.filter((i) => i.order_id === order.order_id).length === 1) return { error: 'last_item' }
  } else {
    const menuItem = menu_items.find((m) => m.item_id === Number(replacement?.item_id))
    const quantity = Number(replacement?.quantity ?? item.quantity)
    if (!menuItem || menuItem.item_id === item.item_id || storeOfItem(menuItem.item_id) !== storeOfItem(item.item_id)) return { error: 'invalid_item' }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return { error: 'invalid_quantity' }
    if (!menuItem.is_active || !menuItem.is_available) return { error: 'invalid_item' }
    chosen = { item_id: menuItem.item_id, name: menuItem.name, price: menuItem.price, quantity }
    const newTotal = total() - item.unit_price * item.quantity + chosen.price * quantity
    if (payment?.payment_status === 'paid' && newTotal > payment.amount - refunded()) return { error: 'over_paid_amount' }
  }
  logItemChange(order.order_id, action === 'remove' ? 'removed' : 'replaced', item, user_id, chosen)
  const same = chosen && order_items.find((i) => i.order_id === order.order_id && i.item_id === chosen.item_id)
  if (!chosen || same) {
    if (same) same.quantity += chosen.quantity
    order_items.splice(order_items.indexOf(item), 1)
  } else {
    Object.assign(item, { item_id: chosen.item_id, item_name: chosen.name, unit_price: chosen.price, quantity: chosen.quantity, unavailable_at: null, unavailable_by: null })
  }
  // A store with no items left leaves the order; the next store becomes the main one (no extra-store fee)
  const stores = order_restaurants.filter((r) => r.order_id === order.order_id)
  for (const store of stores) {
    if (!order_items.some((i) => i.order_id === order.order_id && storeOfItem(i.item_id) === store.restaurant_id)) {
      order_restaurants.splice(order_restaurants.indexOf(store), 1)
    }
  }
  const left = order_restaurants.filter((r) => r.order_id === order.order_id)
  if (!left.some((r) => r.is_primary)) Object.assign(left.sort((a, b) => a.restaurant_id - b.restaurant_id)[0], { is_primary: true, extra_store_fee: 0 })

  const newTotal = total()
  let refund = 0
  if (payment?.payment_status === 'paid') {
    refund = Math.max(Math.round((payment.amount - refunded() - newTotal) * 100) / 100, 0)
    if (refund > 0) refunds.push({ refund_id: refunds.length + 1, payment_id: payment.payment_id, amount: refund, reason: `Item not available: ${item.item_name} ×${item.quantity}`, refund_status: 'pending', processed_by: null, created_at: new Date().toISOString(), processed_at: null })
  } else if (payment) {
    payment.amount = newTotal
  }
  return { ok: true, total: newTotal, refund }
}

// Staff: the store said an item is not available (POST /staff/orders/:id/items/:orderItemId/unavailable)
export async function markItemUnavailable(staff_id, order_id, order_item_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  return order ? reportItem(staff_id, order, order_item_id) : { error: 'not_found' }
}

// The order's accepted rider, at the store (POST /rider/deliveries/:orderId/items/:orderItemId/unavailable)
export async function markItemUnavailableByRider(rider_id, order_id, order_item_id) {
  if (!isAcceptedRider(rider_id, order_id)) return { error: 'not_assigned' }
  return reportItem(rider_id, customer_orders.find((o) => o.order_id === order_id), order_item_id)
}

// The rider: it was there after all (POST /rider/deliveries/:orderId/items/:orderItemId/available)
export async function markItemAvailableByRider(rider_id, order_id, order_item_id) {
  if (!isAcceptedRider(rider_id, order_id)) return { error: 'not_assigned' }
  const result = resolveItem(rider_id, customer_orders.find((o) => o.order_id === order_id), order_item_id, 'available')
  return result.error ? result : { ok: true }
}

// The customer's choice: 'remove' or 'replace' (POST /orders/:id/items/:orderItemId/resolve)
export async function resolveUnavailableItem(customer_id, order_id, order_item_id, action, replacement = null) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order) return { error: 'not_found' }
  if (!['remove', 'replace'].includes(action)) return { error: 'invalid_action' }
  return resolveItem(customer_id, order, order_item_id, action, replacement)
}

// Staff choose for the customer after calling: 'remove' | 'replace' | 'available' (POST /staff/orders/:id/items/:orderItemId/resolve)
export async function resolveItemByStaff(staff_id, order_id, order_item_id, action, replacement = null) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  return order ? resolveItem(staff_id, order, order_item_id, action, replacement) : { error: 'not_found' }
}

// "Yes, I got it" on a delivered order: saves received_at (once). After that "Delivered" can no longer be undone.
// The rider is told. Returns { order } or { error: 'not_delivered' }.
export async function confirmOrderReceived(order_id, customer_id) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order || order.order_status !== 'delivered') return { error: 'not_delivered' }
  order.received_at ??= localDateTime(new Date())
  return { order: { ...order } }
}

// "Not yet": the rider marked it delivered but the customer has nothing. The order doesn't change: the rider and
// staff are notified, and whoever tapped "Delivered" by mistake undoes it (undoDelivery / undoOrderByStaff).
// Returns { ok: true } or { error: 'not_delivered' | 'already_received' }.
export async function reportNotReceived(order_id, customer_id) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order || order.order_status !== 'delivered') return { error: 'not_delivered' }
  if (order.received_at) return { error: 'already_received' }
  return { ok: true }
}

// All orders of a customer, newest first. Each entry is getOrderDetails() plus the
// restaurant_reviews of that order (empty if it was not rated yet).
export async function getCustomerOrders(customer_id) {
  const own = customer_orders
    .filter((o) => o.customer_id === customer_id)
    .sort((a, b) => new Date(b.placed_at) - new Date(a.placed_at))
  return Promise.all(
    own.map(async (o) => ({
      ...(await getOrderDetails(o.order_id, customer_id)),
      reviews: restaurant_reviews.filter((r) => r.order_id === o.order_id),
    })),
  )
}

// Reviews already given for an order: { restaurantReviews: [...], riderReview: row or null }
export async function getOrderReviews(order_id) {
  return {
    restaurantReviews: restaurant_reviews.filter((r) => r.order_id === order_id),
    riderReview: rider_reviews.find((r) => r.order_id === order_id) || null,
  }
}

// All reviews of one rider (through the completed delivery assignments). Used for the rider's average.
export async function getRiderReviews(rider_id) {
  const orderIds = delivery_assignments
    .filter((a) => a.rider_id === rider_id && a.end_reason === 'completed')
    .map((a) => deliveries.find((d) => d.delivery_id === a.delivery_id).order_id)
  return rider_reviews.filter((r) => orderIds.includes(r.order_id))
}

// Saves the ratings of a delivered order: one restaurant_reviews row per store and one rider_reviews row.
// restaurantRatings = [{ restaurant_id, rating, comment }], riderRating = { rating, comment } or null.
// Returns { ok: true } or { error: 'not_delivered' | 'already_rated' | 'invalid' }.
export async function submitOrderReviews({ order_id, customer_id, restaurantRatings, riderRating }) {
  const order = customer_orders.find((o) => o.order_id === order_id && o.customer_id === customer_id)
  if (!order || order.order_status !== 'delivered') return { error: 'not_delivered' }
  if (restaurant_reviews.some((r) => r.order_id === order_id) || rider_reviews.some((r) => r.order_id === order_id)) {
    return { error: 'already_rated' }
  }
  const allRatings = [...restaurantRatings, ...(riderRating ? [riderRating] : [])]
  if (allRatings.some((r) => !Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5)) return { error: 'invalid' }

  const now = new Date().toISOString()
  order.received_at ??= now // rating the food means the customer got it
  for (const r of restaurantRatings) {
    restaurant_reviews.push({
      review_id: restaurant_reviews.length + 1,
      order_id,
      restaurant_id: r.restaurant_id,
      rating: r.rating,
      comment: r.comment || null,
      created_at: now,
    })
  }
  if (riderRating) {
    rider_reviews.push({
      review_id: rider_reviews.length + 1,
      order_id,
      rating: riderRating.rating,
      comment: riderRating.comment || null,
      created_at: now,
    })
  }
  return { ok: true }
}

// ---------- profile ----------

// Updates a user's own details. Returns { user } (without password) or { error: 'email_taken' }.
export async function updateUserProfile(user_id, { full_name, email, contact_number }) {
  const cleanEmail = email.trim().toLowerCase()
  if (users.some((u) => u.user_id !== user_id && u.email.toLowerCase() === cleanEmail)) return { error: 'email_taken' }

  const user = users.find((u) => u.user_id === user_id)
  user.full_name = full_name.trim()
  user.email = cleanEmail
  user.contact_number = contact_number
  user.updated_at = new Date().toISOString()
  return { user: withoutPassword(user) }
}

// Returns { ok: true } or { error: 'wrong_password' }.
export async function changePassword(user_id, current_password, new_password) {
  const user = users.find((u) => u.user_id === user_id)
  if ((await hashPassword(current_password)) !== user.password_hash) return { error: 'wrong_password' }
  user.password_hash = await hashPassword(new_password)
  user.updated_at = new Date().toISOString()
  return { ok: true }
}

// Customers, riders and operators delete their own account (My profile). Users are never really deleted (orders,
// shifts and logs point to them): the account becomes inactive, so they can't log in. Staff can reactivate it.
// The admin can't (not_allowed): the system needs its admin. The password is asked again.
// Not while something is unfinished: a customer's order in progress (active_orders), a rider's open shift (shift_open)
// or a closed shift Sonic has not settled yet (unsettled_shift). Operators: the admin is told; riders: staff are told.
export async function deleteOwnAccount(user_id, password) {
  const user = users.find((u) => u.user_id === user_id)
  if (!['customer', 'rider', 'operator'].includes(user.role)) return { error: 'not_allowed' }
  if (!password) return { error: 'missing_fields' }
  if ((await hashPassword(password)) !== user.password_hash) return { error: 'wrong_password' }
  if (user.role === 'customer' && customer_orders.some((o) => o.customer_id === user_id && !['delivered', 'cancelled'].includes(o.order_status))) {
    return { error: 'active_orders' }
  }
  if (user.role === 'rider') {
    const shifts = rider_shifts.filter((sh) => sh.rider_id === user_id)
    if (shifts.some((sh) => sh.status === 'open')) return { error: 'shift_open' }
    if (shifts.some((sh) => !shift_settlements.some((st) => st.shift_id === sh.shift_id))) return { error: 'unsettled_shift' }
    rider_profiles.find((p) => p.user_id === user_id).availability_status = 'offline'
  }
  user.account_status = 'inactive'
  user.updated_at = new Date().toISOString()
  audit(user_id, 'delete_own_account', 'users', user_id, { account_status: 'active' }, { account_status: 'inactive' })
  return { ok: true }
}

// Only one default address per customer
function clearDefaultAddress(user_id) {
  for (const a of customer_addresses) {
    if (a.user_id === user_id) a.is_default = false
  }
}

function findOwnAddress(user_id, address_id) {
  return customer_addresses.find((a) => a.address_id === address_id && a.user_id === user_id && a.is_active)
}

export async function updateCustomerAddress(user_id, address_id, { label, barangay_id, other_barangay = null, other_city = null, street_address, zone = null, sitio = null, landmark, house_description = null, latitude = null, longitude = null, is_default }) {
  const address = findOwnAddress(user_id, address_id)
  if (!address) return { error: 'not_found' }
  if (is_default) clearDefaultAddress(user_id)
  Object.assign(address, {
    label,
    barangay_id: barangay_id ?? null,
    other_barangay: barangay_id ? null : other_barangay,
    other_city: barangay_id ? null : other_city,
    street_address,
    zone,
    sitio,
    landmark,
    house_description,
    latitude,
    longitude,
    is_default: is_default || address.is_default,
  })
  return { ok: true }
}

export async function setDefaultAddress(user_id, address_id) {
  const address = findOwnAddress(user_id, address_id)
  if (!address) return { error: 'not_found' }
  clearDefaultAddress(user_id)
  address.is_default = true
  return { ok: true }
}

// Soft delete (is_active = false). If it was the default, the next saved address becomes the default.
// Past orders keep their own copy of the address, so they are not affected.
export async function deleteCustomerAddress(user_id, address_id) {
  const address = findOwnAddress(user_id, address_id)
  if (!address) return { error: 'not_found' }
  address.is_active = false
  if (address.is_default) {
    address.is_default = false
    const next = customer_addresses.find((a) => a.user_id === user_id && a.is_active)
    if (next) next.is_default = true
  }
  return { ok: true }
}

// =====================================================================
// RIDER: pay settings, shifts, earnings, deductions, petty cash
// =====================================================================

// ---------- gas_allowance_tiers (PLACEHOLDER amounts: replace with Sonic's real tiers) ----------
// By barangay delivery fee (extra-store fees excluded). Below the lowest tier = no allowance.
// Matches the CLAUDE.md example: fee ₱250.00 → allowance ₱50.00.
export const gas_allowance_tiers = [
  { tier_id: 1, min_delivery_fee: 51.0, max_delivery_fee: 100.0, allowance_amount: 10.0, is_active: true },
  { tier_id: 2, min_delivery_fee: 101.0, max_delivery_fee: 150.0, allowance_amount: 20.0, is_active: true },
  { tier_id: 3, min_delivery_fee: 151.0, max_delivery_fee: 300.0, allowance_amount: 50.0, is_active: true },
  { tier_id: 4, min_delivery_fee: 301.0, max_delivery_fee: 599.0, allowance_amount: 80.0, is_active: true },
  { tier_id: 5, min_delivery_fee: 600.0, max_delivery_fee: null, allowance_amount: 120.0, is_active: true },
]

// ---------- deduction_types ----------
export const deduction_types = [
  { deduction_type_id: 1, name: 'Operator fee', amount: 10.0, frequency: 'per_delivery', is_rider_savings: false, is_active: true },
  { deduction_type_id: 2, name: 'Box rent', amount: 10.0, frequency: 'per_shift', is_rider_savings: false, is_active: true },
  { deduction_type_id: 3, name: 'Rider savings', amount: 10.0, frequency: 'per_shift', is_rider_savings: true, is_active: true },
]

export const rider_shifts = []
export const delivery_earnings = []
export const applied_deductions = []
export const rider_savings_entries = []
export const petty_cash_transactions = []
export const shift_settlements = []

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// Charges a deduction to a shift. Rider savings are also deposited to the savings ledger.
function applyDeduction(type, shift, earning_id, applied_at) {
  const row = {
    applied_deduction_id: applied_deductions.length + 1,
    deduction_type_id: type.deduction_type_id,
    shift_id: shift.shift_id,
    earning_id,
    amount: type.amount,
    applied_at,
  }
  applied_deductions.push(row)
  if (type.is_rider_savings) {
    rider_savings_entries.push({
      entry_id: rider_savings_entries.length + 1,
      rider_id: shift.rider_id,
      applied_deduction_id: row.applied_deduction_id,
      entry_type: 'deposit',
      amount: type.amount,
      processed_by: null,
      note: null,
      created_at: applied_at,
    })
  }
}

// Per-shift deductions (box rent, savings) are charged when the shift starts.
function openShift(rider_id, started_at) {
  const shift = {
    shift_id: rider_shifts.length + 1,
    rider_id,
    shift_date: started_at.slice(0, 10),
    started_at,
    ended_at: null,
    status: 'open',
  }
  rider_shifts.push(shift)
  for (const type of deduction_types.filter((t) => t.is_active && t.frequency === 'per_shift')) {
    applyDeduction(type, shift, null, started_at)
  }
  return shift
}

// Records a delivered order's pay snapshot and the per-delivery deductions.
function recordEarning(delivery, shift, created_at) {
  const order = customer_orders.find((o) => o.order_id === delivery.order_id)
  const rate = currentRate()
  const earning = {
    earning_id: delivery_earnings.length + 1,
    delivery_id: delivery.delivery_id,
    shift_id: shift.shift_id,
    gas_allowance_amount: gasAllowanceFor(order.base_delivery_fee, gas_allowance_tiers),
    rider_share_pct: rate.rider_share_pct,
    created_at,
  }
  delivery_earnings.push(earning)
  for (const type of deduction_types.filter((t) => t.is_active && t.frequency === 'per_delivery')) {
    applyDeduction(type, shift, earning.earning_id, created_at)
  }
}

// Demo: a delivered order with everything a real one has (items, history, payment, delivery,
// rider assignment, earning). items = [{ item_id, quantity }] from the given stores.
function seedDeliveredOrder({ order_id, customer_id, store_ids, items, barangay_id, street, placed, delivered, payment_method, shift }) {
  const barangay = barangays.find((b) => b.barangay_id === barangay_id)
  const order = {
    order_id,
    order_number: `SSD-${placed.slice(0, 10).replaceAll('-', '')}-${order_id}`,
    customer_id,
    order_status: 'delivered',
    base_delivery_fee: barangay.delivery_fee,
    order_notes: null,
    dropoff_street: street,
    dropoff_barangay: barangay.barangay_name,
    dropoff_city: barangay.city_municipality,
    dropoff_landmark: null,
    cancellation_reason: null,
    placed_at: placed,
    received_at: delivered,
  }
  customer_orders.push(order)

  store_ids.forEach((restaurant_id, index) => {
    order_restaurants.push({ order_id, restaurant_id, is_primary: index === 0, extra_store_fee: index === 0 ? 0 : 10.0, ...storeSnapshot(restaurant_id, placed, 3) })
  })
  for (const { item_id, quantity } of items) {
    const item = menu_items.find((m) => m.item_id === item_id)
    order_items.push({ order_item_id: order_items.length + 1, order_id, item_id, quantity, unit_price: item.price, item_name: item.name })
  }

  // Status history, a few minutes apart, ending at "delivered"
  const steps = ['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'on_the_way']
  const start = new Date(placed).getTime()
  const end = new Date(delivered).getTime()
  steps.forEach((status, i) => {
    const time = new Date(start + ((end - start) * i) / steps.length)
    order_status_history.push({
      history_id: order_status_history.length + 1,
      order_id,
      status,
      changed_by: i === 0 ? customer_id : i < 4 ? 3 : shift.rider_id,
      changed_at: localDateTime(time),
      remarks: null,
    })
  })
  order_status_history.push({ history_id: order_status_history.length + 1, order_id, status: 'delivered', changed_by: shift.rider_id, changed_at: delivered, remarks: null })

  const ownItems = order_items.filter((i) => i.order_id === order_id)
  const ownStores = order_restaurants.filter((r) => r.order_id === order_id)
  const amount = orderTotal(orderItemsSubtotal(ownItems), order.base_delivery_fee, orderExtraStoreFees(ownStores))
  payments.push({
    payment_id: payments.length + 1,
    order_id,
    payment_method,
    amount,
    payment_status: 'paid', // COD: the rider collected the cash
    provider_reference_id: payment_method === 'cod' ? null : `PM-DEMO-${order_id}`,
    created_at: placed,
    paid_at: payment_method === 'cod' ? delivered : placed,
  })

  const delivery = {
    delivery_id: deliveries.length + 1,
    order_id,
    delivery_status: 'delivered',
    created_at: placed,
    picked_up_at: placed,
    delivered_at: delivered,
  }
  deliveries.push(delivery)
  delivery_assignments.push({
    assignment_id: delivery_assignments.length + 1,
    delivery_id: delivery.delivery_id,
    rider_id: shift.rider_id,
    assigned_by: 3,
    assigned_at: placed,
    response_status: 'accepted',
    responded_at: placed,
    ended_at: delivered,
    end_reason: 'completed',
  })
  recordEarning(delivery, shift, delivered)
}

// Date → "2026-11-22T08:05:00" (local time, like the other demo timestamps)
function localDateTime(date) {
  return `${localDate(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:00`
}

// ---------- Demo: Marcelo (rider 2) has an open shift today ----------
// 3 deliveries done (2 COD, 1 GCash), order 1001 (Maria) is on the way, ₱500.00 petty cash issued.
const demoShift = openShift(2, todayAt('07:32'))
petty_cash_transactions.push({
  txn_id: 1,
  shift_id: demoShift.shift_id,
  order_id: null,
  txn_type: 'cash_issued',
  amount: 500.0,
  gcash_reference_id: null,
  processed_by: 3,
  note: 'Start of shift',
  created_at: todayAt('07:35'),
})
seedDeliveredOrder({ order_id: 1006, customer_id: 6, store_ids: [1], items: [{ item_id: 1, quantity: 1 }], barangay_id: 4, street: 'Purok 2, Tara', placed: todayAt('07:50'), delivered: todayAt('08:20'), payment_method: 'cod', shift: demoShift })
seedDeliveredOrder({ order_id: 1007, customer_id: 6, store_ids: [2, 3], items: [{ item_id: 10, quantity: 1 }, { item_id: 14, quantity: 1 }], barangay_id: 5, street: 'Zone 1, Mangga', placed: todayAt('08:30'), delivered: todayAt('09:10'), payment_method: 'cod', shift: demoShift })
seedDeliveredOrder({ order_id: 1008, customer_id: 6, store_ids: [4], items: [{ item_id: 18, quantity: 2 }], barangay_id: 3, street: 'Impig Elementary School', placed: todayAt('09:15'), delivered: todayAt('09:45'), payment_method: 'gcash', shift: demoShift })

// ---------- Rider data access ----------

// Everything the rider dashboard shows. Returns:
//   profile        rider_profiles row (availability_status)
//   shift          the open shift, or the latest shift, or null
//   hasShiftToday  true if the rider already had a shift today (one shift per day)
//   deliveries     delivered orders of that shift: { earning, order, stores, payment } (pay inputs)
//   deductions     applied_deductions of that shift, with the deduction name
//   pettyCash      petty_cash_transactions of that shift
//   activeDelivery the order the rider is delivering now (getOrderDetails shape) or null
export async function getRiderDashboard(rider_id) {
  const profile = rider_profiles.find((p) => p.user_id === rider_id)
  const shifts = rider_shifts
    .filter((s) => s.rider_id === rider_id)
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
  const shift = shifts.find((s) => s.status === 'open') || shifts[0] || null
  const hasShiftToday = shifts.some((s) => s.shift_date === localDate())

  let shiftDeliveries = []
  let deductions = []
  let pettyCash = []
  if (shift) {
    const earnings = delivery_earnings.filter((e) => e.shift_id === shift.shift_id)
    shiftDeliveries = await Promise.all(
      earnings.map(async (earning) => {
        const delivery = deliveries.find((d) => d.delivery_id === earning.delivery_id)
        const order = customer_orders.find((o) => o.order_id === delivery.order_id)
        const details = await getOrderDetails(order.order_id, order.customer_id)
        return { earning, order: details.order, stores: details.stores, payment: details.payment }
      }),
    )
    deductions = applied_deductions
      .filter((d) => d.shift_id === shift.shift_id)
      .map((d) => ({ ...d, name: deduction_types.find((t) => t.deduction_type_id === d.deduction_type_id).name }))
    pettyCash = petty_cash_transactions.filter((t) => t.shift_id === shift.shift_id)
  }

  // Current delivery = accepted assignment that has not ended
  let activeDelivery = null
  const assignment = delivery_assignments.find((a) => a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted')
  if (assignment) {
    const delivery = deliveries.find((d) => d.delivery_id === assignment.delivery_id)
    const order = customer_orders.find((o) => o.order_id === delivery.order_id)
    activeDelivery = await getOrderDetails(order.order_id, order.customer_id)
  }

  return { profile: { ...profile }, shift: shift && { ...shift }, hasShiftToday, deliveries: shiftDeliveries, deductions, pettyCash, activeDelivery }
}

// Starts today's shift. One shift per rider per day. The rider becomes available, and the oldest to-buy
// orders waiting for a rider are auto-assigned (backend: dispatch/autoAssign.js). Returns { shift } or { error }.
export async function startShift(rider_id) {
  const shifts = rider_shifts.filter((s) => s.rider_id === rider_id)
  if (shifts.some((s) => s.status === 'open')) return { error: 'already_open' }
  if (shifts.some((s) => s.shift_date === localDate())) return { error: 'already_today' }
  const shift = openShift(rider_id, localDateTime(new Date()))
  rider_profiles.find((p) => p.user_id === rider_id).availability_status = 'available'
  return { shift: { ...shift } }
}

// Ends the open shift (not allowed while a delivery is in progress). Returns { shift } or { error }.
export async function endShift(rider_id) {
  const shift = rider_shifts.find((s) => s.rider_id === rider_id && s.status === 'open')
  if (!shift) return { error: 'no_open_shift' }
  if (delivery_assignments.some((a) => a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted')) {
    return { error: 'delivery_in_progress' }
  }
  shift.status = 'closed'
  shift.ended_at = localDateTime(new Date())
  rider_profiles.find((p) => p.user_id === rider_id).availability_status = 'offline'
  return { shift: { ...shift } }
}

// rider_profiles.availability_status: 'available' | 'busy' | 'offline' (only during an open shift).
// Becoming 'available' also auto-assigns the oldest waiting to-buy order (backend: dispatch/autoAssign.js).
export async function setRiderAvailability(rider_id, availability_status) {
  if (!rider_shifts.some((s) => s.rider_id === rider_id && s.status === 'open')) return { error: 'no_open_shift' }
  rider_profiles.find((p) => p.user_id === rider_id).availability_status = availability_status
  return { ok: true }
}

// ---------- Demo: a new dispatch waiting for Marcelo's answer ----------
// Order 1009 (Liza, 2 stores, COD) was assigned to rider 2 a few minutes ago: response_status = 'pending'.
function minutesAgo(minutes) {
  return localDateTime(new Date(Date.now() - minutes * 60000))
}
;(function seedNewDispatch() {
  const order_id = 1009
  const barangay = barangays.find((b) => b.barangay_id === 2) // South Centro
  const placed = minutesAgo(14)
  customer_orders.push({
    order_id,
    order_number: `SSD-${placed.slice(0, 10).replaceAll('-', '')}-${order_id}`,
    customer_id: 6,
    order_status: 'preparing',
    base_delivery_fee: barangay.delivery_fee,
    order_notes: 'Please bring change for ₱500.',
    dropoff_street: 'Purok 2, San Juan Ave.',
    dropoff_barangay: barangay.barangay_name,
    dropoff_city: barangay.city_municipality,
    dropoff_landmark: 'Near the covered basketball court',
    cancellation_reason: null,
    placed_at: placed,
  })
  order_restaurants.push({ order_id, restaurant_id: 1, is_primary: true, extra_store_fee: 0, ...storeSnapshot(1) })
  order_restaurants.push({ order_id, restaurant_id: 3, is_primary: false, extra_store_fee: 10.0, ...storeSnapshot(3) })
  for (const [item_id, quantity] of [[2, 1], [5, 1], [16, 1]]) {
    const item = menu_items.find((m) => m.item_id === item_id)
    order_items.push({ order_item_id: order_items.length + 1, order_id, item_id, quantity, unit_price: item.price, item_name: item.name })
  }
  for (const [status, minutes, by] of [['pending', 14, 6], ['confirmed', 12, 3], ['preparing', 10, 3]]) {
    order_status_history.push({ history_id: order_status_history.length + 1, order_id, status, changed_by: by, changed_at: minutesAgo(minutes), remarks: null })
  }
  const amount = orderTotal(
    orderItemsSubtotal(order_items.filter((i) => i.order_id === order_id)),
    barangay.delivery_fee,
    orderExtraStoreFees(order_restaurants.filter((r) => r.order_id === order_id)),
  )
  payments.push({ payment_id: payments.length + 1, order_id, payment_method: 'cod', amount, payment_status: 'pending', provider_reference_id: null, created_at: placed, paid_at: null })
  const delivery = { delivery_id: deliveries.length + 1, order_id, delivery_status: 'assigned', created_at: minutesAgo(3), picked_up_at: null, delivered_at: null }
  deliveries.push(delivery)
  delivery_assignments.push({
    assignment_id: delivery_assignments.length + 1,
    delivery_id: delivery.delivery_id,
    rider_id: 2,
    assigned_by: 3,
    assigned_at: minutesAgo(2),
    response_status: 'pending',
    responded_at: null,
    ended_at: null,
    end_reason: null,
  })
})()

// ---------- Rider deliveries ----------

// Adds what the rider needs to an order: pickup addresses and the customer's name and number.
async function riderOrderView(order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  const details = await getOrderDetails(order_id, order.customer_id)
  const customer = users.find((u) => u.user_id === order.customer_id)
  return {
    ...details,
    stores: details.stores.map((s) => {
      const restaurant = restaurants.find((r) => r.restaurant_id === s.restaurant_id)
      return { ...s, address: restaurant.address, contact_number: restaurant.contact_number, messenger_link: restaurant.messenger_link }
    }),
    customer: { full_name: customer.full_name, contact_number: customer.contact_number },
  }
}

// The rider's open assignments: { pending: [...], active: [...], shiftIsOpen, availability, tiers, rate }.
//   pending = assigned, waiting for Accept/Reject; active = accepted and not yet delivered.
// Each entry is riderOrderView() + its assignment. tiers and rate are for the pay preview (calc.js).
export async function getRiderDeliveries(rider_id) {
  const open = delivery_assignments.filter((a) => a.rider_id === rider_id && a.ended_at === null)
  const withOrder = await Promise.all(
    open.map(async (assignment) => {
      const delivery = deliveries.find((d) => d.delivery_id === assignment.delivery_id)
      return { assignment: { ...assignment }, ...(await riderOrderView(delivery.order_id)) }
    }),
  )
  return {
    pending: withOrder.filter((x) => x.assignment.response_status === 'pending'),
    active: withOrder.filter((x) => x.assignment.response_status === 'accepted'),
    shiftIsOpen: rider_shifts.some((s) => s.rider_id === rider_id && s.status === 'open'),
    availability: rider_profiles.find((p) => p.user_id === rider_id).availability_status,
    tiers: gas_allowance_tiers,
    rate: currentRate(),
  }
}

function findOpenAssignment(rider_id, assignment_id) {
  return delivery_assignments.find((a) => a.assignment_id === assignment_id && a.rider_id === rider_id && a.ended_at === null)
}

// Accept a new dispatch (needs an open shift). The rider becomes busy.
export async function acceptAssignment(rider_id, assignment_id) {
  const assignment = findOpenAssignment(rider_id, assignment_id)
  if (!assignment || assignment.response_status !== 'pending') return { error: 'not_found' }
  if (!rider_shifts.some((s) => s.rider_id === rider_id && s.status === 'open')) return { error: 'no_open_shift' }
  assignment.response_status = 'accepted'
  assignment.responded_at = localDateTime(new Date())
  rider_profiles.find((p) => p.user_id === rider_id).availability_status = 'busy'
  return { ok: true }
}

// Reject a new dispatch: the assignment ends. A to-buy order is auto-assigned to the next free rider
// (never back to a rider who rejected it); if nobody is free it waits. The operator can always assign by hand.
export async function rejectAssignment(rider_id, assignment_id) {
  const assignment = findOpenAssignment(rider_id, assignment_id)
  if (!assignment || assignment.response_status !== 'pending') return { error: 'not_found' }
  const now = localDateTime(new Date())
  assignment.response_status = 'rejected'
  assignment.responded_at = now
  assignment.ended_at = now
  assignment.end_reason = 'rejected'
  return { ok: true }
}

// The rider's one main action: ready_for_pickup → picked_up → on_the_way → delivered.
// A to-buy order has no store preparing it on Sonic's side: the rider buys it, so they may go from
// confirmed, preparing or ready_for_pickup straight to picked_up ("Bought and picked up").
// A to-pickup order still needs ready_for_pickup (the store said it is ready).
// Delivered: COD is marked paid (the rider collected the cash), the earning and the per-delivery
// deduction are recorded in the open shift, and the assignment ends as completed. The rider is then free
// again, and the oldest to-buy order waiting for a rider goes to them (backend: dispatch/autoAssign.js).
// Returns { order } or { error: 'not_assigned' | 'not_ready' | 'no_open_shift' }.
export const NEXT_DELIVERY_STATUS = { ready_for_pickup: 'picked_up', picked_up: 'on_the_way', on_the_way: 'delivered' }
export const TO_BUY_NEXT_DELIVERY_STATUS = { ...NEXT_DELIVERY_STATUS, confirmed: 'picked_up', preparing: 'picked_up' }

function orderTypeOf(order_id) {
  return orderFulfillmentType(order_restaurants.filter((r) => r.order_id === order_id))
}

export async function advanceDelivery(rider_id, order_id) {
  const delivery = deliveries.find((d) => d.order_id === order_id)
  const assignment =
    delivery &&
    delivery_assignments.find(
      (a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted',
    )
  if (!assignment) return { error: 'not_assigned' }

  const order = customer_orders.find((o) => o.order_id === order_id)
  const steps = orderTypeOf(order_id) === 'to_buy' ? TO_BUY_NEXT_DELIVERY_STATUS : NEXT_DELIVERY_STATUS
  const next = steps[order.order_status]
  if (!next) return { error: 'not_ready' }
  if (next === 'picked_up' && hasUnavailableItem(order_id)) return { error: 'waiting_for_customer' } // the customer chooses first
  const shift = rider_shifts.find((s) => s.rider_id === rider_id && s.status === 'open')
  if (!shift) return { error: 'no_open_shift' }

  const now = localDateTime(new Date())
  order.order_status = next
  order_status_history.push({ history_id: order_status_history.length + 1, order_id, status: next, changed_by: rider_id, changed_at: now, remarks: null })
  delivery.delivery_status = next
  if (next === 'picked_up') delivery.picked_up_at = now

  if (next === 'delivered') {
    delivery.delivered_at = now
    clearRiderLocation(delivery) // no longer needed once delivered (privacy)
    assignment.ended_at = now
    assignment.end_reason = 'completed'
    const payment = payments.filter((p) => p.order_id === order_id).pop()
    if (payment && payment.payment_method === 'cod' && payment.payment_status === 'pending') {
      payment.payment_status = 'paid'
      payment.paid_at = now
    }
    recordEarning(delivery, shift, now)
    const stillBusy = delivery_assignments.some((a) => a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted')
    if (!stillBusy) rider_profiles.find((p) => p.user_id === rider_id).availability_status = 'available'
  }
  return { order: { ...order } }
}

// Undo (after a misclick). Delivered → on_the_way puts back everything "Delivered" did: the earning, its
// per-delivery deductions (and savings deposits), the COD payment (unpaid again), the assignment (current again)
// and the rider's availability (busy). Only until the customer confirms receipt, and only while the shift that
// holds the earning is open (a closed shift may already be settled).
// Returns the rider id, or { error: 'already_received' | 'not_allowed' | 'shift_closed' }.
function reopenDelivery(order, rider_id = null) {
  if (order.received_at) return { error: 'already_received' }
  const delivery = deliveries.find((d) => d.order_id === order.order_id)
  const assignment = delivery_assignments.findLast((a) => a.delivery_id === delivery?.delivery_id && a.end_reason === 'completed')
  const earning = delivery_earnings.find((e) => e.delivery_id === delivery?.delivery_id)
  if (!assignment || !earning || (rider_id && assignment.rider_id !== rider_id)) return { error: 'not_allowed' }
  if (rider_shifts.find((s) => s.shift_id === earning.shift_id).status !== 'open') return { error: 'shift_closed' }

  const deductionIds = applied_deductions.filter((d) => d.earning_id === earning.earning_id).map((d) => d.applied_deduction_id)
  removeWhere(rider_savings_entries, (e) => deductionIds.includes(e.applied_deduction_id))
  removeWhere(applied_deductions, (d) => d.earning_id === earning.earning_id)
  removeWhere(delivery_earnings, (e) => e.earning_id === earning.earning_id)
  delivery.delivery_status = 'on_the_way'
  delivery.delivered_at = null
  assignment.ended_at = null
  assignment.end_reason = null
  const payment = payments.filter((p) => p.order_id === order.order_id).pop()
  if (payment && payment.payment_method === 'cod' && payment.payment_status === 'paid') {
    payment.payment_status = 'pending'
    payment.paid_at = null
  }
  const profile = rider_profiles.find((p) => p.user_id === assignment.rider_id)
  if (profile.availability_status === 'available') profile.availability_status = 'busy'
  return assignment.rider_id
}

// "See rider's location": the rider's phone sends its GPS point while the order is picked up or on the way (a new GPS
// fix at most every 30 s while the delivery page is open). Only the latest point is kept on the delivery; the customer
// and staff see it as order details' rider_location and open it in Google Maps. No notification (too frequent).
// measured_at (optional) = when the GPS measured the point; saved as rider_location_at so an old point never shows as
// "just now". A future time counts as now; a point older than the saved one (sent late) is ignored.
// Returns { ok: true, rider_location_at } or { error: 'not_assigned' | 'not_on_the_way' | 'invalid_location' }.
export async function shareRiderLocation(rider_id, order_id, latitude, longitude, measured_at = null) {
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (latitude == null || longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { error: 'invalid_location' }
  }
  const measured = measured_at == null ? new Date() : new Date(measured_at)
  if (Number.isNaN(measured.getTime())) return { error: 'invalid_location' }
  const delivery = deliveries.find((d) => d.order_id === order_id)
  const assignment =
    delivery &&
    delivery_assignments.find((a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted')
  if (!assignment) return { error: 'not_assigned' }
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!['picked_up', 'on_the_way'].includes(order.order_status)) return { error: 'not_on_the_way' }

  const at = new Date(Math.min(measured.getTime(), Date.now()))
  if (delivery.rider_location_at && at < new Date(delivery.rider_location_at)) return { ok: true, rider_location_at: delivery.rider_location_at }
  delivery.rider_latitude = Math.round(lat * 1e6) / 1e6
  delivery.rider_longitude = Math.round(lng * 1e6) / 1e6
  delivery.rider_location_at = at.toISOString()
  return { ok: true, rider_location_at: delivery.rider_location_at }
}

// Delivered or cancelled: the rider's last point is erased.
function clearRiderLocation(delivery) {
  delivery.rider_latitude = null
  delivery.rider_longitude = null
  delivery.rider_location_at = null
}

// The rider undoes their latest step: on_the_way → picked_up, picked_up → the status before pickup (confirmed,
// preparing or ready_for_pickup), delivered → on_the_way (see reopenDelivery). The history row says "Undo: <step>".
// Returns { order } or { error: 'not_assigned' | 'nothing_to_undo' | 'already_received' | 'not_allowed' | 'shift_closed' }.
export async function undoDelivery(rider_id, order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!order) return { error: 'not_assigned' }
  const undone = order.order_status
  const delivery = deliveries.find((d) => d.order_id === order_id)
  let previous
  if (undone === 'delivered') {
    const result = reopenDelivery(order, rider_id)
    if (result.error) return result
    previous = 'on_the_way'
  } else if (undone === 'picked_up' || undone === 'on_the_way') {
    const mine = delivery_assignments.some(
      (a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted',
    )
    if (!mine) return { error: 'not_assigned' }
    const beforePickup = order_status_history
      .filter((h) => h.order_id === order_id && ['confirmed', 'preparing', 'ready_for_pickup'].includes(h.status))
      .pop()?.status ?? 'confirmed'
    previous = undone === 'on_the_way' ? 'picked_up' : beforePickup
    delivery.delivery_status = previous === 'picked_up' ? 'picked_up' : 'assigned'
    if (previous !== 'picked_up') delivery.picked_up_at = null
  } else {
    return { error: 'nothing_to_undo' }
  }
  order.order_status = previous
  order_status_history.push({ history_id: order_status_history.length + 1, order_id, status: previous, changed_by: rider_id, changed_at: localDateTime(new Date()), remarks: `Undo: ${ORDER_STATUS_LABELS[undone]}` })
  return { order: { ...order } }
}

// One delivery of this rider (pending, in progress or completed), or null if it is not theirs.
// Returns riderOrderView() + { assignment, earning (once delivered), shiftPettyCash, orderPurchases,
// shiftIsOpen, tiers, rate }. shiftPettyCash is the open shift's ledger (for "on hand", calc.js).
export async function getRiderDeliveryDetails(rider_id, order_id) {
  const delivery = deliveries.find((d) => d.order_id === order_id)
  if (!delivery) return null
  const assignments = delivery_assignments.filter((a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id)
  const assignment =
    assignments.find((a) => a.ended_at === null) || assignments.find((a) => a.end_reason === 'completed') || null
  if (!assignment) return null

  const shift = rider_shifts.find((s) => s.rider_id === rider_id && s.status === 'open')
  return {
    ...(await riderOrderView(order_id)),
    assignment: { ...assignment },
    earning: delivery_earnings.find((e) => e.delivery_id === delivery.delivery_id) || null,
    shiftPettyCash: shift ? petty_cash_transactions.filter((t) => t.shift_id === shift.shift_id) : [],
    orderPurchases: petty_cash_transactions.filter((t) => t.order_id === order_id && t.txn_type === 'purchase'),
    shiftIsOpen: Boolean(shift),
    tiers: gas_allowance_tiers,
    rate: currentRate(),
  }
}

// Store advance ("pabili"): the rider paid the store with petty cash for this order.
// Needs an open shift and the order in progress; the amount cannot be more than the petty cash on hand.
// Returns { ok: true } or { error: 'not_assigned' | 'no_open_shift' | 'invalid_amount' | 'not_enough' }.
export async function recordPettyPurchase(rider_id, order_id, amount) {
  const delivery = deliveries.find((d) => d.order_id === order_id)
  const active =
    delivery &&
    delivery_assignments.some(
      (a) => a.delivery_id === delivery.delivery_id && a.rider_id === rider_id && a.ended_at === null && a.response_status === 'accepted',
    )
  if (!active) return { error: 'not_assigned' }
  const shift = rider_shifts.find((s) => s.rider_id === rider_id && s.status === 'open')
  if (!shift) return { error: 'no_open_shift' }
  if (!(amount > 0)) return { error: 'invalid_amount' }
  if (amount > pettyCashOnHand(petty_cash_transactions.filter((t) => t.shift_id === shift.shift_id))) return { error: 'not_enough' }

  petty_cash_transactions.push({
    txn_id: petty_cash_transactions.length + 1,
    shift_id: shift.shift_id,
    order_id,
    txn_type: 'purchase',
    amount,
    gcash_reference_id: null,
    processed_by: rider_id,
    note: 'Store advance (pabili)',
    created_at: localDateTime(new Date()),
  })
  return { ok: true }
}

// =====================================================================
// RIDER: past shifts (history), settlements and savings
// =====================================================================

// Money of a shift from its records: { gross, deductions, net, cod } (used to settle the demo shifts)
function shiftMoney(shift) {
  let gross = 0
  let cod = 0
  for (const earning of delivery_earnings.filter((e) => e.shift_id === shift.shift_id)) {
    const delivery = deliveries.find((d) => d.delivery_id === earning.delivery_id)
    const order = customer_orders.find((o) => o.order_id === delivery.order_id)
    const extra = orderExtraStoreFees(order_restaurants.filter((r) => r.order_id === order.order_id))
    gross += deliveryGross(order.base_delivery_fee, earning.gas_allowance_amount, earning.rider_share_pct, extra)
    const payment = payments.filter((p) => p.order_id === order.order_id).pop()
    if (payment && payment.payment_method === 'cod' && payment.payment_status === 'paid') cod += payment.amount
  }
  const deductions = sumAmounts(applied_deductions.filter((d) => d.shift_id === shift.shift_id))
  return { gross, deductions, net: gross - deductions, cod }
}

// Demo: closes a past shift, returns the unused petty cash and records a full settlement.
function closeAndSettle(shift, ended_at, settled_at) {
  shift.status = 'closed'
  shift.ended_at = ended_at
  const onHand = pettyCashOnHand(petty_cash_transactions.filter((t) => t.shift_id === shift.shift_id))
  if (onHand > 0) {
    petty_cash_transactions.push({
      txn_id: petty_cash_transactions.length + 1,
      shift_id: shift.shift_id,
      order_id: null,
      txn_type: 'cash_returned',
      amount: onHand,
      gcash_reference_id: null,
      processed_by: 3,
      note: 'Unused petty cash returned',
      created_at: ended_at,
    })
  }
  const { cod, net } = shiftMoney(shift)
  const { toRemit, toPayRider } = settlementAmounts(cod, net)
  shift_settlements.push({
    settlement_id: shift_settlements.length + 1,
    shift_id: shift.shift_id,
    settled_by: 3,
    cash_received: toRemit,
    payout_amount: toPayRider,
    payout_method: toPayRider > 0 ? 'cash' : null,
    payout_reference: null,
    settled_at,
    notes: null,
  })
}

function issuePettyCash(shift, amount, created_at) {
  petty_cash_transactions.push({
    txn_id: petty_cash_transactions.length + 1,
    shift_id: shift.shift_id,
    order_id: null,
    txn_type: 'cash_issued',
    amount,
    gcash_reference_id: null,
    processed_by: 3,
    note: 'Start of shift',
    created_at,
  })
}

// Past shift 1 (Nov 20): order 1002 (Maria) + order 1010 (Liza), then settled
;(function seedPastShifts() {
  const nov20 = openShift(2, '2026-11-20T16:30:00')
  issuePettyCash(nov20, 500.0, '2026-11-20T16:35:00')
  recordEarning(deliveries.find((d) => d.order_id === 1002), nov20, '2026-11-20T18:49:00')
  seedDeliveredOrder({ order_id: 1010, customer_id: 6, store_ids: [2], items: [{ item_id: 9, quantity: 1 }], barangay_id: 4, street: 'Purok 2, Tara', placed: '2026-11-20T19:05:00', delivered: '2026-11-20T19:40:00', payment_method: 'cod', shift: nov20 })
  closeAndSettle(nov20, '2026-11-20T20:30:00', '2026-11-20T20:45:00')

  // Past shift 2 (Nov 15): order 1005 (Maria) + order 1011 (Liza), then settled
  const nov15 = openShift(2, '2026-11-15T14:00:00')
  issuePettyCash(nov15, 500.0, '2026-11-15T14:05:00')
  recordEarning(deliveries.find((d) => d.order_id === 1005), nov15, '2026-11-15T16:04:00')
  seedDeliveredOrder({ order_id: 1011, customer_id: 6, store_ids: [1], items: [{ item_id: 6, quantity: 2 }], barangay_id: 5, street: 'Zone 1, Mangga', placed: '2026-11-15T16:20:00', delivered: '2026-11-15T17:05:00', payment_method: 'cod', shift: nov15 })
  closeAndSettle(nov15, '2026-11-15T17:30:00', '2026-11-15T17:45:00')

  // Savings: an opening balance carried over from Sonic's old records, and one emergency withdrawal
  rider_savings_entries.push(
    { entry_id: rider_savings_entries.length + 1, rider_id: 2, applied_deduction_id: null, entry_type: 'deposit', amount: 400.0, processed_by: 4, note: 'Opening balance from old records', created_at: '2026-10-01T08:00:00' },
    { entry_id: rider_savings_entries.length + 2, rider_id: 2, applied_deduction_id: null, entry_type: 'withdrawal', amount: 100.0, processed_by: 3, note: 'Emergency withdrawal', created_at: '2026-11-10T17:00:00' },
  )
})()

// ---------- Rider data access: history + wallet ----------

// All shifts of a rider, newest first. Each: { shift, runs, deductions, settlement, pettyCash }.
// runs = delivered orders of the shift (newest first) with their pay inputs and customer name.
export async function getRiderHistory(rider_id) {
  const shifts = rider_shifts
    .filter((s) => s.rider_id === rider_id)
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
  return Promise.all(shifts.map(shiftView))
}

// One shift with its delivered orders (pay inputs), deductions, settlement and petty cash.
// Used by the rider's History and the operator's Settlements.
async function shiftView(shift) {
  const earnings = delivery_earnings.filter((e) => e.shift_id === shift.shift_id)
  const runs = await Promise.all(
    earnings.map(async (earning) => {
      const delivery = deliveries.find((d) => d.delivery_id === earning.delivery_id)
      const order = customer_orders.find((o) => o.order_id === delivery.order_id)
      const details = await getOrderDetails(order.order_id, order.customer_id)
      return {
        earning,
        order: details.order,
        stores: details.stores,
        payment: details.payment,
        delivered_at: delivery.delivered_at,
        customer_name: users.find((u) => u.user_id === order.customer_id).full_name,
      }
    }),
  )
  runs.sort((a, b) => new Date(b.delivered_at) - new Date(a.delivered_at))
  return {
    shift: { ...shift },
    runs,
    deductions: applied_deductions
      .filter((d) => d.shift_id === shift.shift_id)
      .map((d) => ({ ...d, name: deduction_types.find((t) => t.deduction_type_id === d.deduction_type_id).name })),
    settlement: shift_settlements.find((x) => x.shift_id === shift.shift_id) || null,
    pettyCash: petty_cash_transactions.filter((t) => t.shift_id === shift.shift_id),
  }
}

// Wallet: petty cash of the open (or latest) shift and the savings ledger.
// Returns { shift, pettyCash (with order_number on purchases), savings (newest first, with shift_date), savingsPerShift }.
export async function getRiderWallet(rider_id) {
  const shifts = rider_shifts
    .filter((s) => s.rider_id === rider_id)
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
  const shift = shifts.find((s) => s.status === 'open') || shifts[0] || null

  const pettyCash = shift
    ? petty_cash_transactions
        .filter((t) => t.shift_id === shift.shift_id)
        .map((t) => ({ ...t, order_number: t.order_id ? customer_orders.find((o) => o.order_id === t.order_id).order_number : null }))
    : []

  const savings = rider_savings_entries
    .filter((e) => e.rider_id === rider_id)
    .map((e) => {
      const applied = e.applied_deduction_id && applied_deductions.find((d) => d.applied_deduction_id === e.applied_deduction_id)
      const fromShift = applied && rider_shifts.find((s) => s.shift_id === applied.shift_id)
      return { ...e, shift_date: fromShift ? fromShift.shift_date : null }
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  const savingsType = deduction_types.find((t) => t.is_rider_savings && t.is_active)
  return { shift: shift && { ...shift }, pettyCash, savings, savingsPerShift: savingsType ? savingsType.amount : 0 }
}

// ---------- Staff applications ----------
// Riders and operators can apply from their own login page. The account is created as 'inactive'
// so they cannot log in until staff approve it (rider → an operator approves, operator → the admin).
// Riders also get their rider_profiles row (vehicle). Admins cannot apply.
// Returns { ok: true } or { error: 'email_taken' | 'invalid_role' }.
export async function applyAsStaff({ role, full_name, email, contact_number, password, vehicle_type, plate_number }) {
  if (!['rider', 'operator'].includes(role)) return { error: 'invalid_role' }
  if (findUserByEmail(email)) return { error: 'email_taken' }

  const now = new Date().toISOString()
  const user = {
    user_id: users.length + 1,
    full_name: full_name.trim(),
    email: email.trim().toLowerCase(),
    contact_number,
    password_hash: await hashPassword(password),
    role,
    account_status: 'inactive',
    created_at: now,
    updated_at: now,
  }
  users.push(user)
  if (role === 'rider') {
    rider_profiles.push({ user_id: user.user_id, vehicle_type, plate_number, availability_status: 'offline' })
  }
  return { ok: true }
}

// =====================================================================
// OPERATOR (the admin uses the same functions)
// =====================================================================

// ---------- audit_logs: user edits, menu/price edits, restaurant edits ----------
export const audit_logs = []
function audit(user_id, action, target_entity, target_id, old_value, new_value) {
  audit_logs.push({
    audit_id: audit_logs.length + 1,
    user_id,
    action,
    target_entity,
    target_id,
    old_value,
    new_value,
    created_at: localDateTime(new Date()),
  })
}

// "today + offset days" at a local time, e.g. dayAt(-1, '07:40') = yesterday 7:40 AM
function dayAt(offsetDays, time) {
  return `${localDate(new Date(Date.now() + offsetDays * 86400000))}T${time}:00`
}

function userName(user_id) {
  const user = users.find((u) => u.user_id === user_id)
  return user ? user.full_name : 'System'
}

// ---------- Demo: a second rider (Carlo) ----------
// Yesterday: closed shift with 2 COD deliveries, NOT settled yet (for the Settlements screen).
// Today: open shift and available (so the operator can assign orders to him).
;(function seedSecondRider() {
  users.push({
    user_id: 8,
    full_name: 'Carlo Santos',
    email: 'carlo@sonic.ph',
    contact_number: '09481234567',
    password_hash: DEMO_HASH,
    role: 'rider',
    account_status: 'active',
    created_at: '2026-10-10T08:00:00',
    updated_at: '2026-10-10T08:00:00',
  })
  rider_profiles.push({ user_id: 8, vehicle_type: 'Motorcycle', plate_number: 'NQ 8921', availability_status: 'available' })

  const yesterday = openShift(8, dayAt(-1, '07:40'))
  issuePettyCash(yesterday, 500.0, dayAt(-1, '07:45'))
  seedDeliveredOrder({ order_id: 1012, customer_id: 6, store_ids: [3], items: [{ item_id: 14, quantity: 2 }], barangay_id: 1, street: '12 Mabini St.', placed: dayAt(-1, '10:00'), delivered: dayAt(-1, '10:30'), payment_method: 'cod', shift: yesterday })
  seedDeliveredOrder({ order_id: 1013, customer_id: 6, store_ids: [1, 4], items: [{ item_id: 1, quantity: 1 }, { item_id: 20, quantity: 1 }], barangay_id: 5, street: 'Zone 1, Mangga', placed: dayAt(-1, '12:00'), delivered: dayAt(-1, '12:50'), payment_method: 'cod', shift: yesterday })
  yesterday.status = 'closed'
  yesterday.ended_at = dayAt(-1, '16:10')

  const today = openShift(8, todayAt('07:50'))
  issuePettyCash(today, 500.0, todayAt('07:55'))
})()

// ---------- Orders (Live Orders, Order Details) ----------

// An order with everything staff need: details, store addresses, customer, delivery, rider assignments,
// and the status history with the name of who made each change.
// order.waiting_for_rider (calculated): a to-buy order that is confirmed, preparing or ready_for_pickup
// and has no current rider assignment, because no rider was free when it was auto-assigned.
async function staffOrderView(order) {
  const details = await getOrderDetails(order.order_id, order.customer_id)
  const customer = users.find((u) => u.user_id === order.customer_id)
  const delivery = deliveries.find((d) => d.order_id === order.order_id) || null
  const assignments = delivery
    ? delivery_assignments
        .filter((a) => a.delivery_id === delivery.delivery_id)
        .map((a) => ({ ...a, rider_name: userName(a.rider_id) }))
    : []
  const currentAssignment = assignments.find((a) => a.ended_at === null) || null
  const waiting_for_rider =
    details.order.fulfillment_type === 'to_buy' && WAITING_STATUSES.includes(order.order_status) && !currentAssignment
  return {
    ...details,
    order: { ...details.order, waiting_for_rider },
    stores: details.stores.map((st) => {
      const r = restaurants.find((x) => x.restaurant_id === st.restaurant_id)
      return {
        ...st,
        address: r.address,
        contact_number: r.contact_number,
        messenger_link: r.messenger_link,
        sent_by_name: st.sent_to_store_by ? userName(st.sent_to_store_by) : null,
      }
    }),
    customer: {
      user_id: customer.user_id,
      full_name: customer.full_name,
      email: customer.email,
      contact_number: customer.contact_number,
      order_count: customer_orders.filter((o) => o.customer_id === customer.user_id).length,
    },
    delivery: delivery && { ...delivery },
    assignments,
    currentAssignment,
    history: details.history.map((h) => ({ ...h, changed_by_name: h.changed_by ? userName(h.changed_by) : 'System' })),
  }
}

const WAITING_STATUSES = ['confirmed', 'preparing', 'ready_for_pickup']

// Every order, newest first (the page filters by status).
export async function getLiveOrders() {
  const sorted = [...customer_orders].sort((a, b) => new Date(b.placed_at) - new Date(a.placed_at))
  return Promise.all(sorted.map(staffOrderView))
}

export async function getOrderForStaff(order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  return order ? staffOrderView(order) : null
}

// Riders with what dispatch needs: availability, open shift, current jobs, petty cash, reviews.
export async function getRidersOverview() {
  return users
    .filter((u) => u.role === 'rider')
    .map((u) => {
      const profile = rider_profiles.find((p) => p.user_id === u.user_id)
      const openShift = rider_shifts.find((sh) => sh.rider_id === u.user_id && sh.status === 'open') || null
      const jobs = delivery_assignments
        .filter((a) => a.rider_id === u.user_id && a.ended_at === null)
        .map((a) => {
          const delivery = deliveries.find((d) => d.delivery_id === a.delivery_id)
          const order = customer_orders.find((o) => o.order_id === delivery.order_id)
          return { order_id: order.order_id, order_number: order.order_number, order_status: order.order_status, response_status: a.response_status }
        })
      const completedOrderIds = delivery_assignments
        .filter((a) => a.rider_id === u.user_id && a.end_reason === 'completed')
        .map((a) => deliveries.find((d) => d.delivery_id === a.delivery_id).order_id)
      return {
        user: withoutPassword(u),
        profile: profile ? { ...profile } : null,
        openShift: openShift && { ...openShift },
        deliveriesThisShift: openShift ? delivery_earnings.filter((e) => e.shift_id === openShift.shift_id).length : 0,
        pettyCash: openShift ? petty_cash_transactions.filter((t) => t.shift_id === openShift.shift_id) : [],
        jobs,
        reviews: rider_reviews.filter((r) => completedOrderIds.includes(r.order_id)),
      }
    })
}

// Operator steps before the rider takes over: pending → confirmed → preparing → ready_for_pickup.
export const STAFF_NEXT_STATUS = { pending: 'confirmed', confirmed: 'preparing', preparing: 'ready_for_pickup' }

function addHistory(order_id, status, changed_by, remarks = null) {
  order_status_history.push({ history_id: order_status_history.length + 1, order_id, status, changed_by, changed_at: localDateTime(new Date()), remarks })
}

// To buy:    staff only confirm (pending → confirmed). Preparing and ready belong to the rider, who buys the food.
//            Confirming auto-assigns a rider (backend: dispatch/autoAssign.js, autoAssignOrder):
//            among active riders on an open shift who are available and have no unanswered dispatch,
//            the one with the fewest deliveries this shift; on a tie, the one free the longest
//            (latest delivered_at this shift, or the shift start). No free rider → the order waits.
// To pickup: confirmed → preparing only after every to-pickup store was sent the order by Messenger
//            (markSentToStore), else { error: 'not_sent_to_store' }.
// Returns { order } or { error: 'not_allowed' | 'not_sent_to_store' | 'payment_required' }.
export async function advanceOrderByStaff(staff_id, order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  const next = order && STAFF_NEXT_STATUS[order.order_status]
  if (!next) return { error: 'not_allowed' }
  if (hasUnavailableItem(order_id)) return { error: 'waiting_for_customer' } // the customer chooses first
  if (next === 'confirmed' && order.unlisted_area && !order.fee_set_at) return { error: 'fee_required' }
  const stores = order_restaurants.filter((r) => r.order_id === order_id)
  if (next !== 'confirmed' && orderFulfillmentType(stores) === 'to_buy') return { error: 'not_allowed' }
  if (next === 'preparing' && stores.some((r) => r.fulfillment_type === 'to_pickup' && !r.sent_to_store_at)) {
    return { error: 'not_sent_to_store' }
  }
  order.order_status = next
  // Confirming an order to a place that is not on the list makes its fee final and adds the place to the list
  // (like the API, utils/places.js), so the next orders there get the fee straight away.
  if (next === 'confirmed' && order.unlisted_area) {
    const place = { other_barangay: order.dropoff_barangay, other_city: order.dropoff_city }
    await setFeeRequest(staff_id, { ...place, barangay_name: order.dropoff_barangay, city_municipality: order.dropoff_city, delivery_fee: order.base_delivery_fee })
  }
  addHistory(order_id, next, staff_id)
  return { order: { ...order } }
}

// An order to a barangay that is not on the price list (unlisted_area): staff set its delivery fee while it is still
// pending (it may be changed again until confirmed). The COD payment amount follows the new total, and the customer
// is told the fee and the new total. If Sonic doesn't deliver there, staff reject the order instead.
// Returns { order } or { error: 'not_allowed' | 'invalid' }.
// ---------- Places waiting for a delivery fee (fee requests) ----------
// An address in a barangay that is not on the list (barangay_id null, typed other_barangay + other_city) can't be
// ordered to until staff set the fee here, which ADDS the place to the barangays list (team decision, Dec 7, 2026);
// the customer sees the fee on the address and decides whether to order.
// A request is not stored: it is "the unlisted addresses with the same names", calculated.
const placeKey = (barangay, city) => `${String(barangay).trim().toLowerCase()}|${String(city).trim().toLowerCase()}`

// Returns [{ other_barangay, other_city, address_count, customers: [first names], hidden_barangay_id, waiting_since }]:
// waiting_since = the last "Tell Sonic I'm ready to order" there (null if none); those come first.
export async function getFeeRequests() {
  const groups = new Map()
  for (const a of customer_addresses) {
    const user = users.find((u) => u.user_id === a.user_id)
    if (a.barangay_id || !a.is_active || user?.account_status !== 'active') continue
    const key = placeKey(a.other_barangay, a.other_city)
    if (!groups.has(key)) {
      const hidden = barangays.find((b) => placeKey(b.barangay_name, b.city_municipality) === key)
      groups.set(key, { other_barangay: a.other_barangay, other_city: a.other_city, address_count: 0, customers: [], hidden_barangay_id: hidden?.barangay_id ?? null, waiting_since: null })
    }
    const group = groups.get(key)
    group.address_count += 1
    const name = user.full_name.split(' ')[0]
    if (!group.customers.includes(name)) group.customers.push(name)
    // the last "ready to order" tap of an address there (notifyReadyToOrder)
    for (const l of audit_logs.filter((x) => x.action === 'ready_to_order' && x.target_id === a.address_id)) {
      if (!group.waiting_since || l.created_at > group.waiting_since) group.waiting_since = l.created_at
    }
  }
  // waiting customers first (latest first), then the oldest place
  return [...groups.values()].sort((x, y) => (y.waiting_since || '').localeCompare(x.waiting_since || ''))
}

// "Tell Sonic I'm ready to order" (checkout blocked: the address is waiting for its fee): tells the staff and logs it
// (audit 'ready_to_order'), so getFeeRequests shows waiting_since. Once every 5 minutes per address.
// Returns { ok: true } or { error: 'not_found' | 'not_waiting' | 'too_soon' | 'invalid' }.
export async function notifyReadyToOrder(user_id, address_id, { item_count, total }) {
  if (!(item_count >= 1) || !(total >= 0)) return { error: 'invalid' }
  const address = customer_addresses.find((a) => a.address_id === address_id && a.user_id === user_id && a.is_active)
  if (!address) return { error: 'not_found' }
  if (address.barangay_id) return { error: 'not_waiting' }
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000
  const recent = audit_logs.some((l) => l.action === 'ready_to_order' && l.target_id === address_id && new Date(l.created_at).getTime() > fiveMinutesAgo)
  if (recent) return { error: 'too_soon' }
  audit(user_id, 'ready_to_order', 'customer_addresses', address_id, null, { item_count, total })
  return { ok: true }
}

// Staff set the fee of a waiting place: { other_barangay, other_city } = the place as typed, { barangay_name,
// city_municipality } = how it is listed (spelling may be fixed), delivery_fee = its fee. Adds the barangay (a hidden one
// with that name is shown again with this fee; an active one keeps its fee) and links every waiting address to it.
// Each customer is told. Returns { barangay, address_count } or { error: 'not_found' | 'invalid' }.
export async function setFeeRequest(staff_id, { other_barangay, other_city, barangay_name, city_municipality, delivery_fee }) {
  if (!(delivery_fee >= 0) || !barangay_name?.trim() || !city_municipality?.trim()) return { error: 'invalid' }
  const key = placeKey(other_barangay, other_city)
  const waiting = customer_addresses.filter((a) => !a.barangay_id && placeKey(a.other_barangay, a.other_city) === key)
  if (!waiting.length) return { error: 'not_found' }
  let barangay = barangays.find((b) => placeKey(b.barangay_name, b.city_municipality) === placeKey(barangay_name, city_municipality))
  if (!barangay) {
    barangay = { barangay_id: barangays.length + 1, barangay_name: barangay_name.trim(), city_municipality: city_municipality.trim(), delivery_fee, is_active: true }
    barangays.push(barangay)
    audit(staff_id, 'create_barangay', 'barangays', barangay.barangay_id, null, barangay)
  } else if (!barangay.is_active) {
    Object.assign(barangay, { delivery_fee, is_active: true })
  }
  for (const a of waiting) Object.assign(a, { barangay_id: barangay.barangay_id, other_barangay: null, other_city: null })
  return { barangay: { ...barangay }, address_count: waiting.length }
}

export async function setDeliveryFee(staff_id, order_id, delivery_fee) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!order || !order.unlisted_area || order.order_status !== 'pending') return { error: 'not_allowed' }
  if (!(delivery_fee >= 0)) return { error: 'invalid' }
  order.base_delivery_fee = delivery_fee
  order.fee_set_at = localDateTime(new Date())
  const items = order_items.filter((i) => i.order_id === order_id)
  const total = orderTotal(orderItemsSubtotal(items), delivery_fee, orderExtraStoreFees(order_restaurants.filter((r) => r.order_id === order_id)))
  const payment = payments.filter((p) => p.order_id === order_id).pop()
  if (payment) payment.amount = total
  return { order: { ...order } }
}

// Staff undo after a misclick: preparing → confirmed, ready_for_pickup → preparing, and the rider's
// delivered → on_the_way (e.g. the customer reported "not received"; see reopenDelivery). Confirmed can't be
// undone: confirming may already have auto-assigned a rider or sent the order to the store.
// Returns { order } or { error: 'nothing_to_undo' | 'already_received' | 'not_allowed' | 'shift_closed' }.
export const STAFF_UNDO_STATUS = { preparing: 'confirmed', ready_for_pickup: 'preparing', delivered: 'on_the_way' }

export async function undoOrderByStaff(staff_id, order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  const previous = order && STAFF_UNDO_STATUS[order.order_status]
  if (!previous) return { error: 'nothing_to_undo' }
  if (order.order_status === 'delivered') {
    const result = reopenDelivery(order)
    if (result.error) return result
  }
  const undone = order.order_status
  order.order_status = previous
  addHistory(order_id, previous, staff_id, `Undo: ${ORDER_STATUS_LABELS[undone]}`)
  return { order: { ...order } }
}

// A cancel / reject reason someone will read: at least 5 characters, 3+ letters, not one letter repeated.
// Same rule as the API's isRealReason() and the frontend's isValidReason().
function isRealReason(text) {
  const letters = text.match(/\p{L}/gu) ?? []
  return text.length >= 5 && letters.length >= 3 && new Set(letters.map((l) => l.toLowerCase())).size >= 2
}

// Reject (cancel) an order before the rider picks it up. The reason is shown to the customer.
// Ends any rider assignment; the rider becomes available again if they have no other delivery.
export async function rejectOrderByStaff(staff_id, order_id, reason) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!order || !['pending', 'confirmed', 'preparing', 'ready_for_pickup'].includes(order.order_status)) return { error: 'not_allowed' }
  if (!reason || !reason.trim()) return { error: 'reason_required' }
  if (!isRealReason(reason.trim())) return { error: 'invalid_reason' }
  const now = localDateTime(new Date())
  order.order_status = 'cancelled'
  order.cancellation_reason = reason.trim()
  addHistory(order_id, 'cancelled', staff_id, reason.trim())
  const delivery = deliveries.find((d) => d.order_id === order_id)
  if (delivery) {
    delivery.delivery_status = 'cancelled'
    clearRiderLocation(delivery)
    for (const a of delivery_assignments.filter((x) => x.delivery_id === delivery.delivery_id && x.ended_at === null)) {
      a.ended_at = now
      a.end_reason = 'cancelled'
      const stillBusy = delivery_assignments.some((x) => x.rider_id === a.rider_id && x.ended_at === null && x.response_status === 'accepted')
      if (!stillBusy) rider_profiles.find((pr) => pr.user_id === a.rider_id).availability_status = 'available'
    }
  }
  return { order: { ...order } }
}

// Assign (or reassign) a rider. The order must be confirmed and not yet picked up, and the rider must be
// on an open shift and available. The rider answers in the rider app (response_status = 'pending').
export async function assignRider(staff_id, order_id, rider_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!order || !['confirmed', 'preparing', 'ready_for_pickup'].includes(order.order_status)) return { error: 'not_assignable' }
  const rider = users.find((u) => u.user_id === rider_id && u.role === 'rider' && u.account_status === 'active')
  const profile = rider && rider_profiles.find((pr) => pr.user_id === rider_id)
  const onShift = rider_shifts.some((sh) => sh.rider_id === rider_id && sh.status === 'open')
  if (!rider || !onShift || profile.availability_status !== 'available') return { error: 'rider_unavailable' }

  const now = localDateTime(new Date())
  let delivery = deliveries.find((d) => d.order_id === order_id)
  if (!delivery) {
    delivery = { delivery_id: deliveries.length + 1, order_id, delivery_status: 'assigned', created_at: now, picked_up_at: null, delivered_at: null }
    deliveries.push(delivery)
  }
  for (const a of delivery_assignments.filter((x) => x.delivery_id === delivery.delivery_id && x.ended_at === null)) {
    a.ended_at = now
    a.end_reason = 'reassigned'
  }
  delivery.delivery_status = 'assigned'
  delivery_assignments.push({
    assignment_id: delivery_assignments.length + 1,
    delivery_id: delivery.delivery_id,
    rider_id,
    assigned_by: staff_id,
    assigned_at: now,
    response_status: 'pending',
    responded_at: null,
    ended_at: null,
    end_reason: null,
  })
  return { ok: true }
}

// ---------- Send to store (to-pickup orders) ----------
// Messenger is not connected through Meta's API (24-hour reply window, Page token and app review, stores
// using personal accounts). The system writes the message, the operator copies it into Messenger, and
// marks the store as sent.

// The text the operator pastes into Messenger for one store: only that store's items, no customer phone or address.
function storeMessage(order, store, riderName) {
  const items = order_items.filter((i) => {
    const item = menu_items.find((m) => m.item_id === i.item_id)
    return menu_categories.find((c) => c.menu_category_id === item.menu_category_id).restaurant_id === store.restaurant_id
  })
  return [
    `Hi ${store.name}! New order from Super Sonic Delivery`,
    `Order: ${order.order_number}`,
    ...items.map((i) => `- ${i.quantity} x ${i.item_name}`),
    ...(order.order_notes ? [`Notes: ${order.order_notes}`] : []),
    `Rider: ${riderName || 'to follow'}`,
    "Please reply when it's ready for pickup. Thank you!",
  ].join('\n')
}

// One entry per to-pickup store of the order:
//   [{ restaurant_id, name, messenger_link, message, sent_to_store_at, sent_by_name }], or null if there is no such order.
export async function getStoreMessages(order_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  if (!order) return null
  const view = await staffOrderView(order)
  const riderName = view.currentAssignment?.rider_name
  return view.stores
    .filter((st) => st.fulfillment_type === 'to_pickup')
    .map((st) => ({
      restaurant_id: st.restaurant_id,
      name: st.name,
      messenger_link: st.messenger_link,
      message: storeMessage(order, st, riderName),
      sent_to_store_at: st.sent_to_store_at,
      sent_by_name: st.sent_by_name,
    }))
}

// Marks one to-pickup store of a confirmed (not yet picked up) order as sent. Sending twice keeps the first time.
// Adds a history remark ("Sent to <store> via Messenger") and an audit row.
// Returns { ok: true } or { error: 'not_found' | 'not_allowed' }.
export async function markSentToStore(staff_id, order_id, restaurant_id) {
  const order = customer_orders.find((o) => o.order_id === order_id)
  const store = order && order_restaurants.find((r) => r.order_id === order_id && r.restaurant_id === restaurant_id)
  if (!store) return { error: 'not_found' }
  if (store.fulfillment_type !== 'to_pickup' || !WAITING_STATUSES.includes(order.order_status)) return { error: 'not_allowed' }
  if (store.sent_to_store_at) return { ok: true }
  store.sent_to_store_at = localDateTime(new Date())
  store.sent_to_store_by = staff_id
  const name = restaurants.find((r) => r.restaurant_id === restaurant_id).name
  addHistory(order_id, order.order_status, staff_id, `Sent to ${name} via Messenger`)
  audit(staff_id, 'send_to_store', 'customer_orders', order_id, null, { restaurant_id, sent_to_store_at: store.sent_to_store_at })
  return { ok: true }
}

// ---------- Restaurants ----------

// All restaurants (also disabled ones), with cuisine names + ids and opening hours.
export async function getRestaurantsForStaff() {
  return restaurants.map((r) => ({
    ...withDetails(r),
    cuisine_ids: restaurant_cuisines.filter((rc) => rc.restaurant_id === r.restaurant_id).map((rc) => rc.cuisine_id),
  }))
}

// ---------- Food categories (cuisine_types, the Home page tabs) ----------
// Operators and the admin add, edit (name, photo) and delete them. Names are unique, whatever the upper/lower case.
// image_url: a URL from uploadPhoto('cuisines', file); left out = keep it, null = remove it.

// Every category with how many restaurants have it.
export async function getCuisineTypesForStaff() {
  return cuisine_types.map((c) => ({
    ...c,
    restaurant_count: restaurant_cuisines.filter((rc) => rc.cuisine_id === c.cuisine_id).length,
  }))
}

function cuisineNameProblem(name, exceptId = 0) {
  if (!name?.trim()) return { error: 'missing_fields', message: 'Missing: Category name' }
  if (name.trim().length > 50) return { error: 'too_long', message: 'Category name is too long' }
  if (cuisine_types.some((c) => c.cuisine_id !== exceptId && c.cuisine_name.toLowerCase() === name.trim().toLowerCase())) {
    return { error: 'name_taken', message: `There is already a category called "${name.trim()}"` }
  }
  return null
}

export async function addCuisineType(staff_id, { cuisine_name, image_url = null }) {
  const problem = cuisineNameProblem(cuisine_name)
  if (problem) return problem
  const cuisine = { cuisine_id: Math.max(0, ...cuisine_types.map((c) => c.cuisine_id)) + 1, cuisine_name: cuisine_name.trim(), image_url: image_url || null }
  cuisine_types.push(cuisine)
  audit(staff_id, 'create_cuisine', 'cuisine_types', cuisine.cuisine_id, null, { ...cuisine })
  return { cuisine: { ...cuisine, restaurant_count: 0 } }
}

// Restaurants keep their tag (they point to the id), so they show the new name.
export async function updateCuisineType(staff_id, cuisine_id, { cuisine_name, image_url }) {
  const cuisine = cuisine_types.find((c) => c.cuisine_id === cuisine_id)
  if (!cuisine) return { error: 'not_found' }
  const problem = cuisineNameProblem(cuisine_name, cuisine_id)
  if (problem) return problem
  const old = { ...cuisine }
  cuisine.cuisine_name = cuisine_name.trim()
  if (image_url !== undefined) cuisine.image_url = image_url || null
  audit(staff_id, 'update_cuisine', 'cuisine_types', cuisine_id, old, { ...cuisine })
  return { cuisine }
}

// Deletes the category and removes it from every restaurant that had it (the restaurants stay).
export async function deleteCuisineType(staff_id, cuisine_id) {
  const index = cuisine_types.findIndex((c) => c.cuisine_id === cuisine_id)
  if (index === -1) return { error: 'not_found' }
  const restaurant_ids = restaurant_cuisines.filter((rc) => rc.cuisine_id === cuisine_id).map((rc) => rc.restaurant_id)
  audit(staff_id, 'delete_cuisine', 'cuisine_types', cuisine_id, { ...cuisine_types[index], restaurant_ids }, null)
  removeWhere(restaurant_cuisines, (rc) => rc.cuisine_id === cuisine_id)
  cuisine_types.splice(index, 1)
  return { ok: true }
}

function removeWhere(list, test) {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) list.splice(i, 1)
}

// Add or edit a restaurant. data = { restaurant_id?, name, description, address, contact_number,
// fulfillment_type ('to_buy' | 'to_pickup'), messenger_link (optional, must start with https://),
// cuisine_ids: [], hours: [{ day_of_week, open_time, close_time }] (closed days are left out) }.
export async function saveRestaurant(staff_id, data) {
  if (!data.name.trim() || !data.address.trim()) return { error: 'invalid' }
  const now = localDateTime(new Date())
  let restaurant = data.restaurant_id && restaurants.find((r) => r.restaurant_id === data.restaurant_id)
  const old = restaurant ? { ...restaurant } : null
  if (!restaurant) {
    restaurant = {
      restaurant_id: Math.max(...restaurants.map((r) => r.restaurant_id)) + 1,
      logo_url: null,
      open_status: 'closed',
      is_active: true,
      created_at: now,
    }
    restaurants.push(restaurant)
  }
  Object.assign(restaurant, {
    name: data.name.trim(),
    description: data.description.trim() || null,
    address: data.address.trim(),
    contact_number: data.contact_number || null,
    fulfillment_type: data.fulfillment_type || restaurant.fulfillment_type || 'to_buy',
    messenger_link: data.messenger_link?.trim() || null,
    updated_at: now,
  })
  removeWhere(restaurant_cuisines, (rc) => rc.restaurant_id === restaurant.restaurant_id)
  for (const cuisine_id of data.cuisine_ids) restaurant_cuisines.push({ restaurant_id: restaurant.restaurant_id, cuisine_id })
  removeWhere(restaurant_hours, (h) => h.restaurant_id === restaurant.restaurant_id)
  for (const h of data.hours) restaurant_hours.push({ hours_id: nextHoursId++, restaurant_id: restaurant.restaurant_id, ...h })
  audit(staff_id, old ? 'update_restaurant' : 'create_restaurant', 'restaurants', restaurant.restaurant_id, old, { ...restaurant })
  return { restaurant: withDetails(restaurant) }
}

export async function setRestaurantOpenStatus(staff_id, restaurant_id, open_status) {
  const restaurant = restaurants.find((r) => r.restaurant_id === restaurant_id)
  audit(staff_id, 'set_open_status', 'restaurants', restaurant_id, { open_status: restaurant.open_status }, { open_status })
  restaurant.open_status = open_status
  return { ok: true }
}

// Disable (hidden from customers, past orders stay) or enable a restaurant
export async function setRestaurantActive(staff_id, restaurant_id, is_active) {
  const restaurant = restaurants.find((r) => r.restaurant_id === restaurant_id)
  audit(staff_id, is_active ? 'enable_restaurant' : 'disable_restaurant', 'restaurants', restaurant_id, { is_active: restaurant.is_active }, { is_active })
  restaurant.is_active = is_active
  if (!is_active) restaurant.open_status = 'closed'
  return { ok: true }
}

// ---------- Menus ----------

// A restaurant's categories (display order) with their items (archived items left out).
export async function getMenuForStaff(restaurant_id) {
  return menu_categories
    .filter((c) => c.restaurant_id === restaurant_id)
    .sort((a, b) => a.display_order - b.display_order)
    .map((c) => ({ ...c, items: menu_items.filter((i) => i.menu_category_id === c.menu_category_id && i.is_active).map(withOptionGroups) }))
}

export async function saveMenuCategory(staff_id, restaurant_id, { menu_category_id, category_name }) {
  if (!category_name.trim()) return { error: 'invalid' }
  let category = menu_category_id && menu_categories.find((c) => c.menu_category_id === menu_category_id)
  if (category) {
    audit(staff_id, 'rename_menu_category', 'menu_categories', category.menu_category_id, { category_name: category.category_name }, { category_name })
    category.category_name = category_name.trim()
  } else {
    const own = menu_categories.filter((c) => c.restaurant_id === restaurant_id)
    category = {
      menu_category_id: Math.max(...menu_categories.map((c) => c.menu_category_id)) + 1,
      restaurant_id,
      category_name: category_name.trim(),
      display_order: own.length ? Math.max(...own.map((c) => c.display_order)) + 1 : 1,
      is_active: true,
    }
    menu_categories.push(category)
    audit(staff_id, 'create_menu_category', 'menu_categories', category.menu_category_id, null, { ...category })
  }
  return { category: { ...category } }
}

// Move a category up (-1) or down (+1) in the customer menu by swapping display_order.
export async function moveMenuCategory(staff_id, menu_category_id, direction) {
  const category = menu_categories.find((c) => c.menu_category_id === menu_category_id)
  const siblings = menu_categories.filter((c) => c.restaurant_id === category.restaurant_id).sort((a, b) => a.display_order - b.display_order)
  const index = siblings.indexOf(category)
  const other = siblings[index + direction]
  if (!other) return { error: 'edge' }
  ;[category.display_order, other.display_order] = [other.display_order, category.display_order]
  return { ok: true }
}

// Add or edit a menu item. Price changes only affect new carts (placed orders keep order_items.unit_price).
// option_groups (optional): the item's choices as the form shows them, saved as sent (groups and choices left out are
// deleted; left out entirely = keep them). Each group: name, min_choices (0 optional, 1 required), max_choices
// (1 = pick one, at most the number of choices), options [{ name, extra_price >= 0, is_available }] -> else 400 invalid_options.
export async function saveMenuItem(staff_id, data) {
  const price = Math.round(Number(data.price) * 100) / 100
  if (!data.name.trim() || !(price > 0) || !data.menu_category_id) return { error: 'invalid' }
  if (Boolean(data.variant_group?.trim()) !== Boolean(data.variant_name?.trim())) return { error: 'variant_incomplete' }
  const now = localDateTime(new Date())
  let item = data.item_id && menu_items.find((i) => i.item_id === data.item_id)
  const old = item ? { ...item } : null
  if (!item) {
    item = { item_id: Math.max(...menu_items.map((i) => i.item_id)) + 1, photo_url: null, is_active: true }
    menu_items.push(item)
  }
  Object.assign(item, {
    menu_category_id: data.menu_category_id,
    name: data.name.trim(),
    description: data.description.trim() || null,
    price,
    is_available: data.is_available,
    updated_at: now,
    // Sizes of one dish (both or none): items with the same variant_group in a category are one card for customers
    variant_group: data.variant_group?.trim() || null,
    variant_name: data.variant_name?.trim() || null,
  })
  audit(staff_id, old ? 'update_menu_item' : 'create_menu_item', 'menu_items', item.item_id, old, { ...item })
  return { item: { ...item } }
}

export async function setMenuItemAvailable(staff_id, item_id, is_available) {
  const item = menu_items.find((i) => i.item_id === item_id)
  audit(staff_id, 'set_item_availability', 'menu_items', item_id, { is_available: item.is_available }, { is_available })
  item.is_available = is_available
  item.updated_at = localDateTime(new Date())
  return { ok: true }
}

// Archive = soft delete (is_active = false). Past orders keep their copy of the name and price.
export async function archiveMenuItem(staff_id, item_id) {
  const item = menu_items.find((i) => i.item_id === item_id)
  audit(staff_id, 'archive_menu_item', 'menu_items', item_id, { is_active: true }, { is_active: false })
  item.is_active = false
  return { ok: true }
}

// ---------- Riders & customers ----------

// Customers with their order count and the total of their delivered orders (calc.js).
export async function getCustomersForStaff() {
  return users
    .filter((u) => u.role === 'customer')
    .map((u) => {
      const orders = customer_orders.filter((o) => o.customer_id === u.user_id)
      const delivered = orders.filter((o) => o.order_status === 'delivered')
      const total_spent = delivered.reduce(
        (sum, o) =>
          sum +
          orderTotal(
            orderItemsSubtotal(order_items.filter((i) => i.order_id === o.order_id)),
            o.base_delivery_fee,
            orderExtraStoreFees(order_restaurants.filter((r) => r.order_id === o.order_id)),
          ),
        0,
      )
      return { user: withoutPassword(u), order_count: orders.length, delivered_count: delivered.length, total_spent }
    })
}

// Operators (shown to the admin, who approves operator applications)
export async function getOperatorsForStaff() {
  return users.filter((u) => u.role === 'operator').map(withoutPassword)
}

// Staff create a rider account directly (active), with a temporary password the rider changes later.
export async function createRiderAccount(staff_id, { full_name, email, contact_number, password, vehicle_type, plate_number }) {
  if (findUserByEmail(email)) return { error: 'email_taken' }
  const now = localDateTime(new Date())
  const user = {
    user_id: users.length + 1,
    full_name: full_name.trim(),
    email: email.trim().toLowerCase(),
    contact_number,
    password_hash: await hashPassword(password),
    role: 'rider',
    account_status: 'active',
    created_at: now,
    updated_at: now,
  }
  users.push(user)
  rider_profiles.push({ user_id: user.user_id, vehicle_type, plate_number: plate_number || null, availability_status: 'offline' })
  audit(staff_id, 'create_rider', 'users', user.user_id, null, withoutPassword(user))
  return { user: withoutPassword(user) }
}

// Activate (approve an application / reactivate) or suspend an account. The reason goes to audit_logs.
// Operators manage riders and customers; only the admin can change operator accounts.
export async function setAccountStatus(staff_id, user_id, account_status, reason) {
  const staff = users.find((u) => u.user_id === staff_id)
  const user = users.find((u) => u.user_id === user_id)
  if (!user || user.role === 'admin') return { error: 'not_allowed' }
  if (user.role === 'operator' && staff.role !== 'admin') return { error: 'not_allowed' }
  audit(staff_id, `set_account_${account_status}`, 'users', user_id, { account_status: user.account_status }, { account_status, reason: reason || null })
  user.account_status = account_status
  user.updated_at = localDateTime(new Date())
  if (account_status !== 'active' && user.role === 'rider') {
    const profile = rider_profiles.find((pr) => pr.user_id === user_id)
    if (profile) profile.availability_status = 'offline'
  }
  return { ok: true }
}

// Latest audit_logs row of a user (to show why an account was suspended)
export async function getLatestAccountChange(user_id) {
  return [...audit_logs].reverse().find((a) => a.target_entity === 'users' && a.target_id === user_id) || null
}

// ---------- Settlements ----------

// All rider shifts that started on a date (YYYY-MM-DD), each with the rider and the shiftView() data.
export async function getShiftsOnDate(date) {
  const shifts = rider_shifts.filter((sh) => sh.shift_date === date).sort((a, b) => new Date(a.started_at) - new Date(b.started_at))
  return Promise.all(
    shifts.map(async (sh) => {
      const rider = users.find((u) => u.user_id === sh.rider_id)
      return { ...(await shiftView(sh)), rider: withoutPassword(rider), profile: { ...rider_profiles.find((pr) => pr.user_id === sh.rider_id) } }
    }),
  )
}

// Record the end-of-shift settlement (once per shift, only after the shift is closed).
// return_petty_cash: also record the unused petty cash as returned (cash_returned).
export async function recordSettlement(staff_id, { shift_id, cash_received, payout_amount, payout_method, payout_reference, notes, return_petty_cash }) {
  const shift = rider_shifts.find((sh) => sh.shift_id === shift_id)
  if (!shift || shift.status !== 'closed') return { error: 'shift_not_closed' }
  if (shift_settlements.some((x) => x.shift_id === shift_id)) return { error: 'already_settled' }
  if (payout_amount > 0 && payout_method === 'gcash' && !payout_reference) return { error: 'reference_required' }
  const now = localDateTime(new Date())
  if (return_petty_cash) {
    const onHand = pettyCashOnHand(petty_cash_transactions.filter((t) => t.shift_id === shift_id))
    if (onHand > 0) {
      petty_cash_transactions.push({ txn_id: petty_cash_transactions.length + 1, shift_id, order_id: null, txn_type: 'cash_returned', amount: onHand, gcash_reference_id: null, processed_by: staff_id, note: 'Returned at settlement', created_at: now })
    }
  }
  shift_settlements.push({
    settlement_id: shift_settlements.length + 1,
    shift_id,
    settled_by: staff_id,
    cash_received: cash_received || 0,
    payout_amount: payout_amount || 0,
    payout_method: payout_amount > 0 ? payout_method : null,
    payout_reference: payout_amount > 0 && payout_method === 'gcash' ? payout_reference : null,
    settled_at: now,
    notes: notes || null,
  })
  return { ok: true }
}

// Add a petty cash entry to a shift that is not settled yet (cash issued, GCash top-up, cash returned, adjustment).
export async function addPettyCashTransaction(staff_id, { shift_id, txn_type, amount, gcash_reference_id, note }) {
  if (shift_settlements.some((x) => x.shift_id === shift_id)) return { error: 'already_settled' }
  if (!(amount > 0)) return { error: 'invalid_amount' }
  if (txn_type === 'gcash_topup' && !gcash_reference_id) return { error: 'reference_required' }
  const onHand = pettyCashOnHand(petty_cash_transactions.filter((t) => t.shift_id === shift_id))
  if (txn_type === 'cash_returned' && amount > onHand) return { error: 'not_enough' }
  petty_cash_transactions.push({
    txn_id: petty_cash_transactions.length + 1,
    shift_id,
    order_id: null,
    txn_type,
    amount,
    gcash_reference_id: txn_type === 'gcash_topup' ? gcash_reference_id : null,
    processed_by: staff_id,
    note: note || null,
    created_at: localDateTime(new Date()),
  })
  return { ok: true }
}

// Name of a user (for "processed by" columns)
export async function getUserNames(user_ids) {
  return Object.fromEntries(user_ids.map((id) => [id, userName(id)]))
}

// =====================================================================
// ADMIN: reports, settings, rider savings
// =====================================================================

// ---------- A01 Reports ----------

// Everything the reports need (the page filters by date and computes the numbers with calc.js):
//   orders:     every order (staff view) + its delivery_earnings row (if delivered by a rider)
//   riders:     riders with their reviews
//   deductions: every applied deduction with its type (operator fee, box rent, savings)
export async function getReportData() {
  const orders = await getLiveOrders()
  return {
    orders: orders.map((entry) => {
      const delivery = deliveries.find((d) => d.order_id === entry.order.order_id)
      return { ...entry, earning: delivery ? delivery_earnings.find((e) => e.delivery_id === delivery.delivery_id) || null : null }
    }),
    riders: await getRidersOverview(),
    deductions: applied_deductions.map((d) => ({ ...d, type: { ...deduction_types.find((t) => t.deduction_type_id === d.deduction_type_id) } })),
  }
}

// ---------- A02 Settings ----------

// Barangays, active gas tiers, deduction types, and the rate history (with who set each rate).
export async function getSettingsData() {
  const now = new Date()
  const current = currentRate()
  return {
    barangays: barangays.map((b) => ({ ...b })),
    tiers: gas_allowance_tiers.filter((t) => t.is_active).sort((a, b) => a.min_delivery_fee - b.min_delivery_fee).map((t) => ({ ...t })),
    deductionTypes: deduction_types.map((t) => ({ ...t })),
    rates: [...rate_settings]
      .sort((a, b) => new Date(b.effective_from) - new Date(a.effective_from))
      .map((r) => ({
        ...r,
        created_by_name: userName(r.created_by),
        state: new Date(r.effective_from) > now ? 'upcoming' : r === current ? 'active' : 'superseded',
      })),
  }
}

// Add or edit a barangay. Its fee only affects new orders (orders keep base_delivery_fee).
export async function saveBarangay(admin_id, data) {
  const name = data.barangay_name.trim()
  const city = data.city_municipality.trim()
  const fee = Math.round(Number(data.delivery_fee) * 100) / 100
  if (!name || !city || !(fee >= 0)) return { error: 'invalid' }
  const duplicate = barangays.some(
    (b) => b.barangay_id !== data.barangay_id && b.barangay_name.toLowerCase() === name.toLowerCase() && b.city_municipality.toLowerCase() === city.toLowerCase(),
  )
  if (duplicate) return { error: 'duplicate' }
  let barangay = data.barangay_id && barangays.find((b) => b.barangay_id === data.barangay_id)
  const old = barangay ? { ...barangay } : null
  if (!barangay) {
    barangay = { barangay_id: Math.max(...barangays.map((b) => b.barangay_id)) + 1 }
    barangays.push(barangay)
  }
  Object.assign(barangay, { barangay_name: name, city_municipality: city, delivery_fee: fee, is_active: data.is_active !== false })
  audit(admin_id, old ? 'update_barangay' : 'create_barangay', 'barangays', barangay.barangay_id, old, { ...barangay })
  return { barangay: { ...barangay } }
}

// Replace the active gas allowance tiers. Old tiers are kept (is_active = false) for history.
// tiers = [{ min_delivery_fee, max_delivery_fee (null = no upper limit), allowance_amount }]
export async function saveGasTiers(admin_id, tiers) {
  const problem = tierRangeProblem(tiers)
  if (problem) return { error: problem }
  const old = gas_allowance_tiers.filter((t) => t.is_active).map((t) => ({ ...t }))
  for (const t of gas_allowance_tiers) t.is_active = false
  let nextId = Math.max(...gas_allowance_tiers.map((t) => t.tier_id)) + 1
  for (const t of [...tiers].sort((a, b) => a.min_delivery_fee - b.min_delivery_fee)) {
    gas_allowance_tiers.push({ tier_id: nextId++, min_delivery_fee: t.min_delivery_fee, max_delivery_fee: t.max_delivery_fee, allowance_amount: t.allowance_amount, is_active: true })
  }
  audit(admin_id, 'update_gas_tiers', 'gas_allowance_tiers', 0, old, tiers)
  return { ok: true }
}

// Add or edit a deduction type. Applies to new shifts and deliveries only.
export async function saveDeductionType(admin_id, data) {
  const name = data.name.trim()
  const amount = Math.round(Number(data.amount) * 100) / 100
  if (!name || !(amount >= 0) || !['per_delivery', 'per_shift'].includes(data.frequency)) return { error: 'invalid' }
  if (deduction_types.some((t) => t.deduction_type_id !== data.deduction_type_id && t.name.toLowerCase() === name.toLowerCase())) return { error: 'duplicate' }
  let type = data.deduction_type_id && deduction_types.find((t) => t.deduction_type_id === data.deduction_type_id)
  const old = type ? { ...type } : null
  if (!type) {
    type = { deduction_type_id: Math.max(...deduction_types.map((t) => t.deduction_type_id)) + 1 }
    deduction_types.push(type)
  }
  Object.assign(type, { name, amount, frequency: data.frequency, is_rider_savings: Boolean(data.is_rider_savings), is_active: data.is_active !== false })
  audit(admin_id, old ? 'update_deduction_type' : 'create_deduction_type', 'deduction_types', type.deduction_type_id, old, { ...type })
  return { deductionType: { ...type } }
}

// New rate settings row (history is kept). effective_from in the future = scheduled.
export async function addRateSetting(admin_id, { extra_store_fee, rider_share_pct, effective_from }) {
  const fee = Math.round(Number(extra_store_fee) * 100) / 100
  const pct = Math.round(Number(rider_share_pct) * 100) / 100
  if (!(fee >= 0) || !(pct > 0 && pct <= 100) || !effective_from) return { error: 'invalid' }
  const row = { setting_id: Math.max(...rate_settings.map((r) => r.setting_id)) + 1, extra_store_fee: fee, rider_share_pct: pct, effective_from, created_by: admin_id }
  rate_settings.push(row)
  audit(admin_id, 'create_rate_setting', 'rate_settings', row.setting_id, null, { ...row })
  return { rate: { ...row } }
}

// ---------- A03 Rider savings ----------

// Every rider with their savings ledger (newest first, deposits linked to their shift date),
// account status, vehicle and last shift. The page computes balances with calc.js.
export async function getSavingsOverview() {
  return users
    .filter((u) => u.role === 'rider')
    .map((u) => {
      const entries = rider_savings_entries
        .filter((e) => e.rider_id === u.user_id)
        .map((e) => {
          const applied = e.applied_deduction_id && applied_deductions.find((d) => d.applied_deduction_id === e.applied_deduction_id)
          return { ...e, shift_date: applied ? rider_shifts.find((sh) => sh.shift_id === applied.shift_id).shift_date : null, processed_by_name: e.processed_by ? userName(e.processed_by) : 'Automatic' }
        })
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      const lastShift = rider_shifts.filter((sh) => sh.rider_id === u.user_id).sort((a, b) => new Date(b.started_at) - new Date(a.started_at))[0] || null
      return { user: withoutPassword(u), profile: { ...rider_profiles.find((pr) => pr.user_id === u.user_id) }, entries, lastShift: lastShift && { ...lastShift } }
    })
}

// Pay out part of a rider's savings (cannot be more than the balance). The note says why.
export async function recordSavingsWithdrawal(admin_id, rider_id, amount, note) {
  const value = Math.round(Number(amount) * 100) / 100
  if (!(value > 0)) return { error: 'invalid_amount' }
  if (!note || !note.trim()) return { error: 'note_required' }
  const balance = savingsBalance(rider_savings_entries.filter((e) => e.rider_id === rider_id))
  if (value > balance) return { error: 'not_enough' }
  const entry = {
    entry_id: rider_savings_entries.length + 1,
    rider_id,
    applied_deduction_id: null,
    entry_type: 'withdrawal',
    amount: value,
    processed_by: admin_id,
    note: note.trim(),
    created_at: localDateTime(new Date()),
  }
  rider_savings_entries.push(entry)
  audit(admin_id, 'savings_withdrawal', 'rider_savings_entries', entry.entry_id, null, { ...entry })
  return { entry: { ...entry } }
}
