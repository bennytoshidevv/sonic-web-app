// Real starting data. Edit here to change what a fresh system has.
//
// Loaded by scripts/seed-start.js (npm run db:reset): this is what goes on the real database (Cloud SQL), so it
// lives in the backend only. Ids come from the database (SERIAL), so none are written here.
// The demo and test data is NOT here: it lives in frontend/src/mock/mock.js (npm run db:reset:demo, npm test).
// The values were copied once from mock.js, so a blank start has the same settings and menu as the demo.

// The only account. The admin creates operators and riders in the app; customers sign up themselves.
export const admin = {
  full_name: 'Jose Dela Cruz',
  email: 'admin@sonic.ph',
  contact_number: '09201234567',
  // The password is never written here: ADMIN_PASSWORD in the environment (see backend/.env.example).
}

// Barangays Sonic delivers to. The delivery fee is the whole fee for that barangay.
export const barangays = [
  { barangay_name: 'North Centro', city_municipality: 'Sipocot', delivery_fee: 40.0 },
  { barangay_name: 'South Centro', city_municipality: 'Sipocot', delivery_fee: 40.0 },
  { barangay_name: 'Impig', city_municipality: 'Sipocot', delivery_fee: 80.0 },
  { barangay_name: 'Tara', city_municipality: 'Sipocot', delivery_fee: 150.0 },
  { barangay_name: 'Mangga', city_municipality: 'Sipocot', delivery_fee: 250.0 },
]

// The Home page food category tabs, in this order (same list as scripts/tag-cuisines.js).
export const cuisineTypes = [
  'Chicken', 'Pizza', 'Burgers', 'Cakes', 'Milk tea', 'Coffee', 'Filipino', 'Fried chicken', 'Shawarma', 'Fries', 'Takoyaki',
  'Ramen', 'Donut', 'Sushi', 'Sisig', 'Ice cream', 'Korean snacks', 'Silog', 'Lomi',
]

// The current rate: ₱10.00 per extra store, rider share 70%. created_by = the new admin.
export const rateSetting = { extra_store_fee: 10.0, rider_share_pct: 70, effective_from: '2026-10-01T00:00:00' }

// Gas allowance by barangay fee. Fees of ₱50.00 or less get no allowance.
export const gasAllowanceTiers = [
  { min_delivery_fee: 51, max_delivery_fee: 100, allowance_amount: 10.0 },
  { min_delivery_fee: 101, max_delivery_fee: 150, allowance_amount: 20.0 },
  { min_delivery_fee: 151, max_delivery_fee: 300, allowance_amount: 50.0 },
  { min_delivery_fee: 301, max_delivery_fee: 599, allowance_amount: 80.0 },
  { min_delivery_fee: 600, max_delivery_fee: null, allowance_amount: 120.0 },
]

export const deductionTypes = [
  { name: 'Operator fee', amount: 10.0, frequency: 'per_delivery', is_rider_savings: false },
  { name: 'Box rent', amount: 10.0, frequency: 'per_shift', is_rider_savings: false },
  { name: 'Rider savings', amount: 10.0, frequency: 'per_shift', is_rider_savings: true },
]

// The one default restaurant, with its menu.
export const restaurant = {
  name: 'Crispy Crust Pizzeria',
  description: 'Oven-baked pizza and pasta',
  address: 'Maharlika Hwy., Impig, Sipocot',
  contact_number: '09171110005',
  open_status: 'closed', // the operator opens it on the Restaurants page
  fulfillment_type: 'to_pickup', // Sonic sends the order by Messenger; the rider picks it up
  messenger_link: null, // the operator adds the store's real m.me link on Restaurants → Edit
  cuisines: ['Pizza'],
  // Every day (0 = Sunday … 6 = Saturday), 10:00 AM – 8:30 PM
  hours: [0, 1, 2, 3, 4, 5, 6].map((day_of_week) => ({ day_of_week, open_time: '10:00', close_time: '20:30' })),
  menu: [
    {
      category_name: 'Pizza',
      items: [
        { name: 'Pepperoni Pizza (10")', description: 'Tomato sauce, mozzarella and pepperoni.', price: 299.0 },
        { name: 'Hawaiian Pizza (10")', description: 'Ham, pineapple and mozzarella.', price: 279.0 },
      ],
    },
    {
      category_name: 'Pasta',
      items: [{ name: 'Carbonara', description: 'Creamy carbonara with bacon and garlic bread.', price: 149.0 }],
    },
  ],
}
