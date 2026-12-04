# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Super Sonic Delivery

Two apps in one repo (no npm workspaces). Read the guide for the folder you are working in:
- `frontend/CLAUDE.md` – React app: design rules, folder structure, business rules shown in the UI.
- `backend/CLAUDE.md` – Express + PostgreSQL API: `frontend/src/mock/mock.js` is the spec, coding and security rules, team decisions.

Shared references: `frontend/DESIGN.md` (design system), `backend/db/schema.sql` (database, ERD v8;
changes in `docs/erd/ERD-v8-changes.md`),
`backend/README.md` (setup, API table, PayMongo, Google Cloud deployment), `docs/demo-script.md`,
`docs/erd/SonicDelivery_ERD_v6_MySQL.sql` (original export, reference only).

## Commands
From the repo root:
```
npm run install:all     # installs frontend/ and backend/
npm run dev:frontend    # Vite, http://localhost:5173
npm run dev:backend     # Express, http://localhost:4000 (needs PostgreSQL + backend/.env, copy backend/.env.example)
npm run build           # frontend production build
npm test                # backend tests
```
Inside `backend/`:
```
npm run db:reset                                            # schema.sql + full demo seed (erases the database in DATABASE_URL)
npm run db:reset:clean                                      # schema.sql + clean start: admin, 1 restaurant + menu, settings only
node --env-file-if-exists=.env --test test/orders.test.js   # one test file
node --env-file-if-exists=.env --test --test-name-pattern="cancel" test/orders.test.js   # matching tests only
```
Inside `frontend/`: `npm run lint` (oxlint). There are no frontend tests.

Tests use `node:test`, start the real app on a free port (`test/helpers.js`) and hit a real, seeded database,
so run `npm run db:reset` first (the `:clean` seed lacks the demo accounts the tests log in as); files run one at a
time (`--test-concurrency=1`). Seeded demo orders/shifts are dated "today", so reset again on a new day. All demo
accounts use the password `sonic1234`. Node 20.6+ is required (`--env-file-if-exists`). The API's CORS allows only
`CORS_ORIGIN` (default `http://localhost:5173`), so if Vite falls back to 5174 the frontend can't reach it.

## How the pieces fit
- `frontend/src/mock/mock.js` has three jobs: it is the **API spec** (one exported function = one endpoint:
  response shape, error codes, rules), the **demo data**, and the **seed source** – `backend/scripts/seed.js`
  loads it (with `TZ=Asia/Manila`) and inserts its tables. Changing mock data changes the seeded database.
- Pages no longer call the mock. They import from `@api` (`frontend/src/api/index.js`), which keeps the mock's
  function names and return shapes but drops the acting user's id (the API takes it from the JWT).
  `api/client.js` adds the Bearer token from `sessionStorage` and returns `{ error, message }` instead of throwing.
  When adding an endpoint: mock function → backend route + test → matching function in `api/index.js`.
- `calc.js` exists twice with the same function names: `frontend/src/shared/utils/calc.js` and
  `backend/src/utils/calc.js`. Change both together. Totals/earnings/balances are computed, never stored.
- Backend: `src/app.js` mounts one router per `src/modules/<name>/`; auth via `middleware/auth.js`
  (`requireAuth`, `requireRole`), errors via `middleware/errors.js`, audit/notification helpers in `src/utils/`.
- Payments: PayMongo checkout redirect + signed webhook (`modules/payments`); online orders can be confirmed
  only after payment. Photos (`modules/uploads`): `UPLOAD_DRIVER=local` (default) saves to `backend/uploads/` and serves
  them at `/uploads/...`; `UPLOAD_DRIVER=gcs` uses Google Cloud Storage (`GCS_BUCKET`) when deployed. The page uploads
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

## Ground rules
Explain decisions in beginner-friendly language (student capstone, defended in a presentation).
Don't commit `.env` files or keys. Don't push unless asked.
