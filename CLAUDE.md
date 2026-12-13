# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Super Sonic Delivery

Two apps in one repo (no npm workspaces). Read the guide for the folder you are working in:
- `frontend/CLAUDE.md` – React app: design rules, folder structure, business rules shown in the UI.
- `backend/CLAUDE.md` – Express + PostgreSQL API: `frontend/src/mock/mock.js` is the spec, coding and security rules, team decisions.

Shared references: `frontend/DESIGN.md` (design system), `backend/db/schema.sql` (database, ERD v8;
`backend/db/start-data.js` = the blank start;
changes in `docs/erd/ERD-v8-changes.md` and `docs/erd/notifications-changes.md`),
`README.md` (team setup on Windows/pgAdmin, first-time setup walkthrough, Supabase, free demo deploy: `render.yaml` +
`frontend/vercel.json`, troubleshooting),
`backend/README.md` (setup, API table, PayMongo, Google Cloud deployment), `frontend/README.md` (demo accounts), `docs/demo-script.md`,
`docs/erd/SonicDelivery_ERD_v6_MySQL.sql` (original export, reference only).

## Commands
From the repo root:
```
npm run install:all     # installs frontend/ and backend/
npm run dev:frontend    # Vite, http://localhost:5173
npm run dev:backend     # Express, http://localhost:4000 (needs PostgreSQL + backend/.env, copy backend/.env.example)
npm run build           # frontend production build
npm test                # backend tests, on TEST_DATABASE_URL (rebuilt with the demo data each run)
```
Inside `backend/`:
```
npm run db:reset                    # schema.sql + blank start (db/start-data.js): admin, 1 restaurant + menu, settings
npm run db:reset:clean              # alias of db:reset
npm run db:schema                   # schema.sql only (drops every table, leaves them empty)
npm run db:backup                   # pg_dump to backups/ (git-ignored); db:restore [-- file] puts the newest/that one back
npm run db:reset:demo               # schema.sql + full demo seed from mock.js (local only, never Cloud SQL)
npm run db:reset -- --force         # a reset stops if the DB has any order or >1 user; --force erases anyway
npm test -- test/orders.test.js     # one test file (on the test database)
npm test -- --test-name-pattern="cancel" test/orders.test.js   # matching tests only
```
Inside `frontend/`: `npm run lint` (oxlint). There are no frontend tests.

Tests use `node:test`, start the real app on a free port (`test/helpers.js`) and hit a real database: `npm test` runs
`scripts/test.js`, which refuses unless `TEST_DATABASE_URL` is set and differs from `DATABASE_URL`, rebuilds that
database with schema + the full demo seed (the tests log in as demo accounts), then runs the files one at a time
(`--test-concurrency=1`). The working database is never touched. All demo accounts use the password `sonic1234`;
the blank start's admin uses `ADMIN_PASSWORD` (empty = `sonic1234` on a local DB only). Node 20.6+ is required (`--env-file-if-exists`). The API's CORS allows only
`CORS_ORIGIN` (default `http://localhost:5173`), so if Vite falls back to 5174 the frontend can't reach it.

## How the pieces fit
- `frontend/src/mock/mock.js` is the **API spec** (one exported function = one endpoint: response shape, error codes,
  rules) and **only the demo and test data**: `backend/scripts/seed.js` loads it (with `TZ=Asia/Manila`) for
  `db:reset:demo` and the test database. It is NOT the real starting data: that is `backend/db/start-data.js`
  (`scripts/seed-start.js`, `db:reset`), copied once from mock.js; change it there.
- Pages no longer call the mock. They import from `@api` (`frontend/src/api/index.js`), which keeps the mock's
  function names and return shapes but drops the acting user's id (the API takes it from the JWT).
  `api/client.js` adds the Bearer token from `sessionStorage` and returns `{ error, message }` instead of throwing.
  When adding an endpoint: mock function → backend route + test → matching function in `api/index.js`.
