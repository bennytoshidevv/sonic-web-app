# Super Sonic Delivery – Backend

Express 5 + PostgreSQL. Plain parameterized SQL through `pg` (no ORM), bcrypt passwords, JWT login.

## Run it locally

1. Install PostgreSQL 16 and create a database:
   ```
   createuser -P sonic          # password: sonic
   createdb -O sonic sonic
   createdb -O sonic sonic_test # the tests' own database (as a user that may create databases, e.g. -U postgres)
   ```
2. Set up the server:
   ```
   cd backend
   cp .env.example .env         # then edit DATABASE_URL / TEST_DATABASE_URL / JWT_SECRET if needed
   npm install
   npm run db:reset             # creates all tables, then loads the blank start (db/start-data.js)
   npm run dev                  # http://localhost:4000/api/health
   ```
3. Run the tests: `npm test`. It runs on `TEST_DATABASE_URL` (never on `DATABASE_URL`): `scripts/test.js` refuses when it
   is missing or the same as `DATABASE_URL`, rebuilds the test database with the full demo data, then runs
   `node --test`. Test files run one at a time because some tests briefly change shared demo rows (e.g. hide a
   barangay) and put them back. One file: `npm test -- test/orders.test.js`; matching tests only:
   `npm test -- --test-name-pattern="cancel" test/orders.test.js`.

