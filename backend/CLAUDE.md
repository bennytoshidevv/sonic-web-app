# Super Sonic Delivery – Backend

Express 5 + PostgreSQL API for the React frontend in `../frontend`. Student capstone: keep code simple,
explain the "why" in comments, and ask before inventing requirements.
Commands: `npm run dev` (http://localhost:4000), `npm run db:reset` (schema + blank start from `db/start-data.js`),
`npm run db:reset:demo` (schema + demo data from mock.js), `npm test` (own database: `TEST_DATABASE_URL`).
Resets stop when the database has any order or more than one user; `-- --force` erases anyway.

## The spec is `frontend/src/mock/mock.js`
- mock.js is the spec and the demo/test data only. Real starting data (Cloud SQL) is `db/start-data.js`.
- Each exported mock function = one endpoint. Copy its **response shape** (field names, nesting:
  `{ user }`, `{ ok: true }`, orders with `items`, `stores`, `payment`, `history`), its **error codes**
  (`not_allowed`, `reason_required`, `not_assigned`, `not_ready`, `no_open_shift`, `email_taken`, ...)
  and its **business rules** (read the function body). If the mock and these rules disagree, ask.
- Errors are `{ error: '<code>', message }` with a fitting HTTP status (helpers in `middleware/errors.js`).
- The mock takes `user_id` / `customer_id` / `rider_id` / `staff_id` / `admin_id` as arguments.
  The API **never** trusts ids for the acting user: it always uses `req.user` (from the JWT).
- Calculations: `src/utils/calc.js` is a copy of `frontend/src/shared/utils/calc.js` (same names).
  Totals, earnings, balances and average ratings are computed when read, never stored.

## Coding rules
- Express 5 (async errors reach the error handler, no try/catch needed), ES modules, plain JavaScript,
  `pg` with plain SQL. No ORM, no TypeScript, no new frameworks. **Ask before adding an npm package.**
- SQL is always parameterized (`$1, $2`). Prefer one readable query with JOINs; use `json_agg` /
  `json_build_object` for nested lists.
- Writes to more than one table go in `withTransaction`. Lock the changed row with `SELECT ... FOR UPDATE`
  when two people could change it at once (assigning riders, status changes, settlements).
- One folder per module: `src/modules/<name>/<name>.routes.js` (+ `<name>.service.js` only for big logic:
  orders, deliveries, shifts). Mount each router in `src/app.js`.
- Access control on every route (`requireAuth`, `requireRole`; admin passes operator routes).
  Customers see only their own data, riders only their assigned orders. Someone else's order → **404**,
  not 403, so ids can't be probed.
- Soft delete only for users, restaurants, menu categories and menu items (`account_status`, `is_active`).
  Cart items, favorites and default-address flags may be deleted.
- Snapshots: checkout copies item name/price, barangay fee, extra-store fee and address into the order;
  delivery copies gas allowance and rider share % into `delivery_earnings` and deduction amounts into
  `applied_deductions`. Settings changes never change past orders or shifts.
- `audit_logs` (same transaction) for user status changes, restaurant/menu edits (esp. price), barangay fees,
  gas tiers, deduction types, rate settings and savings withdrawals – same actions as the mock's `audit(...)`.
- Every order status change inserts into `order_status_history` (who, when, remarks).
- Notifications: `notify(db, …)` for one user, `notifyStaff(db, …)` for every active operator + admin (minus the actor,
  `adminOnly` for operator applications), always with the transaction client. Every event in README.md's table must keep
  its notification; a new user-facing change gets one too. Reminders are queries in `notifications/reminders.js`, never rows.
- Validate input with `src/utils/validate.js` (add helpers there); bad input → 400 with a clear message.
- Short functions; comments say **why** in plain English.

## Business rules (details in mock.js)
- Order statuses: `pending → confirmed → preparing → ready_for_pickup` (operator/admin), then
  `picked_up → on_the_way → delivered` (the assigned rider, who accepted and has an open shift).
  Customer cancels only while `pending`. Staff may reject/cancel up to `ready_for_pickup`, with a reason;
  cancelling ends the active assignment and frees the rider.
- Store types: `restaurants.fulfillment_type` is `to_buy` (rider orders and pays at the store) or `to_pickup` (operator
  sends the order by Messenger). Checkout copies it into `order_restaurants`; an order is `to_pickup` if any store is
  (`orderTypeSql()`, never stored).
  - To buy: staff only confirm (later steps → 409 `not_allowed`). Confirming auto-assigns a rider in the same transaction
    (`dispatch/autoAssign.js`: available, on shift, no pending dispatch, fewest deliveries this shift, then free the
    longest; `FOR UPDATE SKIP LOCKED`). No free rider → "waiting for rider"; `assignWaitingOrders` runs when a rider
    becomes free (shift start, set available, delivered, staff cancel). A rider reject passes the order on, never back to a
    rider who rejected it. The rider may go confirmed/preparing/ready → `picked_up`.
  - To pickup (and mixed): manual flow. `confirmed → preparing` needs every to-pickup store marked sent
    (409 `not_sent_to_store`); `store-messages` writes the Messenger text (that store's items, no customer phone/address).
- `deliveries`: one per order, own status and timestamps. `delivery_assignments` = rider history; current
  rider = `ended_at IS NULL`. Assign only riders who are active, on an open shift and available.
  Reject ends the row with `end_reason = 'rejected'`; staff can reassign.
- Delivery fee = the customer's barangay fee. First store = primary; each extra store adds
  `rate_settings.extra_store_fee`. Total = items subtotal + barangay fee + extra-store fees.
  Sold-out items and closed/disabled restaurants are rejected again at checkout.
- Current rate = latest `rate_settings` row with `effective_from <= now()`; a future row is "upcoming".
- Rider pay: allowance = gas tier matching the barangay fee only; share = (fee − allowance) × pct;
  gross = allowance + share + all extra-store fees. (₱250 → ₱50 + ₱140 = ₱190, +₱10 per extra store.)
- Deductions: per-delivery on delivered; per-shift when the shift starts. `is_rider_savings` also inserts a
  `rider_savings_entries` deposit.
- One shift per rider per day. COD becomes `paid` when the rider marks the order delivered.
- Settlement per closed shift: COD collected vs. net pay (`settlementAmounts()`); if Sonic owes the rider,
  record `payout_amount` + `payout_method` (cash, or gcash + reference).
- Petty cash = ledger per shift; on hand is calculated. Savings balance = deposits − withdrawals; only the
  admin withdraws, never more than the balance.
- Reviews only for the customer's own delivered orders: one per restaurant per order + one rider review, 1–5.

## Workflow
- One module at a time: routes → `test/<module>.test.js` (happy path, wrong role, someone else's data,
  each error code) → `npm test` → update the API table in `README.md` → add the matching
  function in `frontend/src/api/index.js` if a page needs it → wait for OK.
- Run one test file: `npm test -- test/<module>.test.js` (plain `node --test` is refused: it would use the working DB).
- Never commit or push straight to `main`: it is the live site (a merge deploys the API on Render, the website on Vercel).
  Every change: a branch from `main` (`fix-<what>`) → `npm test` → pull request → merge (README "Making changes after
  the site is live"). Don't push unless asked.
- A change that needs a new `db/migrations/*.sql`: say so first. It runs on Supabase (back up first) **before** the merge.
- Ask before changing `db/schema.sql`; if approved, keep `scripts/seed.js` and `scripts/seed-start.js` working and say what to update
  in the dbdiagram.io ERD. Never commit `.env` or keys.

## Decisions (made by the team – don't re-ask)
- Notifications (Dec 5, 2026): in-app only (no push/email/SMS). Events saved in the same transaction; reminders calculated
  (no cron: Cloud Run may sleep). The customer learns the rider's name on accept, not on assignment. Low reviews = 2★ or less.
- Rejecting an online-paid order creates a `refunds` row with status `pending`. Actual PayMongo refunds only if time allows.
- Rejected rider/operator applications stay `inactive`; no new account status.
- An online order (gcash, maya, qr_ph, card) can be confirmed only after it is paid (409 `payment_required`). It can still be rejected.
- Operator "Delivered today" filter = today only.
- Done: modules 1–8, connecting the frontend, PayMongo (module 10: checkout session + signed webhook), the
  notifications (events, reminders, bell and page), and the Google Cloud deployment guide (`README.md`).
- Module 1: keep the mock's response shape, plus extra fields `average_rating` (SQL, 1 decimal, null if no reviews) and
  `review_count` on restaurants. Catalog reads are public; favorites need a customer login. Menu and reviews of a missing
  or disabled restaurant answer 404.
- The cart stays in the frontend (`CartContext`); checkout sends item ids and quantities. Ask before using `cart_items`.
- To buy / to pickup (Dec 4, 2026): decisions in `../docs/Decision To buy and To pickup stores.md`. Messenger is sent by
  hand (no Meta Send API: 24-hour reply window, Page token + app review, stores use personal accounts). Auto-assigned rows
  use the confirming operator as `assigned_by`; the history remark "Rider auto-assigned: <name>" has `changed_by` null.
