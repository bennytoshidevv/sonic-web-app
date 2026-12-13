// The real data functions. Same names and return shapes as src/mock/mock.js, so a page switches
// from the mock to the API by changing only its import line:
//   import { getRestaurants } from '@api'   (instead of '@mock/mock')
//
// The one difference: the logged-in user's id is NOT passed any more. The API reads it from the
// login token, so a page can't ask for (or change) someone else's data.
//
// Every role uses this file. mock.js is now only the demo data for the backend seed script.
import { api, request } from './client'

// The mock returned null for "not found"; the API answers 404 (or 400 'invalid_id' for an address like
// /orders/abc). This keeps the pages' null checks working.
const isMissing = (result) => result?.error === 'not_found' || result?.error === 'invalid_id'
const orNull = (result) => (isMissing(result) ? null : result)
// The mock returned an empty list for an unknown restaurant; the API answers with the same errors.
const orEmpty = (result) => (isMissing(result) ? [] : result)

// ---------- Auth and profile ----------

// Returns { user, token } or { error: 'invalid' | 'suspended' | 'inactive' }.
// role = the login page (customer, rider, operator, admin): another role's account gets
// { error: 'wrong_login_page', role: <the account's role> } and is not logged in.
export function login(email, password, role) {
  return api.post('/auth/login', { email, password, role })
}

// "Continue with Google" (customer and rider pages). credential = Google's signed ID token.
// Returns { user, token }, or { needs_contact: true, profile: { full_name, email } } for a new customer (send the same
// credential again with contact_number), or { error: 'no_account' | 'wrong_login_page' | 'inactive' | 'suspended' |
// 'invalid_google' | 'google_mismatch' | 'google_unavailable' | 'invalid_contact_number' }.
export function loginWithGoogle(credential, role, contact_number) {
  return api.post('/auth/google', { credential, role, contact_number })
}

// Customer sign-up (active right away). Returns { user, token } or { error: 'email_taken', ... }.
export function registerCustomer({ full_name, email, contact_number, password }) {
  return api.post('/auth/register', { full_name, email, contact_number, password })
}

// Rider/operator application (inactive until staff approve). Returns { ok } or { error }.
// Riders may send google_credential instead of full_name, email and password (name and email come from Google).
export function applyAsStaff(details) {
  return api.post('/auth/apply', details)
}

// The logged-in user, checked again by the server. Returns { user } or { error } (expired token, suspended).
export function getMe() {
  return request('GET', '/auth/me') // not api.get: AuthContext handles the errors of this check itself
}

// Returns { user } or { error: 'email_taken' }.
export function updateUserProfile({ full_name, email, contact_number }) {
  return api.patch('/auth/me', { full_name, email, contact_number })
}

// Returns { ok } or { error: 'wrong_password' }. An account made with Google (user.has_password false) sets its first
// password without current_password.
export function changePassword(current_password, new_password) {
  return api.post('/auth/change-password', { current_password, new_password })
}

// Customers, riders and operators: deletes (deactivates) their own account after checking the password, or, for an
// account without a password, { google_credential } of the same Google account. Log out afterwards.
export const deleteOwnAccount = (confirmation) => api.post('/auth/delete-account', confirmation)

// ---------- Catalog ----------

export const getBarangays = () => api.get('/barangays')
export const getCuisineTypes = () => api.get('/cuisine-types')
export const getRestaurants = () => api.get('/restaurants')
export const getRestaurant = async (restaurant_id) => orNull(await api.get(`/restaurants/${restaurant_id}`))
export const getMenu = async (restaurant_id) => orEmpty(await api.get(`/restaurants/${restaurant_id}/menu`))
export const getRestaurantReviews = async (restaurant_id) => orEmpty(await api.get(`/restaurants/${restaurant_id}/reviews`))
export const getRateSettings = () => api.get('/rate-settings/current')
// Live search on Home: { items (at most 8 dish suggestions), restaurant_ids (every store with a matching dish) }.
// The text is sent URL-encoded, so "&" or "#" can't break the address.
export const searchMenuItems = (text) => api.get(`/search/items?q=${encodeURIComponent(text)}`)

export async function isFavoriteRestaurant(restaurant_id) {
  const result = await api.get(`/restaurants/${restaurant_id}/favorite`)
  return result.favorite === true
}

// My liked restaurants, most recently liked first (same fields as getRestaurants).
export const getFavoriteRestaurants = () => api.get('/favorites')

