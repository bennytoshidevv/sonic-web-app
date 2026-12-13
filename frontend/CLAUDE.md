# Super Sonic Delivery – Frontend

Capstone web app for Sonic, a local food delivery company in Sipocot, Philippines.
Sonic has no kitchen: it delivers orders from many partner restaurants.
This folder (`frontend/`) is the React app. The Express + PostgreSQL API lives in `../backend`.

## Tech stack
- React (Vite), JavaScript (not TypeScript)
- Tailwind CSS v4 via `@tailwindcss/vite`; design tokens live in `src/index.css` under `@theme`
- react-router-dom for routing, lucide-react for icons
- Data comes from the Express API in `../backend` through `src/api/` (start the backend first)
- Commands: `npm run dev` (http://localhost:5173), `npm run build`, `npm run lint` (oxlint)

## Reference files (read these before building a screen)
- `DESIGN.md` – the design system. Follow it for every color, font, radius, shadow and component.
- `../backend/db/schema.sql` – the database design (ERD v8, PostgreSQL; adds `favorite_restaurants` and "to buy" /
  "to pickup" stores, see `../docs/erd/ERD-v8-changes.md`). Mock data and form fields
  must match these tables and column names. The original v6 MySQL export is kept in `../docs/erd/` for reference.
- `stitch-exports/` – Google Stitch designs (`<code>-<name>.html` + `.png` screenshot), e.g. `S01-login.html`.

## Design rules
- Use the `sonic-*` Tailwind tokens (`bg-sonic-blue`, `text-sonic-ink`, `border-sonic-border`, ...). Never hard-code hex colors in components.
- Headings, buttons, prices: Poppins (`font-display`). Body, tables, forms: Inter (`font-sans`).
- Cards and inputs: 12px radius. Buttons, chips, status badges: pill shape.
- Yellow (`sonic-bolt`) is only a background or icon color, never text on white. At most one gradient per screen.
- Use the logo image `src/shared/assets/logo.jpg`. Never redraw the logo in text or SVG.
- Money: `₱1,250.00` (peso sign, two decimals). Time: 12-hour (`7:30 AM`). Use the helpers in `src/shared/utils/format.js`.
- No dark mode, no maps drawn in the app, no chat, no vouchers, no push notifications in this version. Notifications are in-app only:
  the bell in each top bar, the Notifications page, and reminder banners (Live Orders, rider Dashboard).
- Exact location: "Use my current location" in the address form (`LocateMe`, browser GPS) saves `latitude`/`longitude`;
  pages only link to Google Maps (`mapsLink()` in format.js: the rider gets directions). No map library. The point fills in
  the form (OpenStreetMap Nominatim reverse lookup; listed barangay → its fee, otherwise "not listed").

## Converting Stitch exports
- Stitch HTML is a **reference**, not code to paste. Rebuild it as React components.
- Replace Stitch's own inline Tailwind config and color names with the `sonic-*` tokens.
- Turn repeated parts into components: `src/shared/components/` when several roles use them (Button, Input, StatusBadge, ...), otherwise the role's own `components/` folder. Reuse existing ones before making new ones.
- Use `className`, self-closing tags, and `useState` for form state.
- Afterwards, compare the result with the `.png` screenshot and fix differences.

## Folder structure
Each role's code lives in its own folder; code used by several roles lives in `shared/`.
```
src/
  main.jsx, index.css
  app/             App.jsx (main router: mounts each role's routes.jsx), Providers.jsx (router + auth)
  roles/
    customer/      routes.jsx, layout/, pages/, components/, hooks/, context/ (CartContext)
                   pages: Home, RestaurantMenu, Cart, Checkout, OrderTracking, Orders, RateOrder, Profile, AddressDetails, Favorites
    rider/         routes.jsx, layout/, pages/: Dashboard, Deliveries, DeliveryDetails, History, Wallet
    operator/      routes.jsx, layout/, components/ (AssignRiderSheet, PhotoPicker: logo/menu photo upload, FulfillmentBadge,
                   SendToStore: Messenger message per to-pickup store), hooks/ (useStaffPaths: links for /operator or /admin),
                   pages/: LiveOrders, OrderDetails, Restaurants, Menus, Users (riders, customers, applications), Settlements
    admin/         routes.jsx, layout/, components/ (BarChart, RankedBars), pages/: Reports, Settings, RiderSavings;
                   reuses operator pages by import
  shared/
    auth/          AuthContext, RequireRole (role guard), AuthLayout, LoginPage, SignupPage
    components/    Button, Input, Select, Chip, Alert, BottomSheet, EmptyState, StatusBadge, Toast, Placeholder, PasswordForm,
                   ServerStatus (banner when the API can't be reached)
    layouts/       StaffLayout (desktop sidebar for operator and admin)
    pages/         Welcome (the "/" page), AccountProfile (/rider/profile, /operator/profile,
                   /admin/profile: details, edit, change password, log out, operators: delete account; opened from
                   the initials button in the top bar)
    notifications/ NotificationsContext (polls /summary every 15 s, toast, sound, tab title), NotificationBell,
                   NotificationsPage (every role's /notifications), NotificationList, ReminderBanner, sound.js
    utils/         format.js (money/time), calc.js (totals, rider pay), labels.js, validate.js
    assets/        logo.jpg
  api/             index.js (the data functions every page imports), client.js (fetch, JWT session, errors)
  mock/mock.js     demo/test data shaped like the ERD tables + the API spec; seeded by db:reset:demo and npm test
```
- Import with the path aliases: `@app`, `@shared`, `@customer`, `@rider`, `@operator`, `@admin`, `@api`, `@mock`
  (set in `vite.config.js` and `jsconfig.json`), e.g. `import Button from '@shared/components/Button'`.
- Admin reuses operator pages by importing them from `@operator/pages`; never copy them.

## Roles and routes
- `/` is the landing page: "Order food" for customers and "Ride with Sonic" for riders. Staff (operator, admin) are not
  linked there on purpose (decision Dec 14, 2026): they open `/operator/login` or `/admin/login` directly (bookmark).
- Each role has its own section and login: `/customer` (`/customer/login`), `/rider` (`/rider/login`),
  `/operator` (`/operator/login`), `/admin` (`/admin/login`). All use the shared LoginPage with a per-role title.
- Each login page accepts only its own role (decision Dec 10, 2026): another role's account is not logged in and sees
  "This is the Customer login. Your account is a rider account." with a link to its own login page (API: `role` in
  `POST /auth/login`, 403 `wrong_login_page`, checked after the password). After login the user goes to their role's home.
- Sign-up: customers sign up at `/customer/register` (active right away). Riders (`/rider/apply`) and operators
  (`/operator/apply`) send an application: the account is created `inactive` until staff approve it
  (rider → an operator approves, operator → the admin approves). Admin has no public sign-up.
- Block login when `account_status` is `inactive` or `suspended`. The inactive message also covers
  "application not approved yet".
- Each section is wrapped in RequireRole: not logged in → that section's login page; wrong role → the user's own home.
  Admin can also open operator pages.
- Customer and rider pages are mobile-first (390px). Operator and admin pages are desktop-first (1440px).

## Data: `src/api/` and `src/mock/mock.js`
- Pages get data only from `@api` (e.g. `import { getRestaurants } from '@api'`), never from `@mock`.
  `api/index.js` keeps the mock's function names and return shapes, but never takes the logged-in user's id:
  the API reads it from the JWT. Errors come back as `{ error, message }` (not thrown); "not found" becomes `null`.
- `api/client.js` stores `{ token, user }` in `sessionStorage`, sends `Authorization: Bearer <token>`, and fires
  window events when the server is down or the session has ended (`ServerStatus`, `AuthContext` listen for them).
- `src/mock/mock.js` is still important: it is the spec the backend follows (one function = one endpoint) and the
  demo and test data that `backend/scripts/seed.js` loads into PostgreSQL (`db:reset:demo`, `npm test`). It is not the
  real starting data of a fresh system: that is `backend/db/start-data.js` (`db:reset`). Keep ERD table and column names
  (e.g. `users: [{ user_id, full_name, email, contact_number, role, account_status }]`).
  Editing its data changes the demo database after `npm run db:reset:demo` in `backend/`.
- New data need: mock function → backend route + test → matching function in `api/index.js` → page.
- Customer, rider and transaction data is dummy. Restaurant and menu data may be real.
- The cart stays in the browser (`CartContext`) until checkout.
- Never show or store passwords in plain text in the UI.

## Business rules the UI must show correctly
- Order statuses: `pending`, `confirmed`, `preparing`, `ready_for_pickup`, `picked_up`, `on_the_way`, `delivered`, `cancelled`.
  Badge colors are listed in DESIGN.md.
- Customers can cancel only while the order is `pending` and within 10 minutes of placing it (`cancelDeadline()` in calc.js;
  after that only Sonic can cancel, 409 `cancel_time_over`; the order page shows "You can cancel until …"), and rate only after `delivered`
  (1–5 stars + comment, per restaurant and for the rider).
- Delivery fee depends only on the customer's barangay (`barangays.delivery_fee`).
- A cart can hold items from several stores. The first store is the main store; each extra store adds the extra-store fee (₱10.00, from `rate_settings`).
- Order total = items subtotal + barangay delivery fee + extra-store fees.
- Sold-out items (`is_available = false`) and closed restaurants (`open_status = 'closed'`) cannot be added to the cart.
- Payment methods: `cod` (default), `gcash`, `maya`, `qr_ph`, `card`. COD stays pending until the rider collects the cash.
- Rider pay per delivery: gas allowance (from the barangay fee tier) + rider share (70% of barangay fee minus allowance) + all extra-store fees.
  Example: fee ₱250.00 → allowance ₱50.00 → share ₱140.00 → gross ₱190.00 (+₱10.00 per extra store).
- Rider deductions: ₱10.00 per delivery (operator fee), ₱10.00 per shift (box rent), ₱10.00 per shift (savings).
- Calculated values (totals, earnings, balances, average ratings) are computed in `src/shared/utils/calc.js`, never stored in mock data.
- Store types: each restaurant is "To buy" (the rider orders and pays at the store with petty cash) or "To pickup"
  (the operator sends the order by Messenger and the rider only picks it up). The order's `fulfillment_type` comes from
  the API (to pickup if any store is). Use `riderNextAction(order)` and `orderStatusMessage(order)` from `labels.js`:
  - To buy: a rider is auto-assigned when the operator confirms ("Auto-assigned to <rider>", or "Waiting for rider");
    the operator doesn't mark it preparing; the rider's button is "Bought and picked up"; customers see
    "Your rider is buying your order."; the store card says BUY HERE.
  - To pickup: the operator copies the message, opens Messenger and marks each to-pickup store as sent before
    "Mark preparing"; the store card says PICK UP.
- Rate settings: the current rate is the latest `rate_settings` row whose `effective_from` has arrived; a future row is "upcoming".
  Settings changes (barangay fees, gas tiers, deductions, rates) only affect new orders/shifts and are written to `audit_logs`.

## Working style
- Build one screen at a time, and ask before adding features that are not in DESIGN.md or the ERD.
- Keep code simple and readable: this is a student capstone that must be explained in a presentation.