| Command | What it does |
|---|---|
| `npm run db:reset` | `schema.sql` + **the blank start**: the admin, Crispy Crust Pizzeria with its menu, and the settings (barangays + fees, cuisines, rate, gas tiers, deductions). Nothing else. For daily work and Cloud SQL. |
| `npm run db:reset:clean` | Same as `db:reset` (old name). |
| `npm run db:reset:demo` | `schema.sql` + **the full demo** from `frontend/src/mock/mock.js` (orders and shifts dated today). Local only, never Cloud SQL. |
| `npm run db:schema` | Only the empty tables. |
| `npm run db:backup` | Saves a copy of the database to `backups/<name>-<date>_<time>.dump` (`pg_dump -Fc`). Changes nothing. |
| `node scripts/backup.js auto` | A backup named `auto-<time>.dump`; keeps only the newest 30 auto backups. Run by an optional Claude Code hook on every prompt (personal `.claude/settings.local.json`, not committed). |
| `npm run import:menus` | Adds the Sipocot restaurants and menus of `db/menus/sipocot-menus.txt` (+ logos in `db/menus/logos/`) through the staff API, like the Restaurants and Menus pages (audit-logged). The backend must be running. Skips anything that already exists; never changes or deletes. `-- --dry-run` only reads the file. Another server: `IMPORT_API_URL` + `IMPORT_PASSWORD`. New restaurants start closed, address "Sipocot, Camarines Sur", no hours. |
| `npm run import:photos` | Adds the menu item photos of `db/menus/sipocot-photos.txt` (317 photos, 321 items of 8 chains, matched by eye to the Drive folder's photos): downloads each from the public Drive folder, uploads it and saves it on the item through the staff API (audit-logged). Run after `import:menus`, with the backend running. Never replaces a photo an item already has. Lines take a Drive share link or file id. `-- --dry-run` checks the file against the database and that each new photo can be downloaded, without changing anything. How groupmates add photos: "Add menu photos" in the main README. |
| `npm run supabase:check` | Checks the shared Supabase project (`SUPABASE_*` in `.env`): connection, encryption, PostgreSQL version, Data API off; creates the public `photos` bucket and tests an upload. Changes no data. Setup: "Shared database on Supabase" in the main README. |
| `npm run db:restore` | Puts back the newest backup (or `npm run db:restore -- backups/<file>.dump`). **Replaces** everything; first saves the current data as `backups/before-restore-<time>.dump`. All or nothing (`--single-transaction`). |
| `npm test` | The tests, on their own database (above). Local only, never Cloud SQL. |

**Admin password.** `db:reset` reads `ADMIN_PASSWORD` (at least 8 characters). If it is empty, the admin gets `sonic1234` on a
local database (`localhost`, `127.0.0.1`) with a warning; on any other host the seed refuses and saves nothing. Change it
after the first login: **Change password** (key icon in the top bar).

**Safety check.** Every reset runs through `scripts/reset.js`, which first counts what it would erase. With any order or
more than one user it stops ("This database has 12 orders and 5 users. ... Run again with --force") and changes nothing.
`npm run db:reset -- --force` erases anyway. The test database is always reset (`scripts/test.js` passes `--force`).

What a fresh system has, and the steps from there to a first settled order, are in the root `README.md`
("The database" and "First-time setup").

## Database

- `db/schema.sql` – the ERD v8 in PostgreSQL (same design as `../docs/erd/SonicDelivery_ERD_v6_MySQL.sql`, plus
  `favorite_restaurants`, CHECK constraints and partial unique indexes for rules like
  "one open shift per rider" and "one primary store per order"; v8 adds "to buy" / "to pickup" stores,
  see `../docs/erd/ERD-v8-changes.md`).
  To view it in dbdiagram.io: **Import → PostgreSQL** and paste the file.
- `db/migrations/v8-to-buy-to-pickup.sql` – upgrades a v7 database that already has data, without erasing it:
  `npm run db:migrate:v8` (run once). A reset instead rebuilds everything and erases the data.
- `db/migrations/order-received.sql` – adds `customer_orders.received_at` (the customer's "Yes, I got it", used by
  undo) to a database with data: `npm run db:migrate:received` (run once; already done on the team's Supabase).
- `db/migrations/unlisted-area.sql` – addresses with a typed barangay that is not on the price list (`other_barangay`,
  `other_city`) and the order's `unlisted_area` / `fee_set_at`: `npm run db:migrate:unlisted` (run once; done on Supabase).
- `db/migrations/cuisine-image.sql` – a photo per food category (`cuisine_types.image_url`): `npm run db:migrate:cuisine-image`
  (run once; done on Supabase).
- `scripts/tag-cuisines.js` – sets the 19 food categories (the Home tabs) and tags each restaurant from its menu by keywords:
  `npm run tag:cuisines` previews, `npm run tag:cuisines -- --apply` saves (replaces every restaurant's tags and deletes categories not in its list; done on Supabase).
- `db/migrations/address-zone-sitio.sql` – the address's `zone` (zone / purok) and `sitio`, street now optional: `npm run db:migrate:zone`
  (run once; done on Supabase). Checkout copies "street, zone, sitio" into the order's `dropoff_street`.
- `db/migrations/menu-variants.sql` – sizes of one dish (`menu_items.variant_group` / `variant_name`): `npm run db:migrate:variants`,
  then `npm run tag:variants` (preview) / `npm run tag:variants -- --apply` fills them from the names (done on Supabase).
- `db/migrations/order-receiver.sql` – "Who will receive the order?": `receiver_name` / `receiver_contact` on orders:
  `npm run db:migrate:receiver` (done on Supabase).
- `db/migrations/rider-location.sql` – "See rider's location": `rider_latitude` / `rider_longitude` / `rider_location_at` on deliveries:
  `npm run db:migrate:rider-location` (run once on Supabase BEFORE merging the code that uses it).
- `db/migrations/google-login.sql` – "Continue with Google": `users.google_id` (unique), `password_hash` may be null
  (at least one of them set): `npm run db:migrate:google` (run once on Supabase BEFORE merging the code that uses it).
- `db/migrations/menu-options.sql` – choices on menu items: new tables `menu_option_groups`, `menu_options`, `order_item_options`;
  `order_items` loses `UNIQUE (order_id, item_id)` (the same item with other choices is another line):
  `npm run db:migrate:options` (run once on Supabase BEFORE merging the code that uses it).
- `db/migrations/refund-processing.sql` – Refunds page: `refund_method`, `provider_refund_id`, `provider_status`, `transfer_link`,
  `reference_number` on `refunds`: `npm run db:migrate:refunds` (run once on Supabase BEFORE merging the code that uses it).
- `db/migrations/item-unavailable.sql` – "Item not available": `unavailable_at` / `unavailable_by` on `order_items` and the
  `order_item_changes` table: `npm run db:migrate:item-unavailable` (run once on Supabase BEFORE merging the code that uses it).
- `db/migrations/address-location.sql` – the exact GPS point ("Use my current location"): `latitude`/`longitude` on addresses and
  `dropoff_latitude`/`dropoff_longitude` on orders, plus `house_description` / `dropoff_house_description`:
  `npm run db:migrate:location` (done on Supabase)
- `db/start-data.js` + `scripts/seed-start.js` – the blank start (real starting data, ids from SERIAL, one transaction).
- `scripts/reset.js` – schema + seed with the safety check; `scripts/test.js` – `npm test` on the test database.
- `scripts/seed.js` – the **demo and test** data only, loaded straight from the frontend's `frontend/src/mock/mock.js`,
  so there is only one copy of the demo data. All demo accounts use the password `sonic1234`
  (stored as bcrypt hashes). Mock reviews for orders 1–6 are skipped because those orders don't exist.

## API so far

All responses are JSON. Errors look like `{ "error": "email_taken", "message": "..." }` and use the same
error codes as the mock functions, so the pages' error handling keeps working.
Protected routes need the header `Authorization: Bearer <token>`.
An id in the path or query that is not a positive whole number gives 400 `invalid_id`.

| Method | Path | Who | Body → Response |
|---|---|---|---|
| GET | `/api/health` | anyone | → `{ ok }` |
| POST | `/api/auth/login` | anyone | `{ email, password, role? }` → `{ token, user }`; errors `invalid`, `suspended`, `inactive`; after 5 wrong passwords for one email within 15 minutes every login with it gets 429 `too_many_attempts` + `retry_after_minutes` until the 15 minutes are over (`middleware/loginLimit.js`, express-rate-limit, counted in memory per email, only 401s count); with `role` (the login page) another role gets 403 `wrong_login_page` + the account's `role`, no token |
| POST | `/api/auth/google` | anyone | "Continue with Google" (customer and rider pages): `{ credential, role: customer\|rider, contact_number? }` → `{ token, user }`. `credential` = Google's signed ID token, checked with google-auth-library (our `GOOGLE_CLIENT_ID`). Finds the account by Google id or (verified) email and links it the first time. New customer: `{ needs_contact: true, profile }` until `contact_number` is sent with the same credential → 201, active, no password. Rider without account: 404 `no_account`. Errors as login (`wrong_login_page` + role, `suspended`, `inactive`), 401 `invalid_google`, 409 `google_mismatch`, 409 `google_unavailable` (not set up), 400 `invalid_role` (operator / admin) |
| POST | `/api/auth/register` | anyone | `{ full_name, email, contact_number, password }` → `{ token, user }` (customer, active) |
| POST | `/api/auth/apply` | anyone | `{ role: rider\|operator, ..., vehicle_type?, plate_number? }` → `{ ok }` (inactive until approved). Riders may send `google_credential` instead of name, email and password (taken from Google, no password) |
| GET | `/api/auth/me` | logged in | → `{ user }` |
| PATCH | `/api/auth/me` | logged in | `{ full_name, email, contact_number }` → `{ user }` |
| POST | `/api/auth/change-password` | logged in | `{ current_password, new_password }` → `{ ok }`; error `wrong_password`. An account made with Google (`user.has_password` false) sets its first password without `current_password` |
| POST | `/api/auth/delete-account` | customer, rider, operator | `{ password }` (an account without one: `{ google_credential }` of the same Google account, 400 `wrong_google`) → `{ ok }`: the own account becomes `inactive` (never really deleted; a rider goes offline), audited `delete_own_account`; 400 `wrong_password`, 403 `not_allowed` (admin), 409 `active_orders` (customer with an order in progress), `shift_open` / `unsettled_shift` (rider) (`deleteOwnAccount`) |
| POST | `/api/uploads/:folder` | operator, admin | multipart field `photo` (JPG/PNG/WEBP, ≤ 2 MB); folder `restaurants`, `menu-items` or `cuisines` (food category photos) → `{ url }` |
| **Catalog** (module 1) | | | |
| GET | `/api/barangays` | anyone | → active barangays (`getBarangays`) |
| GET | `/api/cuisine-types` | anyone | → `[{ cuisine_id, cuisine_name, image_url }]` (`getCuisineTypes`) |
| GET | `/api/restaurants` | anyone | → active restaurants, each with `cuisines` (names), `hours`, `open_status`, and `average_rating` + `review_count` calculated in SQL (`getRestaurants`) |
| GET | `/api/restaurants/:id` | anyone | → one active restaurant (same fields); 404 `not_found` if missing or disabled (`getRestaurant`) |
| GET | `/api/restaurants/:id/menu` | anyone | → active categories in display order, each with active `items` incl. sold out, each item with `option_groups` (its choices: `[{ group_id, name, min_choices, max_choices, options: [{ option_id, name, extra_price, is_available }] }]`); 404 `not_found` if missing or disabled (`getMenu`) |
| GET | `/api/restaurants/:id/reviews` | anyone | → review rows; 404 `not_found` if missing or disabled (`getRestaurantReviews`) |
| GET | `/api/search/items?q=` | anyone | → `{ items, restaurant_ids }` for dishes whose name contains `q` (2+ letters, any case), only orderable ones (active, available, active category and restaurant): `items` = up to 8 suggestions `{ item_id, name, price, restaurant_id, restaurant_name }`, names starting with `q` first; `restaurant_ids` = every restaurant with a match (`searchMenuItems`) |
| GET | `/api/rate-settings/current` | anyone | → latest rate with `effective_from <= now()` (`getRateSettings`) |
| GET | `/api/menu-items?ids=1,2,3` | anyone | → items (with `option_groups`) with `restaurant: { restaurant_id, name, description, open_status, is_active }` (`getCartItemDetails`); error `too_many_items` (> 100) |
| GET | `/api/favorites` | customer | → my liked restaurants (active only, same fields as `/api/restaurants`), most recently liked first (`getFavoriteRestaurants`) |
| GET | `/api/restaurants/:id/favorite` | customer | → `{ favorite }` for the logged-in customer (`isFavoriteRestaurant`) |
| PUT | `/api/restaurants/:id/favorite` | customer | `{ liked: true|false }` → `{ ok }`; errors `invalid_liked`, 404 for a disabled restaurant (`setFavoriteRestaurant`) |
| **Customer addresses** (module 2) | | | Own addresses only; someone else's address → 404 `not_found` |
| GET | `/api/addresses` | customer | → my active addresses with `barangay_name`, `city_municipality`, `delivery_fee`, `unlisted` (a typed barangay: `delivery_fee` null) (`getCustomerAddresses`) |
| POST | `/api/addresses` | customer | `{ label, barangay_id, street_address, landmark, is_default }`, or `barangay_id: null` with `other_barangay` + `other_city` when the barangay is not on the price list; `zone` (zone / purok) is required, `street_address` (house no. / street) and `sitio` are optional; optional `house_description` ("pink roof, orange gate") and `latitude` + `longitude` ("Use my current location", both or none) → the new address (first one becomes default); errors `missing_fields`, `invalid_barangay`, `invalid_location`, `too_long` (`addCustomerAddress`) |
| PUT | `/api/addresses/:id` | customer | same body → `{ ok }` (`updateCustomerAddress`) |
| PUT | `/api/addresses/:id/default` | customer | → `{ ok }` (`setDefaultAddress`) |
| DELETE | `/api/addresses/:id` | customer | → `{ ok }`; soft delete, the oldest remaining address becomes default (`deleteCustomerAddress`) |
| **Customer orders + reviews** (module 3) | | | Own orders only; someone else's order → 404 `not_found` |
| POST | `/api/orders` | customer | `{ address_id, lines: [{ item_id, quantity, option_ids? }], payment_method, order_notes, receiver_name?, receiver_contact? }` → `{ order }`. `receiver_*`: someone else receives it (both or none; 400 `receiver_incomplete` / `invalid_contact_number`). Prices, fees and total are computed by the API; the first line's store is the primary store. Errors: 409 `unavailable` (sold out / closed / disabled), `empty_cart`, `invalid_quantity` (1–99), `duplicate_item` (same item with the same choices twice), 400 `invalid_options` (a required choice group without a choice, or more than allowed; 409 `unavailable` for a sold-out or removed choice; `unit_price` = item price + the choices' extra prices, copied into `order_item_options`), `invalid_payment_method`, `invalid_address`, 400 `cod_only` (an unlisted barangay: the order starts with `unlisted_area`, a ₱0.00 fee to be set by staff, COD only) (`placeOrder`) |
| GET | `/api/orders` | customer | → my orders, newest first: `[{ order, stores, history, payment, rider, reviews }]` (`getCustomerOrders`) |
| GET | `/api/orders/:id` | customer | → `{ order, stores, history, item_changes, payment, refunds, rider, rider_location }`; `refunds` = money going back (status, method, QR Ph `transfer_link`, reference number); `order.waiting_for_customer` = an item the store didn't have waits for the customer's choice (`getOrderDetails`) |
| POST | `/api/orders/:id/items/:orderItemId/resolve` | customer | `{ action: 'remove' | 'replace', replacement?: { item_id, quantity } }` → `{ ok, total, refund }`: the customer's choice about an item the store didn't have (another item of the same store, or continue without it). COD amount follows the new total; paid online → pending refund of the difference. 409 `not_unavailable`, `last_item` (cancel instead), `over_paid_amount`, `not_allowed`; 400 `invalid_action`, `invalid_item`, `invalid_quantity` (`resolveUnavailableItem`) |
| POST | `/api/orders/:id/cancel` | customer | `{ reason }` → `{ order }`; only while `pending` (or until pickup while an item the store didn't have waits for the customer's choice), else 409 `not_cancellable`; a pending order only within 10 minutes of `placed_at` (`cancelDeadline()` in calc.js), else 409 `cancel_time_over` (decision Dec 14, 2026: after that only staff can cancel / reject, so no refund for a late change of mind). The reason is required and must be a real one (`reasonText()`: 5+ characters, 3+ letters, not one letter repeated): 400 `reason_required` / `invalid_reason`; the page offers a dropdown of reasons or "Other reason" written out. A paid online payment gets a pending `refunds` row (`cancelOrder`) |
| POST | `/api/orders/:id/received` | customer | → `{ order }` with `received_at`: "Yes, I got it" after delivered (409 `not_delivered`); twice keeps the first time. Delivered can no longer be undone; tells the rider (`confirmOrderReceived`) |
| POST | `/api/orders/:id/not-received` | customer | → `{ ok }`: "Not yet" after delivered; nothing changes, the rider and staff are told so whoever misclicked undoes it. 409 `not_delivered`, `already_received` (`reportNotReceived`) |
| GET | `/api/orders/:id/reviews` | customer | → `{ restaurantReviews, riderReview }` (`getOrderReviews`) |
| POST | `/api/orders/:id/reviews` | customer | `{ restaurantRatings: [{ restaurant_id, rating, comment }], riderRating }` → `{ ok }`; errors 409 `not_delivered`, 409 `already_rated`, 400 `invalid`. Rating also counts as received (`received_at`) (`submitOrderReviews`) |
| GET | `/api/riders/:id/reviews` | logged in | → reviews of the rider's completed deliveries (`getRiderReviews`) |
| **Operator orders + riders** (module 4) | | | Operator and admin only |
| GET | `/api/staff/orders` | operator, admin | → every order, newest first: `{ order (+ fulfillment_type, waiting_for_rider), stores (+ address, contact_number, messenger_link, sent_by_name), history (+ changed_by_name), payment, rider, customer, delivery, assignments, currentAssignment }` (`getLiveOrders`) |
| GET | `/api/staff/orders/:id` | operator, admin | → one order, same shape; 404 `not_found` (`getOrderForStaff`) |
| POST | `/api/staff/orders/:id/advance` | operator, admin | → `{ order }`: pending → confirmed → preparing → ready_for_pickup; else 409 `not_allowed`, or 409 `payment_required` when confirming an unpaid online order. **To buy:** staff only confirm (later steps 409 `not_allowed`); confirming auto-assigns a free rider in the same transaction. **To pickup:** preparing only after every to-pickup store is marked sent, else 409 `not_sent_to_store` ("Send the order to <store> first"). **Unlisted barangay:** confirming needs the fee first (409 `fee_required`) and adds the place to the list with it. **Item not available:** 409 `waiting_for_customer` until it is decided. Notifies the customer (`advanceOrderByStaff`) |
| POST | `/api/staff/orders/:id/items/:orderItemId/unavailable` | operator, admin | → `{ ok }`: the store said an item is not available; the customer is told and chooses, the order waits. Before pickup (409 `not_allowed`), 409 `already_reported`, `payment_required` (unpaid online order) (`markItemUnavailable`) |
| POST | `/api/staff/orders/:id/items/:orderItemId/resolve` | operator, admin | `{ action: 'remove' | 'replace' | 'available', replacement? }` → `{ ok, total, refund }`: staff choose for the customer after calling them; same rules as the customer's choice (`resolveItemByStaff`) |
| GET | `/api/staff/refunds` | operator, admin | → `{ refunds }`: every refund still to pay back (oldest first), then those done in the last 14 days, with order number, customer name / contact, payment method, PayMongo status (`getRefunds`) |
| POST | `/api/staff/refunds/:id/paymongo` | operator, admin | → `{ refund }`: PayMongo's refund API sends it back to the same GCash / QR Ph account (QR Ph: a `transfer_link` the customer claims within 3 days). Finishes now or later (webhook `payment.refund.updated`, or check). 409 `payments_unavailable`, `not_pending`, `already_sent`, `not_online`; 502 `paymongo_refused` (PayMongo said no: low balance, past the refund window, ...; `message` says why in plain words, plus PayMongo's own `provider_message`, `provider_code`, `provider_field`, shown on the card) or `payment_provider_error` (not reachable) (`refundViaPaymongo`) |
| POST | `/api/staff/refunds/:id/check` | operator, admin | → `{ refund }`: asks PayMongo how a sent refund is doing (succeeded → completed). 409 `not_sent` (`checkRefundStatus`) |
| POST | `/api/staff/refunds/:id/manual` | operator, admin | `{ reference_number }` → `{ refund }`: staff sent it themselves. 400 `reference_required`; 409 `not_pending`, `already_sent` (PayMongo is still on it). Audit `refund_completed` (`markRefundedByHand`) |
| POST | `/api/staff/orders/:id/reject` | operator, admin | `{ reason }` → `{ order }`; until ready_for_pickup (409 `not_allowed`), 400 `reason_required` / `invalid_reason` (same rule as the customer's cancel). Ends the assignment (rider freed), pending refund if paid online, notifies customer + rider (`rejectOrderByStaff`) |
| POST | `/api/staff/orders/:id/delivery-fee` | operator, admin | `{ delivery_fee }` → `{ order }`: the fee of an order to an unlisted barangay, while pending (can be changed until confirmed; confirming before it is set → 409 `fee_required` on `/advance`). The COD payment amount follows the new total; audit log; tells the customer. 409 `not_allowed` (listed barangay or not pending), 400 `invalid` (`setDeliveryFee`) |
| POST | `/api/staff/orders/:id/undo` | operator, admin | → `{ order }`: steps back after a misclick: preparing → confirmed, ready_for_pickup → preparing, delivered → on_the_way (puts back COD payment, the rider's pay and per-delivery deductions; the rider is busy again). Confirmed can't be undone. 409 `nothing_to_undo`, `already_received` (customer confirmed), `shift_closed` (the rider's shift ended). History remark `Undo: <step>` (`undoOrderByStaff`) |
| POST | `/api/staff/orders/:id/assign` | operator, admin | `{ rider_id }` → `{ ok }`; 409 `not_assignable` (not confirmed yet / picked up), 409 `rider_unavailable`. Reassigning ends the old assignment. Notifies the rider. Works for to-buy and to-pickup orders (`assignRider`) |
| GET | `/api/staff/orders/:id/store-messages` | operator, admin | → `[{ restaurant_id, name, messenger_link, message, sent_to_store_at, sent_by_name }]`, one per to-pickup store; `message` is the text to paste in Messenger (that store's items, notes, rider or "to follow"; no customer phone or address); 404 `not_found` (`getStoreMessages`) |
| POST | `/api/staff/orders/:id/stores/:restaurantId/sent` | operator, admin | → `{ ok }`; records who and when, history remark "Sent to <store> via Messenger", audit row `send_to_store`. Sending twice keeps the first time. 409 `not_allowed` (not confirmed / picked up / cancelled, or a to-buy store), 404 `not_found` (`markSentToStore`) |
| GET | `/api/staff/riders` | operator, admin | → `[{ user, profile, openShift, deliveriesThisShift, pettyCash, jobs, reviews }]` (`getRidersOverview`) |
| **Rider** (module 5) | | | Riders only, always the logged-in rider; another rider's delivery → 404 |
| GET | `/api/rider/dashboard` | rider | → `{ profile, shift, hasShiftToday, deliveries, deductions, pettyCash, activeDelivery }` (`getRiderDashboard`) |
| POST | `/api/rider/shift/start` | rider | → `{ shift }`; charges per-shift deductions (+ savings deposit), rider available and may get the oldest to-buy order waiting for a rider; 409 `already_open`, `already_today` (`startShift`) |
| POST | `/api/rider/shift/end` | rider | → `{ shift }`; rider offline; 409 `no_open_shift`, `delivery_in_progress` (`endShift`) |
| PUT | `/api/rider/availability` | rider | `{ availability_status }` → `{ ok }`; `available` may give the rider the oldest waiting to-buy order; 400 `invalid_status`, 409 `no_open_shift` (`setRiderAvailability`) |
| GET | `/api/rider/deliveries` | rider | → `{ pending, active, shiftIsOpen, availability, tiers, rate }` (`getRiderDeliveries`) |
| POST | `/api/rider/assignments/:id/accept` | rider | → `{ ok }`; rider busy; 404 `not_found`, 409 `no_open_shift` (`acceptAssignment`) |
| POST | `/api/rider/assignments/:id/reject` | rider | → `{ ok }`; assignment ends as rejected; a to-buy order goes to the next free rider (never back to anyone who rejected it) or waits; 404 `not_found` (`rejectAssignment`) |
| POST | `/api/rider/deliveries/:orderId/advance` | rider | → `{ order }`: ready_for_pickup → picked_up → on_the_way → delivered; a to-buy order may go from confirmed / preparing straight to picked_up ("Bought and picked up"). Delivered = COD paid + pay snapshot + per-delivery deductions + assignment completed + rider free (and may get a waiting to-buy order). 404 `not_assigned`, 409 `not_ready`, `no_open_shift`, `waiting_for_customer` (an item is not available: no pickup until the customer chose) (`advanceDelivery`) |
| POST | `/api/rider/deliveries/:orderId/items/:orderItemId/unavailable` | rider | → `{ ok }`: at the store, before pickup, an item is not available (the customer is told and chooses). 404 `not_assigned`, 409 `not_allowed`, `already_reported` (`markItemUnavailableByRider`) |
| POST | `/api/rider/deliveries/:orderId/items/:orderItemId/available` | rider | → `{ ok }`: the store has it after all (or a misclick); the order goes on as placed. 409 `not_unavailable` (`markItemAvailableByRider`) |
| POST | `/api/rider/deliveries/:orderId/undo` | rider | → `{ order }`: undoes my latest step: on_the_way → picked_up, picked_up → the status before pickup, delivered → on_the_way (same reversal as the staff undo), only until the customer confirms receipt and while my shift is open. 404 `not_assigned`, 409 `nothing_to_undo`, `already_received`, `shift_closed`, `not_allowed` (`undoDelivery`) |
| GET | `/api/rider/deliveries/:orderId` | rider | → order + `{ assignment, earning, shiftPettyCash, orderPurchases, shiftIsOpen, tiers, rate }` (`getRiderDeliveryDetails`) |
| POST | `/api/rider/deliveries/:orderId/purchases` | rider | `{ amount }` → `{ ok }`; 404 `not_assigned`, 409 `no_open_shift`, 400 `invalid_amount`, 409 `not_enough` (`recordPettyPurchase`) |
| POST | `/api/rider/deliveries/:orderId/location` | rider | `{ latitude, longitude, measured_at? }` → `{ ok, rider_location_at }`: "See rider's location", the phone's GPS point while picked_up / on_the_way (latest point only, erased on delivered / cancelled). `measured_at` = when the GPS measured it, saved as the point's time (a future time counts as now, a point older than the saved one is ignored); 404 `not_assigned`, 409 `not_on_the_way`, 400 `invalid_location` (`shareRiderLocation`). Order details (customer, rider, staff) show it as `rider_location` `{ latitude, longitude, updated_at }` or null |
| GET | `/api/rider/history` | rider | → `[{ shift, runs, deductions, settlement, pettyCash }]`, newest first (`getRiderHistory`) |
| GET | `/api/rider/wallet` | rider | → `{ shift, pettyCash, savings, savingsPerShift }` (`getRiderWallet`) |
| **Operator management** (module 6) | | | Operator and admin only; every change is written to `audit_logs` |
| GET | `/api/staff/fee-requests` | operator, admin | → places customers saved that are not on the list, one row per typed place `[{ other_barangay, other_city, address_count, customers, hidden_barangay_id, waiting_since }]`, waiting customers first (`getFeeRequests`). Customers can't order to them (`POST /api/orders` → 409 `fee_not_set`) until the fee is set |
| POST | `/api/addresses/:id/ready-to-order` | customer | `{ item_count, total }` → `{ ok }`: "Tell Sonic I'm ready to order" from the blocked checkout; tells the staff, logged as audit `ready_to_order` (→ `waiting_since`). 409 `not_waiting` (has a fee), 429 `too_soon` (again within 5 min), 404 (`notifyReadyToOrder`) |
| POST | `/api/staff/fee-requests` | operator, admin | `{ other_barangay, other_city, barangay_name, city_municipality, delivery_fee }` → `{ barangay, address_count }`: adds the barangay to the list (a hidden one is shown again with this fee; an active one keeps its fee) and links the waiting addresses; audited `create_barangay`/`update_barangay`; tells the customers and the other staff. 400, 404 `not_found` (nothing waiting) (`setFeeRequest`) |
| GET | `/api/staff/cuisine-types` | operator, admin | → food categories (Home tabs) `[{ cuisine_id, cuisine_name, image_url, restaurant_count }]` (`getCuisineTypesForStaff`) |
| POST | `/api/staff/cuisine-types` | operator, admin | `{ cuisine_name, image_url? }` → 201 `{ cuisine }`; 400 `missing_fields`/`too_long`, 409 `name_taken` (any case); audited `create_cuisine` (`addCuisineType`) |
| PUT | `/api/staff/cuisine-types/:id` | operator, admin | `{ cuisine_name, image_url? }` (left out = keep the photo, null = remove) → `{ cuisine }` (restaurants keep the tag); 404, 409 `name_taken`; audited `update_cuisine` (`updateCuisineType`) |
| DELETE | `/api/staff/cuisine-types/:id` | operator, admin | → `{ ok: true }`, also removes it from every restaurant (they stay); 404; audited `delete_cuisine` (`deleteCuisineType`) |
| GET | `/api/staff/restaurants` | operator, admin | → every restaurant (disabled too) with `cuisines`, `cuisine_ids`, `hours` (`getRestaurantsForStaff`) |
| POST | `/api/staff/restaurants` | operator, admin | `{ name, description, address, contact_number, cuisine_ids, hours: [{ day_of_week, open_time, close_time }], logo_url?, fulfillment_type?: to_buy\|to_pickup (default to_buy), messenger_link? (https://…) }` → `{ restaurant }` (starts closed); 400 `invalid` (`saveRestaurant`) |
| PUT | `/api/staff/restaurants/:id` | operator, admin | same body → `{ restaurant }`; a left-out `logo_url`, `fulfillment_type` or `messenger_link` keeps the current value. Old orders keep their own type (`saveRestaurant`) |
| PUT | `/api/staff/restaurants/:id/open-status` | operator, admin | `{ open_status }` → `{ ok }` (`setRestaurantOpenStatus`) |
| PUT | `/api/staff/restaurants/:id/active` | operator, admin | `{ is_active }` → `{ ok }`; disabling also closes it (`setRestaurantActive`) |
| GET | `/api/staff/menus/:restaurantId` | operator, admin | → all categories in display order with active items, each with its `option_groups` (`getMenuForStaff`) |
| POST | `/api/staff/menus/:restaurantId/categories` | operator, admin | `{ category_name }` → `{ category }` (added last); 409 `duplicate` (`saveMenuCategory`) |
| PUT | `/api/staff/menus/categories/:id` | operator, admin | `{ category_name }` → `{ category }` (`saveMenuCategory`) |
| POST | `/api/staff/menus/categories/:id/move` | operator, admin | `{ direction: -1|1 }` → `{ ok }` (audited); 409 `edge` (`moveMenuCategory`) |
| POST | `/api/staff/menus/items` | operator, admin | `{ menu_category_id, name, description, price, is_available, photo_url?, variant_group?, variant_name?, option_groups? }` → `{ item }` (with `option_groups`). `option_groups` = the item's choices (flavor, drink type, sides, add-ons) saved as sent: `[{ group_id?, name, min_choices, max_choices, options: [{ option_id?, name, extra_price, is_available }] }]`; groups / choices left out are deleted, `option_groups` left out = keep them (400 `invalid_options`); 400 `invalid`, `variant_incomplete` (`saveMenuItem`). `variant_*` = a size of one dish (both or none; left out on PUT = kept) |
| PUT | `/api/staff/menus/items/:id` | operator, admin | same body → `{ item }`; old and new price and choices in the audit log (`saveMenuItem`) |
| PUT | `/api/staff/menus/items/:id/availability` | operator, admin | `{ is_available }` → `{ ok }` (`setMenuItemAvailable`) |
| POST | `/api/staff/menus/items/:id/archive` | operator, admin | → `{ ok }`; soft delete (`archiveMenuItem`) |
| GET | `/api/staff/users/customers` | operator, admin | → `[{ user, order_count, delivered_count, total_spent }]` (`getCustomersForStaff`) |
| GET | `/api/staff/users/operators` | operator, admin | → operator users (`getOperatorsForStaff`) |
| POST | `/api/staff/users/riders` | operator, admin | `{ full_name, email, contact_number, password, vehicle_type, plate_number }` → `{ user }` (active); 409 `email_taken` (`createRiderAccount`) |
| PUT | `/api/staff/users/:id/status` | operator, admin | `{ account_status, reason }` → `{ ok }`; operators manage riders + customers, only the admin manages operators, nobody changes the admin or their own account: 403 `not_allowed`; 400 `invalid_status` (`setAccountStatus`) |
| GET | `/api/staff/users/:id/latest-change` | operator, admin | → latest audit row about the user, or null (`getLatestAccountChange`) |
| GET | `/api/staff/users/names?ids=1,2` | operator, admin | → `{ "1": "name", ... }`, unknown = 'System' (`getUserNames`) |
| **Settlements** (module 7) | | | Operator and admin only |
| GET | `/api/staff/shifts?date=YYYY-MM-DD` | operator, admin | → shifts that started that day: `[{ shift, runs, deductions, settlement, pettyCash, rider, profile, money }]`; `money = { gross, deductions, net, cod, toRemit, toPayRider, pettyOnHand }` is calculated with calc.js on every read (never stored); 400 `invalid_date` (`getShiftsOnDate`) |
| POST | `/api/staff/shifts/:id/settlement` | operator, admin | `{ cash_received, payout_method, payout_reference, notes, return_petty_cash }` → `{ ok }`. The payout is computed by the API (`settlementAmounts`). 409 `shift_not_closed`, `already_settled`; 400 `reference_required` (GCash payout), `invalid` (`recordSettlement`) |
| POST | `/api/staff/shifts/:id/petty-cash` | operator, admin | `{ txn_type: cash_issued|gcash_topup|cash_returned|adjustment, amount, gcash_reference_id, note }` → `{ ok }`; 400 `invalid_type`, `invalid_amount`, `reference_required`; 409 `not_enough`, `already_settled` (`addPettyCashTransaction`) |
| **Admin** (module 8) | | | The admin only (operators get 403); every settings change is written to `audit_logs` |
| GET | `/api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD` | admin | → `{ orders (staff view + earning), riders, deductions (+ type), summary }` (`getReportData`). `summary` (only with from/to) is computed in SQL from the orders placed in the range: `totals` (orders, delivered, cancelled, sales, delivery_fees, fee_share, rider_fees, sonic_income), `perRestaurant`, `topItems` (top 8), `riders` (delivered, gross_pay, avg_minutes, rating), `payments` (every method). 400 `invalid_date` |
| GET | `/api/admin/settings` | admin | → `{ barangays, tiers (active), deductionTypes, rates (+ created_by_name, state: upcoming|active|superseded) }` (`getSettingsData`) |
| POST / PUT | `/api/admin/barangays`, `/api/admin/barangays/:id` | admin | `{ barangay_name, city_municipality, delivery_fee, is_active }` → `{ barangay }`; 400 `invalid`, 409 `duplicate` (`saveBarangay`) |
| PUT | `/api/admin/gas-tiers` | admin | `{ tiers: [{ min_delivery_fee, max_delivery_fee (null = no limit), allowance_amount }] }` → `{ ok }`; all replaced in one transaction, old ones kept inactive; 400 `invalid_tiers` with the problem as message (`saveGasTiers`) |
| POST / PUT | `/api/admin/deduction-types`, `/api/admin/deduction-types/:id` | admin | `{ name, amount, frequency, is_rider_savings, is_active }` → `{ deductionType }`; 400 `invalid`, 409 `duplicate` (`saveDeductionType`) |
| POST | `/api/admin/rate-settings` | admin | `{ extra_store_fee, rider_share_pct, effective_from: 'YYYY-MM-DDTHH:MM' }` → `{ rate }` (always a new row; the audit keeps the previous rate as old value); 400 `invalid` (`addRateSetting`) |
| GET | `/api/admin/savings` | admin | → `[{ user, profile, entries (+ shift_date, processed_by_name), lastShift }]` (`getSavingsOverview`) |
| POST | `/api/admin/savings/:riderId/withdrawals` | admin | `{ amount, note }` → `{ entry }` (the audit keeps the balance before and after); 400 `invalid_amount`, `note_required`; 409 `not_enough` (`recordSavingsWithdrawal`) |
| **Notifications** | | | Every role; own notifications only, someone else's → 404 `not_found` |
| GET | `/api/notifications?unread=true` | logged in | → my newest 50: `[{ notification_id, order_id, order_number, type, message, is_read, created_at, read_at, link }]`; `link` is the page to open for my role (calculated); `unread` is optional; 400 `invalid` |
| GET | `/api/notifications/unread-count` | logged in | → `{ count }` |
| PUT | `/api/notifications/:id/read` | logged in | → `{ ok }`; repeating it keeps the first `read_at` |
| PUT | `/api/notifications/read-all` | logged in | → `{ ok, updated }` |
| POST | `/api/notifications/reminders/:key/ignore` | logged in | "Not now" → `{ ok }`. Only the customer's `rate_order` (`ignorable: true`); others 400 `not_ignorable` |
| GET | `/api/notifications/reminders` | logged in | → `[{ key, level: warning\|urgent, message, count, link }]` for my role, calculated (see below) |
| GET | `/api/notifications/summary` | logged in | → `{ unread, latest_id, reminders, order_counts }` in one request: the bell polls this every 15 s. `order_counts` = `{ total, needs_action }` for the menu badges: staff = orders not delivered/cancelled (needs_action = pending), rider = my current assignments (needs_action = not answered yet), customer = `null` |
| **Online payments** (module 10) | | | Off (503 `payments_unavailable`) while the PayMongo keys are empty; COD is not affected |
| GET | `/api/payments/methods` | public | → `{ methods }`: what checkout offers now: `['cod']`, plus `ONLINE_PAYMENT_METHODS` (default `gcash`, `qr_ph`) when both PayMongo keys are set (`getPaymentMethods`) |
| POST | `/api/payments/orders/:id/checkout` | customer | → `{ checkout_url }` (PayMongo page for my unpaid gcash/maya/qr_ph/card order; an open session is reused). 404 `not_found`; 409 `not_online`, `already_paid`, `not_payable`; 502 `payment_provider_error` |
| POST | `/api/payments/orders/:id/check` | customer | → `{ payment_status }`: "is my order paid?" Asks PayMongo about the open payment page (never opens a new one) and marks it paid if so. The order page asks once when it opens, and up to 6 times after PayMongo sends the customer back (`?payment=done`), so "Pay now" only shows for a really unpaid order. 404 `not_found`, 409 `not_online` (`checkOnlinePayment`) |
| POST | `/api/payments/webhook` | PayMongo (signed) | PayMongo event → `{ ok }`; 401 `invalid_signature`. Raw event stored once; `checkout_session.payment.paid` marks the payment paid; `payment.refund.updated` finishes (or fails) a refund sent from the Refunds page |

## Folder structure

```
backend/
  db/schema.sql
  db/start-data.js  the blank start (real starting data)
  scripts/        reset.js, seed-start.js, seed.js (demo), test.js, run-sql.js
  src/
    index.js      starts the server
    app.js        builds the Express app and mounts each module's router
    config.js     reads .env
    db.js         connection pool, query(), withTransaction()
    middleware/   auth.js (requireAuth, requireRole), errors.js
    utils/        validate.js, audit.js, notify.js (in-app notifications), calc.js (copy of frontend/src/shared/utils/calc.js)
    modules/
      auth/       auth.routes.js
      catalog/    catalog.routes.js
      addresses/  addresses.routes.js
      orders/     orders.routes.js, orders.service.js (order details queries, checkout transaction)
      dispatch/   dispatch.routes.js (operator: live orders, status, reject, assign rider, riders overview)
      rider/      rider.routes.js, rider.service.js (shifts, deductions, pay snapshots, shift view)
      management/ restaurants.routes.js, menus.routes.js, users.routes.js (operator management)
      settlements/ settlements.routes.js (end-of-shift settlement, petty cash)
      admin/      admin.routes.js (reports, settings, rider savings), reports.service.js (report totals in SQL)
      notifications/ notifications.routes.js (my notifications: list, unread count, mark as read, summary),
                     reminders.js (calculated reminders and notification links)
      payments/   payments.routes.js, payments.service.js, paymongo.js (the only file that knows PayMongo's format)
      uploads/    uploads.routes.js, storage.js (local or Google Cloud Storage)
  test/           helpers.js (starts the API for tests), <module>.test.js
```

## Security rules followed everywhere

- Values always go in as query parameters (`$1, $2`), never pasted into SQL (prevents SQL injection).
- The user id comes from the login token, never from the request, so a customer can't read another
  customer's data by changing an id.
- The account is re-checked on every request, so suspending a user locks them out right away.
- `password_hash` is never sent to the browser. Login gives the same error for "no such email" and
  "wrong password".
- Saves that touch several tables run in one transaction (all or nothing).
- Users, restaurants and menu items are never hard-deleted (soft delete via status / `is_active`).

## "To buy" and "to pickup" stores

Each restaurant has a fixed type, set on the operator Restaurants page, and every order copies it at checkout.
If any store in an order is to pickup, the whole order is handled as to pickup (calculated, not stored).

- **To buy:** the rider orders and pays at the store with petty cash. After the operator confirms the order (the check
  for fake orders stays), the API gives it to a rider automatically (`src/modules/dispatch/autoAssign.js`): among
  active riders on an open shift who are available and have no unanswered dispatch, the one with the fewest deliveries
  this shift; on a tie, the one free the longest. `FOR UPDATE SKIP LOCKED` makes sure two operators confirming at the
  same moment never get the same rider. If nobody is free, the order shows "Waiting for rider" and goes to the next
  rider who becomes free (shift start, set to available, a delivery done, an order cancelled). A rider who rejects it
  never gets it back. The operator can still assign or reassign by hand.
- **To pickup:** the operator sends the order to the store by Messenger, marks it as sent, then follows the normal
  steps (preparing → ready for pickup → assign a rider). Mixed orders are handled the same way; the rider still buys
  at the to-buy store.

**Why Messenger is not connected through Meta's API:** Meta's Send API only lets a Facebook Page reply within 24 hours
after the store has messaged the Page first, it needs a Page access token and Meta app review, and many Sipocot stores
use personal accounts, not Pages. So the system does the parts it can: it writes the message for each store (only that
store's items, no customer phone or address), opens the store's Messenger chat (`messenger_link`), and records who sent
it and when.

## Notifications (in-app only)

No push notifications, email or SMS. Two kinds of alerts:

**Event notifications** ("something happened") are rows in `notifications`, saved by `utils/notify.js` **in the same
transaction** as the change, so a change that fails or rolls back never leaves a notification behind. "Staff" means every
active operator and the admin (`notifyStaff`), except the staff member who did the action (they already know).
Opening an order (customer, staff or rider details page) marks my notifications about it as read.

| # | Event | Who is told | Example |
|---|---|---|---|
| 1 | Checkout | Staff | New order SSD-20261205-1001 from Maria – ₱385.00, COD, 2 stores |
| 2 | Online payment received | Customer + staff | SSD-… was paid by GCash. You can confirm it now. (after a cancel: "… a refund is needed") |
| 3 | Customer cancels | Staff | SSD-… was cancelled by the customer. |
| 4 | Staff move the order on | Customer | SSD-…: The store confirmed your order. |
| 5 | Staff reject | Customer, the rider, and a refund line if one was created | SSD-…: Your payment of ₱385.00 will be refunded. |
| 6 | Rider gets a dispatch / accepts it | Rider (dispatch); customer **on accept** | SSD-…: Your rider is Juan (Motorcycle, ABC 123). |
| 7 | Rider reassigned away | The old rider | SSD-… was moved to another rider. |
| 8 | Rider accepts | Staff | Juan accepted SSD-… |
| 9 | Rider rejects | Staff | Juan rejected SSD-… – auto-assigned to Pedro. / – waiting for a free rider. / – assign another rider. |
| 10 | Picked up / on the way / delivered | Customer; staff on delivered | SSD-… was delivered by Juan. |
| 11 | Delivered | Customer (second message) | SSD-…: Enjoy! Rate your order and rider. |
| 12 | Review of 2★ or less | Staff | New 2★ review for Jollibee on SSD-… |
| 13 | Shift start / end | Staff | Juan Dela Cruz started a shift. / … ended a shift – ready to settle. |
| 14 | Petty cash entry | Rider | Sonic issued ₱500.00 petty cash. / GCash top-up of ₱200.00 received (ref …). |
| 15 | Shift settled | Rider | Your shift on Dec 5 was settled: you remitted ₱120.00. / Sonic paid you ₱80.00 by GCash. |
| 16 | Savings withdrawal | Rider | ₱300.00 was withdrawn from your savings. Balance ₱150.00. |
| 17 | Rider application | Staff | New rider application: Juan Dela Cruz. |
| 18 | Operator application | Admin only | New operator application: Ana Reyes. |
| 19 | Account approved / active again | That user | Welcome! Your account was approved. |
| 20 | New rate settings | Every active rider | New rates from Dec 10: rider share 70%, extra store ₱10.00. |
| 21 | To-buy order, no free rider (at confirm) | Staff | SSD-… is waiting for a free rider. |
| 22 | To-pickup order confirmed | Staff | Send SSD-… to Golden Roast Express on Messenger. |
| 23 | Customer: "not received yet" | The delivering rider + staff | SSD-…: The customer says they have NOT received it yet. If "Delivered" was a mistake, undo it. |
| 24 | Customer: received | The delivering rider | SSD-…: The customer confirmed they received it. |
| 25 | Undo of a step | Customer (the status again); staff when the rider undoes delivered; the rider when staff undo it | SSD-…: staff undid "Delivered". It is your delivery again (on the way). |
| 26 | Older order to an unlisted barangay / its fee set | Staff (new order: set the fee) / the customer | SSD-…: Delivery fee to Tara: ₱60.00. New total ₱245.00. |
| 27 | An operator / a rider deleted their own account | The admin (operator) / operators and the admin (rider) | Rider Juan Dela Cruz deleted their account. You can reactivate it in Users > Riders. |
| 28 | A customer saved a place not on the list / is ready to order there / staff set its fee (Live orders card, or by confirming an older order there) | Staff / staff / the customers waiting there (+ the other staff) | Maria saved an address in Bulan, Sipocot, which is not on the list: set its delivery fee in Live orders. / Maria is waiting to order (3 items, ₱385.00) to Bulan, Sipocot: set the delivery fee in Live orders. / Sonic set the delivery fee to Bulan, Sipocot: ₱80.00. You can order to your address now. |
| 29 | Item not available: reported / decided / available after all | The customer + staff + the order's rider (never the one who did it) | SSD-…: Kusina ni Aling Rosa doesn't have Tapsilog ×2 right now. Open your order to choose: continue without it, pick something else, or cancel. / SSD-…: the customer chose to replace Tapsilog ×2 with Tocilog ×2. New total ₱384.00. / SSD-…: Sonic updated your order: continue without Tapsilog ×2. New total ₱214.00. |
| 30 | Refund: sent back / ready to claim (QR Ph) / PayMongo failed | The customer / the customer / staff (not the one who sent it) | SSD-…: Your refund of ₱345.00 was sent back to your GCash. / SSD-…: Your refund of ₱345.00 is ready. Open your order and tap "Claim your refund" within 3 days. / SSD-…: PayMongo could not refund ₱345.00. Try again, or refund it by hand on the Refunds page. |

The customer hears about the rider on **accept**, not on assignment, so a dispatch that is rejected (or auto-assigned to
someone else) never tells the customer a wrong name. A rider account created by staff gets no notification (the staff
member already knows, and the rider can't log in to read it yet).

**Reminders** ("something is still waiting too long") are **calculated, never saved**: `modules/notifications/reminders.js`
runs a few queries every time the bell asks (`/summary`). They disappear by themselves once the problem is fixed, and need
no scheduler or cron job: Cloud Run may put the server to sleep, so a timer inside the server would not run reliably. This
follows our rule "store facts, calculate everything else". The limits are constants at the top of `reminders.js`.

| Who | Reminder |
|---|---|
| Staff | COD orders pending over 5 min (urgent after 10) · paid online orders still pending · confirmed orders with no rider over 5 min · dispatches not answered for 3 min · to-pickup orders not sent to the store · closed shifts not settled · applications nobody acted on (operator applications: admin only) · refunds to pay back · places waiting for a delivery fee · an item the store didn't have, the customer hasn't chosen for 5 min ("call and choose for them", urgent) |
| Rider | a dispatch to answer · an accepted delivery not moved for 20 min · shift open but set to offline · still on shift after 8:30 PM: "Remember to end your shift and return the petty cash" |
| Customer | an online order not paid yet ("Pay now") · the newest delivered order of the last 3 days not rated yet ("Not now" hides it: audit `skip_rating`, orders delivered before that tap are not reminded again) |

The frontend polls `GET /api/notifications/summary` every 15 seconds while the tab is visible (one request per poll), and
shows a toast, a short sound and a vibration (riders: new delivery, staff: new order) when `latest_id` grows.

A database that already has data gets the new notification types with `npm run db:migrate:notifications`.

## Online payments (PayMongo)

Customers can pay with **GCash** and **QR Ph** (decision Dec 14, 2026); COD is always offered. Checkout shows the online
methods only when **both** keys below are set (`GET /api/payments/methods`); without them it shows COD only and the API
refuses an online order (409 `payment_method_unavailable`), so no order is left unpaid.
`ONLINE_PAYMENT_METHODS` (default `gcash,qr_ph`) chooses the methods: add `maya` and/or `card` to offer them too (each
must also be switched on in the PayMongo dashboard). No code change needed.

Two values go in `backend/.env` (never commit them); restart the backend afterwards:

| Variable | Where to get it (Dashboard in **Test mode**) |
|---|---|
| `PAYMONGO_SECRET_KEY` | Settings > Product Settings > Developers: the **secret** test key `sk_test_...` |
| `PAYMONGO_WEBHOOK_SECRET` | Developers > Webhooks > Add Endpoint: `whsk_...`, shown after saving |

The public key (`pk_test_...`) is not used, because customers pay on PayMongo's own page.

Test the webhook locally. PayMongo needs a public HTTPS address, so use a tunnel to your computer:
1. Start the backend, then in another window: `cloudflared tunnel --url http://localhost:4000`
   (or `ngrok http 4000`). Copy the `https://...` address.
2. Add an endpoint in the Dashboard: `https://<address>/api/payments/webhook`, event `checkout_session.payment.paid`.
3. Put its `whsk_...` secret in `.env` and restart the backend.
4. Place an online order on the site (it opens the PayMongo page) and pay with a test method: card
   `4343434343434345` (any future date, any CVC), or choose **Authorize** for GCash/Maya. For QR Ph use the test
   page; never pay the QR with a real account.
5. Check `payments` (paid) and `payment_webhook_events` (one row, `processed_at` filled). Resend the event from the
   Dashboard: nothing may change.

Without a tunnel you can still test paying (both keys must be in `.env` for checkout to show GCash / QR Ph; the webhook
secret may be the live site's): after paying, press **Pay now** on the order once more. The API then asks PayMongo, sees
the payment and marks the order paid.

A free tunnel gets a new address each time, so update the endpoint's URL when you restart it. Stop the tunnel when done:
while it runs, your whole API is public.

## Deployment to Google Cloud

**Nothing here has been run yet.** Every command has a number, so each can be approved on its own. Run them in
**PowerShell**, in order, in one window (the variables in D0 are lost when it closes).

```
Browser ──> Firebase Hosting (the React pages)
   └──────> Cloud Run (the API) ──> Cloud SQL (PostgreSQL)
                                └─> Cloud Storage (photos) ──> read directly by the browser
            Secret Manager gives Cloud Run the database URL, JWT secret and PayMongo keys
```

### What costs money

Prices change: check the [calculator](https://cloud.google.com/products/calculator) first. Billing must be on for this setup.
New customers may get a free trial credit (the billing page shows yours).

| Service | Costs | Free part |
|---|---|---|
| **Cloud SQL** `db-f1-micro` | 💰 **The main cost. Charged every second it runs, even with no visitors.** Roughly US$10–15 a month with disk and IP (estimate; about $8 for the machine alone in the US) | None |
| Cloud SQL disk (10 GB) and public IP | 💰 Disk is charged **even while stopped**, and a stopped instance's IP may be too | None |
| Cloud Run | 💰 Only above the free part (`min-instances 0`, so it sleeps when unused) | In Singapore, per month: 2M requests, 128,571 vCPU-seconds, 257,142 GiB-seconds |
| Cloud Build | 💰 Above the free part (one build per deploy) | Daily free minutes (Firebase lists 120) |
| Artifact Registry (API images) | 💰 Above the free part. Every deploy adds an image | 0.5 GB |
| Cloud Storage (photos) | 💰 Cents. Storage, requests and downloads | The always-free 5 GB is for US regions only, **not** Singapore |
| Secret Manager | 💰 Cents above its free part (this guide makes at most 4 secrets) | Check the pricing page |
| Firebase Hosting | 💰 Above the free part | 10 GB stored, 360 MB downloaded per day |
| IAM, service accounts, enabling APIs | Free | |

**Do first, in the Console:** Billing → Budgets & alerts → a US$5 budget with alerts at 50/90/100%.
A budget only sends e-mail. It does **not** stop the charges.

### Settings used

| Setting | Value | Why |
|---|---|---|
| Region | `asia-southeast1` (Singapore) | Near the Philippines. Cloud SQL's region can't be changed later |
| Cloud SQL | PostgreSQL 16, `--edition=ENTERPRISE`, `db-f1-micro`, zonal, 10 GB SSD, no auto-increase, no backups | Cheapest. `ENTERPRISE` must be given: for version 16 the default is the expensive Enterprise Plus. No backups because demo data can be reseeded; **turn them on for real data**. Google says this size is for testing only (no SLA) |
| Cloud SQL network | Public IP, no authorized networks | Only reachable through Google's authenticated connection |
| Cloud Run | 512 MiB, 1 CPU, min 0, max 2 instances | Each instance opens up to 10 database connections, and this small database allows few |
| Cloud Run access | `--allow-unauthenticated` | The website and PayMongo must reach it. Our own JWT login protects the routes |
| Cloud Run identity | `sonic-api` service account | Only what it needs: use Cloud SQL, read its secrets, add photos |
| Bucket | Uniform access, anyone can read a photo but **not list** them | Photos are shown to everyone |

Environment variables of the API:

| Variable | Value | Kind |
|---|---|---|
| `DATABASE_URL` | `postgresql://sonic:<password>@/sonic?host=/cloudsql/<connection name>` | Secret |
| `JWT_SECRET` | new random text (not the local one) | Secret |
| `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET` | from PayMongo (optional; without them COD works) | Secret |
| `JWT_EXPIRES_IN` | `7d` | Plain |
| `CORS_ORIGIN` | `https://<project>.web.app,https://<project>.firebaseapp.com` | Plain |
| `FRONTEND_URL` | `https://<project>.web.app` | Plain |
| `UPLOAD_DRIVER` | `gcs` | Plain |
| `GCS_BUCKET` | the bucket's name | Plain |
| `PORT` | **do not set**: Cloud Run sets it | |
| `PUBLIC_URL` | not needed with `gcs` | |

The frontend has one: `VITE_API_URL`. It is built **into** the files, so rebuild after changing it, and never put a secret in it.

### D0. Prepare (free)

Install the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), then create a project in the Console and link billing.
Choose the project id carefully: it becomes the site's address, and hosting links use it.

```powershell
$PROJECT = "your-project-id"
$REGION  = "asia-southeast1"
$BUCKET  = "$PROJECT-photos"
$SA      = "sonic-api@$PROJECT.iam.gserviceaccount.com"
cd "<the repo folder>"
```

| # | Command | Cost |
|---|---|---|
| D0.1 | `gcloud auth login` | Free |
| D0.2 | `gcloud config set project $PROJECT` | Free |
| D0.3 | `gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com storage.googleapis.com` | Free (using them is what costs) |
| D0.4 | `gcloud iam service-accounts create sonic-api --display-name="Sonic API"` | Free |
| D0.5 | `gcloud projects add-iam-policy-binding $PROJECT --member="serviceAccount:$SA" --role="roles/cloudsql.client"` | Free |
| D0.6 | `$NUM = gcloud projects describe $PROJECT --format="value(projectNumber)"` | Free |
| D0.7 | `gcloud projects add-iam-policy-binding $PROJECT --member="serviceAccount:$NUM-compute@developer.gserviceaccount.com" --role="roles/run.builder"` (lets Cloud Build build the API) | Free |

### D1. Files to create first

`backend/.gcloudignore`. **Required:** without it the deploy would upload `backend/.env` with your keys.

```
.env
.env.*
node_modules/
uploads/
test/
cloudrun-env.yaml
backups/
db/menus/
```

`backend/cloudrun-env.yaml` (plain settings only, no secrets):

```yaml
JWT_EXPIRES_IN: "7d"
CORS_ORIGIN: "https://your-project-id.web.app,https://your-project-id.firebaseapp.com"
FRONTEND_URL: "https://your-project-id.web.app"
UPLOAD_DRIVER: "gcs"
GCS_BUCKET: "your-project-id-photos"
```

`frontend/firebase.json` (every path opens index.html, so refreshing `/customer/orders` works):

```json
{
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  }
}
```

No Dockerfile is needed: Google detects Node and runs `npm start`.

### D2. Database: Cloud SQL

```powershell
$DBPASS = node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"   # hex: safe inside a URL
$ROOTPASS = node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

| # | Command | Cost |
|---|---|---|
| D2.1 | `gcloud sql instances create sonic-db --database-version=POSTGRES_16 --edition=ENTERPRISE --tier=db-f1-micro --region=$REGION --availability-type=zonal --storage-type=SSD --storage-size=10 --no-storage-auto-increase --no-backup --root-password=$ROOTPASS` | 💰 **Charges start now** |
| D2.2 | `gcloud sql databases create sonic --instance=sonic-db` | Included |
| D2.3 | `gcloud sql users create sonic --instance=sonic-db --password=$DBPASS` | Included |
| D2.4 | `$CONN = gcloud sql instances describe sonic-db --format="value(connectionName)"` | Free |

Load the tables and the **blank start** from your computer, through the encrypted
[Cloud SQL Auth Proxy](https://docs.cloud.google.com/sql/docs/postgres/connect-auth-proxy)
(download it and rename it to `cloud-sql-proxy.exe`). Port 5433, because your own PostgreSQL uses 5432.

| # | Command | Cost |
|---|---|---|
| D2.5 | `gcloud auth application-default login` | Free |
| D2.6 | In a **second** window: `.\cloud-sql-proxy.exe --port 5433 <the value of $CONN>` (leave it open) | Free |
| D2.7 | `cd backend; $env:DATABASE_URL = "postgresql://sonic:$($DBPASS)@127.0.0.1:5433/sonic"; $env:ADMIN_PASSWORD = Read-Host "Admin password (8+ characters)"; npm run db:reset; Remove-Item Env:DATABASE_URL, Env:ADMIN_PASSWORD; cd ..` | Included |

⚠️ D2.7 **erases** the database that `DATABASE_URL` points to. Check the `5433` before pressing Enter. Once the site holds
real data the safety check stops a second run; never add `--force` there.

⚠️ **Always set `ADMIN_PASSWORD` in D2.7.** Through the proxy the address is `127.0.0.1`, which looks local to the seed
script, so without it the admin of the live site would get `sonic1234`. After the first login, change the admin password
again in the app (**Change password**, key icon in the top bar), so it isn't the one typed in a terminal.

⛔ **Never run `npm run db:reset:demo` or `npm test` against Cloud SQL.** The demo puts accounts with the public password
`sonic1234` on the live site, and the tests erase the database they run on. Both are for your own computer only. If it says `must be owner of schema public`, stop: the `sonic` user's rights need fixing first.

The blank start has only the admin. Create the operators and riders in the app and let customers sign up, as in
"First-time setup" in the root `README.md`. Before sharing the link, do D6.

### D3. Secrets: Secret Manager

Written through a temporary file, because PowerShell's pipe adds a line break that would break the secret.

```powershell
function Add-Secret($name, $value) {
  $file = New-TemporaryFile
  [IO.File]::WriteAllText($file, $value)
  gcloud secrets create $name --replication-policy=automatic --data-file="$file"
  Remove-Item $file
  gcloud secrets add-iam-policy-binding $name --member="serviceAccount:$SA" --role="roles/secretmanager.secretAccessor"
}
```

| # | Command | Cost |
|---|---|---|
| D3.1 | `Add-Secret "sonic-database-url" "postgresql://sonic:$($DBPASS)@/sonic?host=/cloudsql/$CONN"` | 💰 Cents above the free part |
| D3.2 | `Add-Secret "sonic-jwt-secret" (node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")` | 💰 Same |
| D3.3 | Optional: `Add-Secret "sonic-paymongo-key" "sk_test_..."` | 💰 Same |
| D3.4 | Optional, after D7: `Add-Secret "sonic-paymongo-webhook" "whsk_..."` | 💰 Same |

### D4. Photos: Cloud Storage

| # | Command | Cost |
|---|---|---|
| D4.1 | `gcloud storage buckets create "gs://$BUCKET" --location=$REGION --uniform-bucket-level-access --no-public-access-prevention` | 💰 Cents, by use |
| D4.2 | `gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member=allUsers --role=roles/storage.legacyObjectReader` (**makes the photos public**) | 💰 Downloads |
| D4.3 | `gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectCreator` (the API may add photos, not change or delete them) | Free |

### D5. API (Cloud Run) and website (Firebase Hosting)

| # | Command | Cost |
|---|---|---|
| D5.1 | `gcloud run deploy sonic-api --source backend --region=$REGION --service-account=$SA --allow-unauthenticated --add-cloudsql-instances=$CONN --env-vars-file=backend/cloudrun-env.yaml --update-secrets="DATABASE_URL=sonic-database-url:1,JWT_SECRET=sonic-jwt-secret:1" --memory=512Mi --cpu=1 --min-instances=0 --max-instances=2` | 💰 Build, image and use (mostly free) |
| D5.2 | `$API = gcloud run services describe sonic-api --region=$REGION --format="value(status.url)"` | Free |
| D5.3 | `Invoke-RestMethod "$API/api/restaurants"` → the restaurants (proves API + database) | Free |
| D5.4 | `npm install -g firebase-tools` | Free |
| D5.5 | `firebase login` | Free |
| D5.6 | `firebase projects:addfirebase $PROJECT` (or do it in the Firebase Console) | Free |
| D5.7 | `cd frontend; "VITE_API_URL=$API/api" \| Out-File .env.production -Encoding ascii; npm ci; npm run build` | Free |
| D5.8 | `firebase deploy --only hosting --project $PROJECT` | 💰 Above the free part |

(In D5.7 type a plain `|`; the backslash is only for this table.) Then open `https://<project>.web.app`.

### D6. Before sharing the link

1. Log in at `/admin/login` as `admin@sonic.ph` with the `ADMIN_PASSWORD` from D2.7 and change it at once: **Change password**
   (key icon in the top bar). Then create the real accounts (First-time setup in the root `README.md`); each person
   changes their own password the same way (customers: Profile → Change password).
2. Check: log in as each role, refresh on an inner page, place and cancel a COD order.
3. Photos have no button in the pages yet, so test with the API: `curl.exe -H "Authorization: Bearer <operator token>" -F "photo=@C:\path\photo.jpg" "$API/api/uploads/restaurants"`, then open the returned URL.

### D7. PayMongo (optional)

Use **test** keys. In the PayMongo Dashboard add the endpoint `<API>/api/payments/webhook` with the event
`checkout_session.payment.paid` (no tunnel needed now). Save the keys with D3.3 and D3.4, then:

| # | Command | Cost |
|---|---|---|
| D7.1 | `gcloud run services update sonic-api --region=$REGION --update-secrets="PAYMONGO_SECRET_KEY=sonic-paymongo-key:1,PAYMONGO_WEBHOOK_SECRET=sonic-paymongo-webhook:1"` | Free |

Known limit: closing the PayMongo page of a cancelled order happens after the answer is sent, when Cloud Run may pause the
CPU, so it can be late. If the customer pays meanwhile, a pending refund is recorded.

### Later: update, look for problems, save money, remove

| # | Command | Cost |
|---|---|---|
| Update the API | D5.1 again | 💰 Adds an image |
| Update the website | D5.7 (without `npm ci`) + D5.8 | Free part |
| Change a secret | `gcloud secrets versions add <name> --data-file=<file>`, then `gcloud run services update ... --update-secrets="NAME=<name>:2"` | Cents |
| Read the API's errors | `gcloud run services logs read sonic-api --region=$REGION --limit=50` | Free |
| **Stop the database** | `gcloud sql instances patch sonic-db --activation-policy=NEVER` | Stops the machine's cost; disk (and possibly IP) still cost. The site stops working |
| Start it again | `gcloud sql instances patch sonic-db --activation-policy=ALWAYS` | 💰 |
| Back up by hand | `gcloud sql backups create --instance=sonic-db` | 💰 Backup storage |

Remove everything after the defense. ⚠️ **These can't be undone:**

| # | Command |
|---|---|
| R1 | `gcloud sql instances delete sonic-db` (ends the main cost; all data is lost) |
| R2 | `gcloud run services delete sonic-api --region=$REGION` |
| R3 | `gcloud storage rm --recursive "gs://$BUCKET"` |
| R4 | `gcloud artifacts repositories delete cloud-run-source-deploy --location=$REGION` |
| R5 | `gcloud secrets delete <name>` for each secret |
| R6 | `firebase hosting:disable --project $PROJECT` |
| All of it | `gcloud projects delete $PROJECT` |