export function setFavoriteRestaurant(restaurant_id, liked) {
  return api.put(`/restaurants/${restaurant_id}/favorite`, { liked })
}

// Current data of the items in a cart (also sold-out/disabled ones, flagged), with their restaurant.
export function getCartItemDetails(item_ids) {
  if (item_ids.length === 0) return Promise.resolve([])
  return api.get(`/menu-items?ids=${item_ids.join(',')}`)
}

// ---------- Customer addresses ----------

export const getCustomerAddresses = () => api.get('/addresses')

// Returns the new address (with barangay name, city and delivery fee), like the mock.
// barangay_id = null with other_barangay + other_city: a barangay that is not on the price list (delivery_fee null,
// unlisted true; staff set the fee of each order).
export function addCustomerAddress({ barangay_id, other_barangay = null, other_city = null, label, street_address, zone = null, sitio = null, landmark, house_description = null, latitude = null, longitude = null, is_default = false }) {
  return api.post('/addresses', { barangay_id, other_barangay, other_city, label, street_address, zone, sitio, landmark, house_description, latitude, longitude, is_default })
}

export function updateCustomerAddress(address_id, { label, barangay_id, other_barangay = null, other_city = null, street_address, zone = null, sitio = null, landmark, house_description = null, latitude = null, longitude = null, is_default }) {
  return api.put(`/addresses/${address_id}`, { label, barangay_id, other_barangay, other_city, street_address, zone, sitio, landmark, house_description, latitude, longitude, is_default })
}

export const setDefaultAddress = (address_id) => api.put(`/addresses/${address_id}/default`)
export const deleteCustomerAddress = (address_id) => api.delete(`/addresses/${address_id}`)

// ---------- Customer orders and reviews ----------

// The checkout page passes the same object as for the mock. Only ids and quantities are sent: the API reads
// prices and fees from the database. The cart's first store is the primary store, so the lines are sent
// grouped in store order (the API takes the store of the first line as the primary store).
// Returns { order } or { error: 'unavailable' | 'cod_only', ... } (cod_only: unlisted barangay, pay cash on delivery).
// receiver_name / receiver_contact: someone else receives the order (both or none)
export function placeOrder({ address, lines, stores, payment_method, order_notes, receiver_name = null, receiver_contact = null }) {
  const storeOrder = stores.map((s) => s.restaurant_id)
  const sorted = [...lines].sort((a, b) => storeOrder.indexOf(a.restaurant_id) - storeOrder.indexOf(b.restaurant_id))
  return api.post('/orders', {
    address_id: address.address_id,
    lines: sorted.map((line) => ({ item_id: line.item_id, quantity: line.quantity, option_ids: (line.options ?? []).map((o) => o.option_id) })),
    payment_method,
    order_notes,
    receiver_name,
    receiver_contact,
  })
}

// Which payment methods checkout shows now: { methods: ['cod', 'gcash', 'qr_ph'] } (only ['cod'] while PayMongo is
// not set up). If the server can't be reached, COD only.
export async function getPaymentMethods() {
  const result = await api.get('/payments/methods')
  return result.error ? { methods: ['cod'] } : result
}

// "Is my order paid?": asks PayMongo about the order's open payment page (never opens a new one) and marks it paid
// if so. Returns { payment_status } or { error }.
export const checkOnlinePayment = (order_id) => api.post(`/payments/orders/${order_id}/check`)

// Opens the PayMongo page of an unpaid online order. Returns { checkout_url } or { error: 'already_paid' | ... }.
export const startOnlinePayment = (order_id) => api.post(`/payments/orders/${order_id}/checkout`)

export const getCustomerOrders = () => api.get('/orders')
// { order, stores, history, item_changes, payment, refunds, rider }, or null when it isn't this customer's order.
export const getOrderDetails = async (order_id) => orNull(await api.get(`/orders/${order_id}`))

// Returns { order } or { error: 'not_cancellable' | 'cancel_time_over' (more than 10 minutes after placing) | ... }.
export async function cancelOrder(order_id, reason) {
  const result = await api.post(`/orders/${order_id}/cancel`, { reason })
  return result.error === 'not_found' ? { error: 'not_cancellable' } : result
}

// The store didn't have an item: the customer continues without it (action 'remove') or picks another item of the same
// store ('replace', replacement { item_id, quantity }). Returns { ok, total, refund } or { error: 'last_item' |
// 'over_paid_amount' | 'not_unavailable' | 'invalid_item' | ... }. Cancelling the whole order is cancelOrder().
export const resolveUnavailableItem = (order_id, order_item_id, action, replacement = null) =>
  api.post(`/orders/${order_id}/items/${order_item_id}/resolve`, { action, replacement })