- `calc.js` exists twice with the same function names: `frontend/src/shared/utils/calc.js` and
  `backend/src/utils/calc.js`. Change both together. Totals/earnings/balances are computed, never stored.
- Backend: `src/app.js` mounts one router per `src/modules/<name>/`; auth via `middleware/auth.js`
  (`requireAuth`, `requireRole`), errors via `middleware/errors.js`, audit/notification helpers in `src/utils/`.
- Payments: PayMongo checkout redirect + signed webhook (`modules/payments`); online orders can be confirmed
  only after payment. Offered online methods (decision Dec 14, 2026): GCash + QR Ph (`ONLINE_PAYMENT_METHODS`, can add
  maya / card), only when both PayMongo keys are set; else checkout shows COD only (`GET /api/payments/methods`) and the
  API refuses online orders (409 `payment_method_unavailable`). Tests run with fake keys (scripts/test.js). Photos (`modules/uploads`): `UPLOAD_DRIVER=local` (default) saves to `backend/uploads/` and serves
  them at `/uploads/...`; `UPLOAD_DRIVER=gcs` uses Google Cloud Storage (`GCS_BUCKET`) when deployed;
  `UPLOAD_DRIVER=supabase` uses Supabase Storage (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`). Supabase is the team's temporary
  shared database until the required Google Cloud deployment (root README "Shared database on Supabase"); keep both working. The page uploads
  the photo first, then saves the returned URL on the restaurant or menu item.
- "To buy" / "to pickup" stores (decision: `docs/Decision To buy and To pickup stores.md`): each restaurant has a
  `fulfillment_type`, copied into `order_restaurants` at checkout. An order is `to_pickup` if any store is (calculated,
  `orderFulfillmentType()` in calc.js / `orderTypeSql()` in the API). To-buy orders are auto-assigned when the operator
  confirms them (`backend/src/modules/dispatch/autoAssign.js`) and the rider moves them from confirmed straight to
  picked_up; to-pickup orders need every to-pickup store marked "sent" (Messenger, done by hand, no Meta API) before
  preparing. A v7 database with data is upgraded with `npm run db:migrate:v8` in `backend/`.
- Notifications (in-app only): events are saved with `notify()` / `notifyStaff()` (`backend/src/utils/notify.js`) inside
  the transaction of the change; reminders are calculated on read (`modules/notifications/reminders.js`), never stored.
  The frontend polls `GET /api/notifications/summary` every 15 s (`frontend/src/shared/notifications/`). Event table and
  reminder list: `backend/README.md`. New notification types on a database with data: `npm run db:migrate:notifications`.
- Undo and "received": the rider undoes their latest step (picked up, on the way, delivered) and staff undo preparing,
  ready and delivered (`backend/src/modules/rider/undo.service.js`). Delivered can be undone only until the customer
  confirms receipt (`customer_orders.received_at`, set by "Yes, I got it" or by rating) and while the rider's shift is open;
  undoing it puts back the COD payment, the pay snapshot and per-delivery deductions. Existing DB: `npm run db:migrate:received`.
- Unlisted barangays: a customer may type a barangay that is not on the list (`customer_addresses.other_barangay`,
  `other_city`, `barangay_id` null; the API returns `unlisted: true`, `delivery_fee: null`; typed names of a listed
  barangay are saved as that one). Fee first: they can't order to it (409 `fee_not_set`) until staff set its fee on Live
  orders ("Places waiting for a delivery fee", `/api/staff/fee-requests`, calculated from the unlisted addresses), which
  ADDS the barangay to the list (`backend/src/utils/places.js`, decision Dec 7, 2026). The customer is notified, sees the
  fee on the address and decides whether to order. The blocked checkout has "Tell Sonic I'm ready to order"
  (`/api/addresses/:id/ready-to-order`, once per 5 min, audit `ready_to_order` → "Customer waiting" on Live orders) and
  Call / Text Sonic. Older orders may still have `unlisted_area` with a fee set while pending (`/staff/orders/:id/delivery-fee`,
  `fee_set_at`, Confirm needs it: 409 `fee_required`; confirming adds the place to the list). Existing DB: `npm run db:migrate:unlisted`.
- Open right now (decision Dec 10, 2026: staff forget to switch stores off): a store takes orders only when its switch is
  Open AND it is within its hours today (`restaurant_hours`, Philippine time); no hours saved = Sonic's service hours
  7:30 AM – 8:30 PM. The system closes a store outside its hours but never opens one. One SQL rule, `openNowSql()` in
  `backend/src/utils/openHours.js` (same rule `isOpenNow()` in mock.js): customers get `open_status` = open right now +
  `closed_reason` (`closed` | `outside_hours`), checkout refuses it (409 `unavailable`), staff keep the switch + `open_now`.
  Tests run on a fixed clock (`SONIC_TEST_CLOCK` in scripts/test.js, `setTestClock`). No database change.
- Food categories (= `cuisine_types`, the Home tabs; `image_url` = a photo staff upload, no emoji; tab order in
  `frontend/src/shared/utils/cuisines.js`). Existing DB: `npm run db:migrate:cuisine-image`.
  `npm run tag:cuisines` in `backend/` tags restaurants from their menus (preview; `-- --apply` saves). Tabs with no restaurant are hidden.
  Operators and the admin add / edit (name, photo) / delete categories (Restaurants → "Food categories", `/api/staff/cuisine-types`) and tag
  each restaurant in its form.
- Exact location (optional): `customer_addresses.latitude/longitude` from the browser's GPS ("Use my current location",
  `LocateMe.jsx`), copied into `customer_orders.dropoff_latitude/longitude`; pages link to Google Maps, no map is drawn.
  The point is looked up with OpenStreetMap Nominatim (free, from the browser) to fill in barangay / town / street: a
  price-list match gets its fee, otherwise the form switches to "not listed" (staff set the fee).
  Existing DB: `npm run db:migrate:location`.
- Sizes of one dish: `menu_items.variant_group` ("Americano") + `variant_name` ("16oz"), both or none. Each size stays its own
  item (price, sold out, cart, orders unchanged); the customer menu shows one card per dish (`menuCards()` in
  `frontend/src/shared/utils/menu.js`) and a size picker. Staff set them in the item form; `npm run tag:variants` in
  `backend/` fills them from names like "Americano (16oz)" (preview; `-- --apply` saves). Existing DB: `npm run db:migrate:variants`.
- Receiver: at checkout the customer may name someone else who receives the order (`customer_orders.receiver_name`,
  `receiver_contact`, both or none; `orderReceiver()` in format.js). Rider and operator pages call / text the receiver.
  Existing DB: `npm run db:migrate:receiver`.
- Addresses: `zone` (zone / purok) is required by the API, `sitio` and `street_address` (house no.) are optional; checkout copies "street, zone, sitio" into `dropoff_street`
  (`formatStreetLine()` in format.js shows the same line for saved addresses). Existing DB: `npm run db:migrate:zone`.
- See rider's location: while an order is picked up / on the way and the rider's delivery page is open, the phone sends its GPS
  point every 30 s (`useShareLocation`, `POST /api/rider/deliveries/:orderId/location`); only the latest point is kept on
  `deliveries.rider_latitude/longitude/location_at`, erased on delivered / cancelled. Customer and operator pages link to it
  in Google Maps with "Updated X min ago" (`RiderLocationLink`); no map is drawn. Existing DB: `npm run db:migrate:rider-location`.
- Item not available (decision Dec 10, 2026): after checkout a store may not have an item. Staff (Messenger reply) or the
  order's accepted rider (at the store) mark it (`order_items.unavailable_at`, before pickup); the customer is notified and
  chooses on the order page: continue without it, another item of the same store, or cancel the whole order (customer
  cancel is allowed until pickup while an item waits). The order waits meanwhile (staff advance / rider pickup: 409
  `waiting_for_customer`); after 5 min staff get a reminder to call and may choose for them; staff or the rider may say it
  is available after all. The order's items change (totals stay calculated), each step is kept in `order_item_changes`;
  COD amount follows the new total, a paid online order gets a pending refund (a replacement may not cost more:
  409 `over_paid_amount`). Logic: `backend/src/modules/orders/items.service.js` (+ shared `cancel.service.js`), UI:
  `frontend/src/shared/components/UnavailableItems.jsx`. Existing DB: `npm run db:migrate:item-unavailable`.
- Customer cancel window (decision Dec 14, 2026): customers may cancel a pending order only within 10 minutes of placing it
  (`CANCEL_WINDOW_MINUTES` / `cancelDeadline()` in calc.js, both copies; 409 `cancel_time_over`), so a paid online order is
  refunded only if cancelled in time or by Sonic. Staff reject / cancel is unchanged; the item-not-available cancel is
  allowed at any time until pickup. No database change (`placed_at`).
- Refunds (decision Dec 14, 2026): a paid online order that is cancelled / rejected (or gets a lower total) gets a
  pending `refunds` row. Staff pay it back on the Refunds page (`/operator/refunds`, `/api/staff/refunds`): "Refund via
  PayMongo" (refund API, back to the same GCash / QR Ph account; QR Ph gives a claim link valid 3 days; finished by the
  webhook `payment.refund.updated` or "Check status") or "Mark refunded by hand" (reference number). The customer sees
  the refund and its status on the order and is notified. Logic: `backend/src/modules/payments/refunds.service.js`.
  Existing DB: `npm run db:migrate:refunds`.
- Staff login and attempt limit (decision Dec 14, 2026): the landing page links customers and riders only; staff open
  `/operator/login` / `/admin/login` directly (root README "Staff login"). `POST /api/auth/login` has `loginLimit`
  (express-rate-limit, `backend/src/middleware/loginLimit.js`): 5 wrong passwords per email in 15 minutes → 429 `too_many_attempts`.
- Continue with Google (decision Dec 14, 2026): customer and rider login / sign-up / rider application use Google
  Identity Services (`frontend/src/shared/auth/GoogleSignIn.jsx`, `VITE_GOOGLE_CLIENT_ID`); the API checks the ID token
  with google-auth-library (`modules/auth/google.js`, `GOOGLE_CLIENT_ID`, `POST /api/auth/google`). `users.google_id`;
  a Google-only account has `password_hash` null (`has_password` false). New Google customers give their mobile number
  once (`needs_contact`). Staff keep email + password. Setup: README "Continue with Google". Existing DB: `npm run db:migrate:google`.

- Choices on menu items (decision Dec 14, 2026): flavor, drink type, sides, add-ons, set per item by operators / the admin
  in the item form ("Choices", `OptionGroupsEditor.jsx`, "Copy choices from another item"). `menu_option_groups` (pick 1 or up to
  `max_choices`, `min_choices` >= 1 = required) + `menu_options` (extra price, in stock); saved with the item (`option_groups`,
  `backend/src/utils/menuOptions.js`). Tapping a menu card opens the item sheet (`ItemSheet.jsx`: description, sizes, choices,
  quantity). The same item with other choices is another cart / order line (`lineKey()`); checkout checks the rules and copies
  the picks into `order_item_options`; `order_items.unit_price` includes them (`lineUnitPrice()` in calc.js). Existing DB:
  `npm run db:migrate:options`.

## Ground rules
Explain decisions in beginner-friendly language (student capstone, defended in a presentation).
Don't commit `.env` files or keys. Don't push unless asked.
`main` is the live site: work on a branch and merge through a pull request (README "Making changes after the site is
live"). `backend/.env` = the local database; `backend/.env.supabase` = the live one, used only on purpose.
