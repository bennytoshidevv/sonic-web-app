# Super Sonic Delivery

Capstone web app for Sonic, a local food delivery company in Sipocot, Philippines.
Sonic has no kitchen: it delivers orders from many partner restaurants, and riders buy the food at the stores.

Stack: PERN – PostgreSQL, Express, React (Vite + Tailwind CSS v4), Node.

| Folder | What it is |
|---|---|
| `frontend/` | The React app for customers, riders, operators and the admin. See `frontend/README.md` for links and demo accounts. |
| `backend/` | The Express + PostgreSQL API. See `backend/README.md` for setup and the API list. |
| `docs/erd/` | The original ERD export (v6, MySQL), kept for reference. The current schema is `backend/db/schema.sql`. |

## First-time setup (each groupmate, once)

You need **Node.js 20.6 or newer** (`node -v`), **Git**, and **PostgreSQL 16 with pgAdmin 4**
(the PostgreSQL installer includes pgAdmin; remember the `postgres` password you choose).

The app and pgAdmin both talk to PostgreSQL on your own computer. You make an empty `sonic` database,
and the project fills it with the same tables and demo data for everyone.

**1. Get the code**
```powershell
git clone https://github.com/bennytoshidevv/sonic-web-app.git
cd sonic-web-app
npm run install:all                           # installs frontend/ and backend/ packages
```

**2. Create the database user and database.** In pgAdmin: open **Servers → PostgreSQL 16** (log in with your
`postgres` password), right-click it → **Query Tool**, paste this and press **F5**:
```sql
CREATE ROLE sonic LOGIN PASSWORD 'sonic';
CREATE DATABASE sonic OWNER sonic;
```

**3. Make your own settings file** (never commit it; it is ignored by git):
```powershell
Copy-Item backend\.env.example backend\.env
```
It already points to the database from step 2: `DATABASE_URL=postgres://sonic:sonic@localhost:5432/sonic`.
Change it only if you used another password or port. Online payments need your own PayMongo test keys
(see `backend/README.md`); cash on delivery works without them.

**4. Create the tables and load the demo data**
```powershell
cd backend
npm run db:reset                              # ends with: Seeded. Every demo account uses the password "sonic1234".
cd ..
```

**Full demo or clean start?** Both erase the database first; pick one:

| Command (in `backend/`) | What you get |
|---|---|
| `npm run db:reset` | The full demo: 8 accounts, 6 restaurants with menus, orders, rider shifts. Needed for `npm test`. |
| `npm run db:reset:clean` | A clean start: only `admin@sonic.ph`, Crispy Crust Pizzeria with its menu, and the settings (barangays and fees, cuisines, rates, gas tiers, deductions). You add everyone and everything else in the app. |

On a clean start, the admin creates riders (Users page) and approves operator applications from `/operator/apply`,
customers sign up at `/customer/register`, and staff add restaurants and menus.

## Run it (every time)

Open **two PowerShell windows** in the `sonic-web-app` folder:

| Window | Command | Ready when |
|---|---|---|
| 1 – backend (API) | `npm run dev:backend` | http://localhost:4000/api/health shows `{"ok":true}` |
| 2 – frontend (screens) | `npm run dev:frontend` | it prints `Local: http://localhost:5173/` |

Open http://localhost:5173 and log in. Stop a server with `Ctrl + C` in its window.

| Role | Login page | Demo account |
|---|---|---|
| Customer | http://localhost:5173/customer/login | `customer@sonic.ph` |
| Rider | http://localhost:5173/rider/login | `rider@sonic.ph` |
| Operator | http://localhost:5173/operator/login | `operator@sonic.ph` |
| Admin | http://localhost:5173/admin/login | `admin@sonic.ph` |

All demo accounts use the password `sonic1234` (more accounts in `frontend/README.md`). Each browser tab keeps its
own login, so you can open all four roles side by side.

**After `git pull` or on a new day**, run `npm run db:reset` in `backend/` again: demo orders and shifts are dated
"today", and teammates may have changed the schema or demo data. It **erases** everything you created in the app.

## See the database in pgAdmin

Open **PostgreSQL 16 → Databases → sonic → Schemas → public → Tables**, then right-click a table →
**View/Edit Data → All Rows**. pgAdmin doesn't refresh by itself: right-click → **Refresh** after changes.
Edits made directly in pgAdmin skip the app's rules (audit log, status history); `npm run db:reset` undoes them.

The database is built from files in this repo: `backend/db/schema.sql` (tables) and `frontend/src/mock/mock.js`
(demo data, loaded by `backend/scripts/seed.js`). To change the demo data for everyone, edit `mock.js` and push.

## Other commands

| What | Command | Where |
|---|---|---|
| Backend tests (run `db:reset` first) | `npm test` | project folder |
| One test file | `node --env-file-if-exists=.env --test test/orders.test.js` | `backend/` |
| Check frontend code | `npm run lint` | `frontend/` |
| Build the frontend | `npm run build` | project folder |

## Troubleshooting

| Problem | Fix |
|---|---|
| Every page says the server can't be reached | Start the backend (window 1) and check it for errors |
| `password authentication failed for user "sonic"` | The password in `backend\.env` must match step 2 |
| `database "sonic" does not exist` | Do step 2 |
| `ECONNREFUSED ... 5432` | PostgreSQL isn't running: start the `postgresql-x64-16` service (`services.msc`), or fix the port in `DATABASE_URL` |
| Tables exist but are empty | `npm run db:reset` failed at the seed step: `git pull`, run it again and read the error |
| Backend says `EADDRINUSE`, or the frontend opens on 5174 instead of 5173 | An old server is still running: close that window and start again (the API only accepts the frontend on 5173) |