// "Yes, I got it" after the rider marked it delivered. Returns { order } or { error: 'not_delivered' }.
export const confirmOrderReceived = (order_id) => api.post(`/orders/${order_id}/received`)
// "Not yet": tells the rider and staff. Returns { ok } or { error: 'not_delivered' | 'already_received' }.
export const reportNotReceived = (order_id) => api.post(`/orders/${order_id}/not-received`)

export const getOrderReviews = (order_id) => api.get(`/orders/${order_id}/reviews`)
export const getRiderReviews = (rider_id) => api.get(`/riders/${rider_id}/reviews`)

// Returns { ok } or { error: 'not_delivered' | 'already_rated' | 'invalid' }.
export function submitOrderReviews({ order_id, restaurantRatings, riderRating }) {
  return api.post(`/orders/${order_id}/reviews`, { restaurantRatings, riderRating })
}


// ---------- Rider (always the logged-in rider) ----------

export const getRiderDashboard = () => api.get('/rider/dashboard')

// Returns { shift } or { error: 'already_open' | 'already_today' }.
export const startShift = () => api.post('/rider/shift/start')
// Returns { shift } or { error: 'no_open_shift' | 'delivery_in_progress' }.
export const endShift = () => api.post('/rider/shift/end')
export const setRiderAvailability = (availability_status) => api.put('/rider/availability', { availability_status })

export const getRiderDeliveries = () => api.get('/rider/deliveries')
export const acceptAssignment = (assignment_id) => api.post(`/rider/assignments/${assignment_id}/accept`)
export const rejectAssignment = (assignment_id) => api.post(`/rider/assignments/${assignment_id}/reject`)

// Next step of a delivery. Returns { order } or { error: 'not_assigned' | 'not_ready' | 'no_open_shift' }.
export const advanceDelivery = (order_id) => api.post(`/rider/deliveries/${order_id}/advance`)
// Undo my latest step (picked up, on the way, or delivered until the customer confirms receipt).
// Returns { order } or { error: 'not_assigned' | 'nothing_to_undo' | 'already_received' | 'not_allowed' | 'shift_closed' }.
export const undoDelivery = (order_id) => api.post(`/rider/deliveries/${order_id}/undo`)
// At the store: an item is not available (the customer chooses), or it is there after all. Returns { ok } or { error }.
export const markItemUnavailableByRider = (order_id, order_item_id) => api.post(`/rider/deliveries/${order_id}/items/${order_item_id}/unavailable`)
export const markItemAvailableByRider = (order_id, order_item_id) => api.post(`/rider/deliveries/${order_id}/items/${order_item_id}/available`)
// One delivery, or null when it isn't this rider's.
export const getRiderDeliveryDetails = async (order_id) => orNull(await api.get(`/rider/deliveries/${order_id}`))
// Returns { ok } or { error: 'not_assigned' | 'no_open_shift' | 'invalid_amount' | 'not_enough' }.
export const recordPettyPurchase = (order_id, amount) => api.post(`/rider/deliveries/${order_id}/purchases`, { amount })
// "See rider's location": the phone's GPS point while picked up / on the way.
// measured_at = when the GPS measured it (ISO time). Returns { ok, rider_location_at } or
// { error: 'not_assigned' | 'not_on_the_way' | 'invalid_location' }.
export const shareRiderLocation = (order_id, latitude, longitude, measured_at) =>
  api.post(`/rider/deliveries/${order_id}/location`, { latitude, longitude, measured_at })

export const getRiderHistory = () => api.get('/rider/history')
export const getRiderWallet = () => api.get('/rider/wallet')

// ---------- Operator (the admin uses the same functions) ----------

// Operator steps before the rider takes over (same as the mock and the API).
export const STAFF_NEXT_STATUS = { pending: 'confirmed', confirmed: 'preparing', preparing: 'ready_for_pickup' }

export const getLiveOrders = () => api.get('/staff/orders')
export const getOrderForStaff = async (order_id) => orNull(await api.get(`/staff/orders/${order_id}`))
// Returns { order } or { error: 'not_allowed' | 'payment_required' | 'not_sent_to_store' | 'fee_required' }.
// A to-buy order stops at confirmed (a rider is auto-assigned); a to-pickup order needs its stores sent before preparing.
export const advanceOrderByStaff = (order_id) => api.post(`/staff/orders/${order_id}/advance`)
// Returns { order } or { error: 'not_allowed' | 'reason_required' }.
// ---- Refunds page ----
// { refunds }: every refund still to pay back, then those done in the last 14 days (with order, customer, method)
export const getRefunds = () => api.get('/staff/refunds')
// PayMongo sends it back to the same GCash / QR Ph account. Returns { refund } or { error: 'already_sent' | 'not_online' | ... }
export const refundViaPaymongo = (refund_id) => api.post(`/staff/refunds/${refund_id}/paymongo`)
// Asks PayMongo how a sent refund is doing. Returns { refund } or { error: 'not_sent' }
export const checkRefundStatus = (refund_id) => api.post(`/staff/refunds/${refund_id}/check`)
// Staff sent it themselves. Returns { refund } or { error: 'reference_required' | 'not_pending' | 'already_sent' }
export const markRefundedByHand = (refund_id, reference_number) => api.post(`/staff/refunds/${refund_id}/manual`, { reference_number })

export const rejectOrderByStaff = (order_id, reason) => api.post(`/staff/orders/${order_id}/reject`, { reason })
// The store said an item is not available (the customer is told and chooses). Returns { ok } or { error }.
export const markItemUnavailable = (order_id, order_item_id) => api.post(`/staff/orders/${order_id}/items/${order_item_id}/unavailable`)
// Staff choose for the customer after calling: 'remove' | 'replace' (replacement { item_id, quantity }) | 'available'.
// Returns { ok, total, refund } or { error }.
export const resolveItemByStaff = (order_id, order_item_id, action, replacement = null) =>
  api.post(`/staff/orders/${order_id}/items/${order_item_id}/resolve`, { action, replacement })
// Step back after a misclick: preparing → confirmed, ready → preparing, delivered → on the way.
// Returns { order } or { error: 'nothing_to_undo' | 'already_received' | 'not_allowed' | 'shift_closed' }.
export const undoOrderByStaff = (order_id) => api.post(`/staff/orders/${order_id}/undo`)
// Delivery fee of an order to a barangay that is not on the price list, while pending.
// Returns { order } or { error: 'not_allowed' | 'invalid' }.
export const setDeliveryFee = (order_id, delivery_fee) => api.post(`/staff/orders/${order_id}/delivery-fee`, { delivery_fee })
// Returns { ok } or { error: 'not_assignable' | 'rider_unavailable' }.
export const assignRider = (order_id, rider_id) => api.post(`/staff/orders/${order_id}/assign`, { rider_id })
export const getRidersOverview = () => api.get('/staff/riders')

// Send to store (to-pickup orders). Messages: [{ restaurant_id, name, messenger_link, message, sent_to_store_at, sent_by_name }].
export const getStoreMessages = (order_id) => api.get(`/staff/orders/${order_id}/store-messages`)
// Returns { ok } (also when it was already sent: the first time is kept) or { error: 'not_allowed' | 'not_found' }.
export const markSentToStore = (order_id, restaurant_id) => api.post(`/staff/orders/${order_id}/stores/${restaurant_id}/sent`)

// For the "save" functions: an id in the data means edit (PUT), no id means add (POST).
const save = (path, id, body) => (id ? api.put(`${path}/${id}`, body) : api.post(path, body))

// Uploads a photo first; the returned { url } is then saved with the restaurant (logo_url) or menu item (photo_url).
// folder: 'restaurants' | 'menu-items'. Returns { url } or { error: 'invalid_file_type' | 'file_too_large' | ... }.
export function uploadPhoto(folder, file) {
  const form = new FormData()
  form.append('photo', file)
  return api.post(`/uploads/${folder}`, form)
}

export const getRestaurantsForStaff = () => api.get('/staff/restaurants')
export const saveRestaurant = ({ restaurant_id, ...data }) => save('/staff/restaurants', restaurant_id, data)

// Food categories (the Home page tabs): operators and the admin add, edit (name, photo) and delete them.
export const getCuisineTypesForStaff = () => api.get('/staff/cuisine-types')
export const getFeeRequests = () => api.get('/staff/fee-requests')
export const notifyReadyToOrder = (address_id, { item_count, total }) => api.post(`/addresses/${address_id}/ready-to-order`, { item_count, total })
export const setFeeRequest = (body) => api.post('/staff/fee-requests', body)
export const addCuisineType = ({ cuisine_name, image_url = null }) => api.post('/staff/cuisine-types', { cuisine_name, image_url })
export const updateCuisineType = (cuisine_id, { cuisine_name, image_url }) =>
  api.put(`/staff/cuisine-types/${cuisine_id}`, { cuisine_name, image_url })
export const deleteCuisineType = (cuisine_id) => api.delete(`/staff/cuisine-types/${cuisine_id}`)
export const setRestaurantOpenStatus = (restaurant_id, open_status) =>
  api.put(`/staff/restaurants/${restaurant_id}/open-status`, { open_status })
export const setRestaurantActive = (restaurant_id, is_active) => api.put(`/staff/restaurants/${restaurant_id}/active`, { is_active })

export const getMenuForStaff = (restaurant_id) => api.get(`/staff/menus/${restaurant_id}`)
export function saveMenuCategory(restaurant_id, { menu_category_id, category_name }) {
  return menu_category_id
    ? api.put(`/staff/menus/categories/${menu_category_id}`, { category_name })
    : api.post(`/staff/menus/${restaurant_id}/categories`, { category_name })
}
export const moveMenuCategory = (menu_category_id, direction) => api.post(`/staff/menus/categories/${menu_category_id}/move`, { direction })
export const saveMenuItem = ({ item_id, ...data }) => save('/staff/menus/items', item_id, data)
export const setMenuItemAvailable = (item_id, is_available) => api.put(`/staff/menus/items/${item_id}/availability`, { is_available })
export const archiveMenuItem = (item_id) => api.post(`/staff/menus/items/${item_id}/archive`)

export const getCustomersForStaff = () => api.get('/staff/users/customers')
export const getOperatorsForStaff = () => api.get('/staff/users/operators')
export const createRiderAccount = (details) => api.post('/staff/users/riders', details)
export const setAccountStatus = (user_id, account_status, reason) => api.put(`/staff/users/${user_id}/status`, { account_status, reason })
export const getLatestAccountChange = (user_id) => api.get(`/staff/users/${user_id}/latest-change`)
export const getUserNames = (user_ids) => api.get(`/staff/users/names?ids=${user_ids.filter(Boolean).join(',')}`)

// ---------- Settlements ----------

export const getShiftsOnDate = (date) => api.get(`/staff/shifts?date=${date}`)

// The payout amount is not sent: the API computes it from the shift's own records.
export function recordSettlement({ shift_id, cash_received, payout_method, payout_reference, notes, return_petty_cash }) {
  return api.post(`/staff/shifts/${shift_id}/settlement`, { cash_received, payout_method, payout_reference, notes, return_petty_cash })
}
export const addPettyCashTransaction = ({ shift_id, ...txn }) => api.post(`/staff/shifts/${shift_id}/petty-cash`, txn)

// ---------- Admin ----------

export const getReportData = () => api.get('/admin/reports')
export const getSettingsData = () => api.get('/admin/settings')
export const saveBarangay = ({ barangay_id, ...data }) => save('/admin/barangays', barangay_id, data)
export const saveGasTiers = (tiers) => api.put('/admin/gas-tiers', { tiers })
export const saveDeductionType = ({ deduction_type_id, ...data }) => save('/admin/deduction-types', deduction_type_id, data)
export const addRateSetting = (data) => api.post('/admin/rate-settings', data)
export const getSavingsOverview = () => api.get('/admin/savings')
export const recordSavingsWithdrawal = (rider_id, amount, note) => api.post(`/admin/savings/${rider_id}/withdrawals`, { amount, note })

// ---------- Notifications (every role, always my own) ----------

// { unread, latest_id, reminders: [{ key, level, message, count, link, ignorable? }], order_counts: { total, needs_action } | null }
// in one request: the bell and the menu badges poll this (order_counts: staff live orders / rider deliveries).
// Not loaded with api.get: a failed poll must not show the "Can't reach the server" screen, it just tries again later.
export const getNotificationSummary = () => request('GET', '/notifications/summary')
// My newest notifications (at most 50): [{ notification_id, order_id, order_number, type, message, is_read, created_at, link }]
export const getNotifications = (unreadOnly = false) => request('GET', `/notifications${unreadOnly ? '?unread=true' : ''}`)
export const markNotificationRead = (notification_id) => api.put(`/notifications/${notification_id}/read`)
export const markAllNotificationsRead = () => api.put('/notifications/read-all')
// "Not now" on a reminder that has ignorable: true (the customer's "rate your order")
export const ignoreReminder = (key) => api.post(`/notifications/reminders/${key}/ignore`)
