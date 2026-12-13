# Super Sonic Delivery

Capstone web app for Sonic, a local food delivery company in Sipocot, Philippines.
Sonic has no kitchen: it delivers orders from many partner restaurants, and riders buy the food at the stores.

Stack: PERN – PostgreSQL, Express, React (Vite + Tailwind CSS v4), Node.

| Folder | What it is |
|---|---|
| `frontend/` | The React app for customers, riders, operators and the admin. See `frontend/README.md` for links and demo accounts. |
| `backend/` | The Express + PostgreSQL API. See `backend/README.md` for setup and the API list. |
| `docs/erd/` | The original ERD export (v6, MySQL), kept for reference. The current schema is `backend/db/schema.sql`. |

## Install (each groupmate, once)

You need **Node.js 20.6 or newer** (`node -v`), **Git**, and **PostgreSQL 16 with pgAdmin 4**
(the PostgreSQL installer includes pgAdmin; remember the `postgres` password you choose).

The app and pgAdmin both talk to PostgreSQL on your own computer. You make two empty databases: `sonic` for your
work and `sonic_test` for the automatic tests. The project fills them with the same tables and data for everyone.

**1. Get the code**
```powershell
git clone https://github.com/bennytoshidevv/sonic-web-app.git
cd sonic-web-app
npm run install:all                           # installs frontend/ and backend/ packages
```

**2. Create the database user and the two databases.** In pgAdmin: open **Servers → PostgreSQL 16** (log in with your
`postgres` password), right-click it → **Query Tool**, paste this and press **F5**:
```sql
CREATE ROLE sonic LOGIN PASSWORD 'sonic';
CREATE DATABASE sonic OWNER sonic;
CREATE DATABASE sonic_test OWNER sonic;
```
Already set up before the test database existed? Add it once with only the last line, or in PowerShell:
`& "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres -O sonic sonic_test` (asks for the `postgres` password).

**3. Make your own settings file** (never commit it; it is ignored by git):
```powershell
Copy-Item backend\.env.example backend\.env
```
It already points to the databases from step 2: `DATABASE_URL=postgres://sonic:sonic@localhost:5432/sonic` and
`TEST_DATABASE_URL=postgres://sonic:sonic@localhost:5432/sonic_test`. Change them only if you used another password or port.
`ADMIN_PASSWORD` can stay empty on your computer (the admin then gets `sonic1234`). Online payments need your own PayMongo test keys
(see `backend/README.md`); cash on delivery works without them.

**4. Create the tables and load the starting data**
```powershell
cd backend
npm run db:reset                              # ends with: Blank start ready. Log in at /admin/login as admin@sonic.ph ...
cd ..
```
For a presentation, load the full demo instead: `npm run db:reset:demo` (see the table below).

## The database: blank start or demo

| Command (in `backend/`) | What you get |
|---|---|
| `npm run db:reset` | **The blank start**, what a real fresh system has (see below). For your daily work and for Cloud SQL. |
| `npm run db:reset:clean` | The same as `db:reset` (old name, kept so it still works). |
| `npm run db:reset:demo` | **The full demo**: 8 accounts, 6 restaurants with menus, orders and rider shifts dated today, from `frontend/src/mock/mock.js`. For the panel presentation (`docs/demo-script.md`). Never on Cloud SQL. |
| `npm test` (project folder) | Runs the backend tests on their **own** database (`TEST_DATABASE_URL`), never on yours. |

Every reset **erases** the database in `DATABASE_URL` first. Starting the app (`npm run dev:backend`) never erases
anything: your data stays until you reset.

**Keep a copy of your data** (in `backend/`):
- `npm run db:backup` saves everything to `backend\backups\sonic-<date>_<time>.dump`. Do it before a reset, a `git pull`
  that changes the schema, or a demo.
- `npm run db:restore` puts the newest copy back (or `npm run db:restore -- backups\<file>.dump` for an older one). It
  **replaces** what is in the database now, but saves that first as `backups\before-restore-<time>.dump`.
- Backups hold accounts and password hashes: `backend/backups/` is ignored by git; don't share the files.

**What the blank start contains** (the data is in `backend/db/start-data.js`; edit that file to change what a fresh
system has):
- one account: the admin `admin@sonic.ph`, with the password from `ADMIN_PASSWORD` (empty on your computer =
  `sonic1234`, with a warning to change it)
- one restaurant: Crispy Crust Pizzeria ("to pickup", closed, no Messenger link yet), with its cuisines, opening hours
  (every day 10:00 AM – 8:30 PM) and menu (Pizza: Pepperoni ₱299.00, Hawaiian ₱279.00; Pasta: Carbonara ₱149.00)
- the settings: 5 barangays with their delivery fees (North Centro and South Centro ₱40.00, Impig ₱80.00, Tara ₱150.00,
  Mangga ₱250.00), 6 cuisine types, the rate (₱10.00 per extra store, rider share 70%), 5 gas allowance tiers and
  3 deduction types (operator fee, box rent, rider savings: ₱10.00 each)
- nothing else: no other accounts, orders, shifts, reviews or notifications

**Safety check.** Now that real data is entered by hand, a reset first counts what it would erase. If the database has
any order or more than one user, it stops:
```
This database has 12 orders and 5 users.
A reset erases all of it. Run again with --force to erase everything, e.g.: npm run db:reset -- --force
```
Add `-- --force` only when you really mean to erase it (`npm run db:reset -- --force`, `npm run db:reset:demo -- --force`).
A fresh blank start (1 user, no orders) resets without asking. The test database is always reset.

## First-time setup (a blank start)

After `npm run db:reset` only the admin exists. To get from there to a first delivered order
(start both servers first, see "Run it" below):

1. **Admin logs in** at http://localhost:5173/admin/login as `admin@sonic.ph` and changes the password at once:
   **My profile** (top right) → **Change password**.
2. **Operator:** the operator applies at `/operator/apply`; the admin approves the application on
   **Riders & customers → Applications**. (Only the admin approves operators.)
3. **Rider:** the admin (or an operator) adds one on **Riders & customers → Add rider**, or the rider applies at
   `/rider/apply` and staff approve it.
4. **Customer:** signs up at `/customer/register` and adds a delivery address (Profile).
5. **Store:** the operator opens **Restaurants → Edit** for Crispy Crust Pizzeria, adds the store's real Messenger link
   (`https://m.me/...`), and sets it **Open**. Add more restaurants and menus here and on **Menus**.
6. **Rider:** logs in and taps **Start shift** (this also makes them available).
7. **Customer:** orders from Crispy Crust (cash on delivery) and places the order.
8. **Operator, Live orders:** **Confirm order** → **Send to store** (**Copy message**, **Open Messenger**, send it,
   then mark it as sent) → **Mark preparing** → **Mark ready for pickup** → **Assign rider**.
9. **Rider, Deliveries:** **Accept**, then **Picked up** → **On the way** → **Delivered** (collects the cash), and at the
   end of the day **End shift**.
10. **Operator, Settlements:** picks the rider's shift and clicks **Record settlement** with the cash handed over. The page shows the amount:
    COD collected minus the rider's net pay. Example: ₱299.00 + 2 × ₱149.00 + ₱80.00 Impig fee = ₱677.00 collected;
    net pay ₱29.00 (₱59.00 gross − ₱30.00 deductions), so the rider hands over ₱648.00.

## Run it (every time)

Open **two PowerShell windows** in the `sonic-web-app` folder:

| Window | Command | Ready when |
|---|---|---|
| 1 – backend (API) | `npm run dev:backend` | http://localhost:4000/api/health shows `{"ok":true}` |
| 2 – frontend (screens) | `npm run dev:frontend` | it prints `Local: http://localhost:5173/` |

Open http://localhost:5173 and log in. Stop a server with `Ctrl + C` in its window.

| Role | Login page | Demo account (after `db:reset:demo`) |
|---|---|---|
| Customer | http://localhost:5173/customer/login | `customer@sonic.ph` |
| Rider | http://localhost:5173/rider/login | `rider@sonic.ph` |
| Operator | http://localhost:5173/operator/login | `operator@sonic.ph` |
| Admin | http://localhost:5173/admin/login | `admin@sonic.ph` |

All demo accounts use the password `sonic1234` (more accounts in `frontend/README.md`). On a blank start only
`admin@sonic.ph` exists (see First-time setup). Each browser tab keeps its
own login, so you can open all four roles side by side.

**Before a demo, or after a `git pull` that changed the schema**, reset again in `backend/`: `npm run db:reset:demo`
(demo orders and shifts are dated "today") or `npm run db:reset`. It **erases** everything you created in the app; the
safety check asks for `--force` when there is real data.

## See the database in pgAdmin

Open **PostgreSQL 16 → Databases → sonic → Schemas → public → Tables**, then right-click a table →
**View/Edit Data → All Rows**. pgAdmin doesn't refresh by itself: right-click → **Refresh** after changes.
Edits made directly in pgAdmin skip the app's rules (audit log, status history); a reset undoes them.

The database is built from files in this repo: `backend/db/schema.sql` (tables), `backend/db/start-data.js` (the blank
start, loaded by `backend/scripts/seed-start.js`) and `frontend/src/mock/mock.js` (demo and test data only, loaded by
`backend/scripts/seed.js`). Edit `start-data.js` to change a fresh system, `mock.js` to change the demo, then push.

## Other commands

| What | Command | Where |
|---|---|---|
| Backend tests (on `sonic_test`, your database is not touched) | `npm test` | project folder |
| One test file | `npm test -- test/orders.test.js` | `backend/` |
| Check frontend code | `npm run lint` | `frontend/` |
| Build the frontend | `npm run build` | project folder |

## Add menu photos (groupmates)

Everyone's database is on their own computer, so photos are not shared through the database. They are shared through
GitHub: you add lines to the photo list `backend/db/menus/sipocot-photos.txt`, and whoever runs the app imports them
with `npm run import:photos`. That adds photos only to items that have none; nothing else in their database changes.

1. **Get the restaurants and menus once** (start the backend first), in `backend/`. This **erases** your database
   (add `-- --force` to the reset if it refuses because you have orders):
   ```
   npm run db:reset
   npm run import:menus
   npm run import:photos
   ```
   Log in as `admin@sonic.ph` and open **Menus** to see each restaurant's items; those without a photo show a
   fork-and-knife picture on the customer's restaurant page.
2. **Upload the photos to the team's Google Drive folder**
   (https://drive.google.com/drive/folders/1buGCbSJNatIB3eh40Q7KzRIvzmRotTuf), in the restaurant's folder, one subfolder
   per category. JPG, PNG or WEBP, at most 2 MB each. The folder is shared "Anyone with the link", so its photos are too.
3. **Make a branch:** `git checkout -b photos-<restaurant>` (e.g. `photos-tako-bites`).
4. **Add one line per photo** to `backend/db/menus/sipocot-photos.txt`, under the restaurant and category
   (add `# Restaurant` and `## Category` lines at the end of the file if they are not there yet):
   ```
   # Tako Bites
   ## Takoyaki
   Plain Takoyaki | https://drive.google.com/file/d/1jiJw.../view?usp=sharing
   ```
   - The link: right-click the photo in Drive → **Share → Copy link**, and paste it as is.
   - The names must be spelled as on the **Menus** page (upper/lower case doesn't matter). One line covers every size
     of an item: `Plain Takoyaki` gives the photo to `Plain Takoyaki (4 pcs)` and `Plain Takoyaki (8 pcs)`.
5. **Check your lines**, with the backend running, in `backend/`: `npm run import:photos -- --dry-run`.
   It reports a misspelled name ("check the spelling") and a photo it can't download ("is it shared Anyone with the
   link?"). Fix those until it says `would add a photo to N items` with no lines to fix. Then run
   `npm run import:photos` to see the photos in your own app.
6. **Send it:** `git add backend/db/menus/sipocot-photos.txt`, `git commit -m "Photos: Tako Bites"`,
   `git push -u origin photos-tako-bites`, then open a **pull request** on GitHub.

**The project owner** reviews and merges the pull request, then runs `git pull` and `npm run import:photos` (backend
running). Their users, orders and existing photos stay as they are.

Once the team shares one database (Supabase below, or Google Cloud later), operators and admins can simply add photos
on the **Menus** page instead.

## Shared database on Supabase (until Google Cloud)

The final deployment is Google Cloud (`backend/README.md`, D0–D7). Until then the team shares **one** online
database on Supabase (free), so everyone sees the same restaurants, menus, users, orders and photos right away.
Each groupmate still runs the backend and frontend on their own laptop; only the data is shared.

```
Each laptop: website (5173) -> API (4000) --> Supabase database  (the same for everyone)
                                          \-> Supabase Storage   (the photos, public)
```

### Project owner, once

1. https://supabase.com → **New project**: region **Southeast Asia (Singapore)**, **Generate a password** and save it.
2. **Project Settings → Data API**: turn **Enable Data API** off. Otherwise anyone with the project's public key could
   read our tables (password hashes included); our own API is the only way in.
3. The certificate is already in the project: `backend/certs/supabase-ca.crt` (Supabase's public "Root 2021 CA", the
   same for every project; it has no secret). It lets our app check that it is really talking to Supabase.
4. **Connect → Session pooler** (not Direct: that needs IPv6): copy the address. In `backend/.env`, with your password
   in it and the certificate at the end (a path inside `backend/`, so it is the same on every laptop):
   ```
   SUPABASE_DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-....pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=certs/supabase-ca.crt
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_SECRET_KEY=<Project Settings → API Keys → secret key>
   ```
   The secret key may upload photos: backend `.env` only, never the frontend, GitHub or a group chat screenshot.
5. In `backend/`: `npm run supabase:check`. It checks the connection, encryption and Data API, and creates the public
   `photos` bucket. Fix every `FIX` line until it says `All good.`
6. Build the tables once (the blank start), with a real admin password (8+ characters), in PowerShell in `backend/`:
   ```powershell
   $env:DATABASE_URL = "<the SUPABASE_DATABASE_URL value>"; $env:ADMIN_PASSWORD = Read-Host "Admin password"
   npm run db:reset; Remove-Item Env:DATABASE_URL, Env:ADMIN_PASSWORD
   ```
7. Switch your own backend to it in `backend/.env`: put the Supabase address in `DATABASE_URL` (keep the old local one
   as a `#` comment, to switch back) and set `UPLOAD_DRIVER=supabase`. Start the backend.
8. Fill it with the restaurants, menus and photos, in a second window in `backend/` (the imports log in as the admin):
   ```powershell
   $env:IMPORT_PASSWORD = Read-Host "Admin password"
   npm run import:menus; npm run import:photos; Remove-Item Env:IMPORT_PASSWORD
   ```
   Then log in as the admin, change the password (key icon), and create the operator and rider accounts
   ("First-time setup" above).

### Each groupmate

1. `git pull` and `npm run install:all` (this also brings the certificate, `backend/certs/supabase-ca.crt`).
2. Get from the owner, **privately** (not in GitHub, not in a public chat): the `DATABASE_URL` line, and the
   `SUPABASE_URL` + `SUPABASE_SECRET_KEY` lines if you will upload photos. Paste them into your `backend/.env`
   unchanged, and set `UPLOAD_DRIVER=supabase`.
3. `npm run supabase:check` in `backend/` → `All good.` Then start the backend and frontend as usual and log in with
   the account the admin created for you.

### Rules while sharing

- The shared admin `admin@sonic.ph` uses the team password `sonic1234` for now. ⚠️ **Change it before the site goes
  online** ("Deploy for the demo" below, or Google Cloud): anyone with the link can then try it, and this README is
  readable by anyone. My profile (top right) → Change password.
- ⛔ **Never run `db:reset`, `db:reset:demo`, `db:restore` or `npm test` while `DATABASE_URL` is the Supabase address**:
  they erase everyone's data. Switch `DATABASE_URL` back to your local database for those.
- The free plan **pauses the project after 7 days without use**: the owner presses **Restore** in the Supabase
  dashboard (data is kept). Open the app the day before a presentation.
- No automatic backups on the free plan. `npm run db:backup` needs PostgreSQL tools at least as new as Supabase's
  (`supabase:check` shows the version).
- Moving to Google Cloud later: back up Supabase, restore into Cloud SQL (or rebuild with `db:reset` + the imports).

## Deploy for the demo (free: Vercel + Render + Supabase)

For the demo and the defense the app runs online for free, so nobody's laptop has to stay on. This is temporary:
the final deployment is still Google Cloud for the database (`backend/README.md`, D0–D7), with Hostinger planned
for the app later. Each part only reads its settings, so moving it later means copying those settings.

```
Browser -> Vercel (website, frontend/) -> Render (API, backend/) -> Supabase (database + photos)
```

Before you start: the Supabase database is set up ("Shared database on Supabase" above), and the admin password is
no longer `sonic1234`. Sign up on both sites with **Continue with GitHub**, the account that owns the repo.

### 1. The API on Render

1. https://render.com → **New → Blueprint** → pick this repo. Render reads `render.yaml` (one free service,
   `sonic-api`, Singapore, folder `backend/`).
2. It asks for the secret values. Copy them from your `backend/.env` (never into GitHub):
   - `DATABASE_URL`: the Supabase line, unchanged (it ends with `sslrootcert=certs/supabase-ca.crt`)
   - `SUPABASE_URL`, `SUPABASE_SECRET_KEY`: the same as in `.env`
   - `CORS_ORIGIN`: type `http://localhost:5173` for now. You change it in step 3.
3. **Apply**. When it says **Live**, open `https://<your service>.onrender.com/api/health`: it shows `{"ok":true}`.

### 2. The website on Vercel

1. https://vercel.com → **Add New → Project** → import this repo.
2. **Root Directory**: `frontend` (Vercel finds Vite by itself).
3. **Environment Variables**: `VITE_API_URL` = `https://<your service>.onrender.com/api` (with `/api`, no `/` at
   the end).
   Optional: `VITE_SONIC_HOTLINE` = Sonic's mobile number (e.g. `09171234567`) for the "Call Sonic" / "Text Sonic" card
   on the customer's order page; `VITE_SONIC_FACEBOOK` = Sonic's Facebook page link (`https://www.facebook.com/...`) for
   "Message us on Facebook" (shown e.g. when Sonic cancels an order). Without both the card is hidden.
4. **Deploy**. Note the address it gives you, e.g. `https://sonic-delivery.vercel.app`.
   `frontend/vercel.json` makes refreshing a page such as `/admin/login` work (otherwise it shows 404).

### 3. Connect them

On Render: `sonic-api` → **Environment** → `CORS_ORIGIN` = the Vercel address (e.g. `https://sonic-delivery.vercel.app`,
no `/` at the end) → **Save** (it restarts). Now open the Vercel address and log in.

Every `git push` to `main` updates both. Vercel rebuilds the website; Render redeploys the API only when
`backend/` changed. If you change `VITE_API_URL`, press **Redeploy** on Vercel: it is built into the website.

### Before a presentation

- **The free API sleeps after 15 minutes without visitors**, and its first answer then takes about 50 seconds.
  Open the site 2 minutes before you present. Or keep it awake for the day: a free https://cron-job.org job that
  opens `https://<your service>.onrender.com/api/health` every 10 minutes.
- **Supabase pauses after 7 days without use.** Open the site the day before.
- Online payment (PayMongo: GCash + QR Ph): add `PAYMONGO_SECRET_KEY` and `PAYMONGO_WEBHOOK_SECRET` on Render
  (**Environment**). The webhook address is `https://<your service>.onrender.com/api/payments/webhook`. Until both are
  set, checkout offers COD only. `ONLINE_PAYMENT_METHODS` (default `gcash,qr_ph`) can add `maya` / `card`.

## Staff login (operator and admin)

The landing page has no Operator or Admin buttons, on purpose: it is for customers and riders. Staff open their login
page directly; save it as a bookmark on the office computer or phone:

- Operator: `https://sonic-web-app-omega.vercel.app/operator/login` (locally `http://localhost:5173/operator/login`)
- Admin: `https://sonic-web-app-omega.vercel.app/admin/login` (locally `http://localhost:5173/admin/login`)

Hiding the links is not the protection: the passwords, the role check on every request and the login attempt limit are.
After 5 wrong passwords for one email within 15 minutes, logins with that email are refused until the 15 minutes are over
(`backend/src/middleware/loginLimit.js`). Give the live admin a strong password (`ADMIN_PASSWORD`), never `sonic1234`.

## Continue with Google (customers and riders)

The customer and rider login pages, the customer sign-up and the rider application have Google's
"Continue with Google" button. A new customer gives their mobile number once; riders still wait for approval.
Operators and the admin keep email + password. It needs one **OAuth client ID** (free, not a secret):

1. Open https://console.cloud.google.com and create (or choose) a project, e.g. "Super Sonic Delivery".
2. **Google Auth Platform → Branding** (the "OAuth consent screen"): app name *Super Sonic Delivery*, your support email,
   audience **External**. The app asks only for name and email (openid, email, profile), so Google needs no review.
   While the app is in **Testing**, only the **Test users** you add (Audience page, up to 100 Gmail addresses) can sign
   in. For the demo either add the testers' Gmails, or press **Publish app** so every Google account can.
3. **Clients → Create client → Web application**. Under **Authorized JavaScript origins** add
   `http://localhost:5173` and `https://sonic-web-app-omega.vercel.app` (no redirect URI is needed). Create, then copy
   the **Client ID** (`…apps.googleusercontent.com`).
4. Put the same Client ID in:
   - `frontend/.env`: `VITE_GOOGLE_CLIENT_ID=…` and `backend/.env`: `GOOGLE_CLIENT_ID=…` (local)
   - Vercel → Settings → Environment Variables: `VITE_GOOGLE_CLIENT_ID`, then **Redeploy** (Vite reads it when building)
   - Render → `sonic-api` → Environment: `GOOGLE_CLIENT_ID`

   Empty = the Google buttons are hidden and the API answers `google_unavailable`.
5. Existing database: `npm run db:migrate:google` in `backend/` (Supabase: back up first, before merging).

How it works: Google's button gives the page a signed ID token; the API checks it with Google's library
(`backend/src/modules/auth/google.js`: Google's signature, made for our client id, not expired) and only then trusts the
email. Our site never sees the Google password. A customer who signed up with a password can also use Google with the
same Gmail (linked the first time). A Google-only account can add a password on My profile ("Set a password").

## Making changes after the site is live

Editing files on your laptop never changes the live site. Only a push (or a merged pull request) to `main` does.
But **your `backend/.env` decides which database your laptop uses**, and the Supabase one is the live one.

### Local vs live database

Work on your local database every day. Use the live one only on purpose.

| File in `backend/` | `DATABASE_URL` | `UPLOAD_DRIVER` | Use it for |
|---|---|---|---|
| `.env` | your local PostgreSQL (`localhost`) | `local` | everyday coding and testing: click anything, break anything |
| `.env.supabase` | the Supabase address | `supabase` | live data on purpose: a migration, a backup, fixing a real record |

Both files are git-ignored. To make `.env.supabase` once: copy your Supabase `.env` to `.env.supabase`, then switch
`.env` back to the local lines. To use the live database for one task, in PowerShell in `backend/`:
```powershell
Copy-Item .env .env.local-backup; Copy-Item .env.supabase .env   # LIVE from here
npm run db:backup                                                # always back up first
# ... the one live task, e.g. npm run db:migrate:<name> ...
Copy-Item .env.local-backup .env; Remove-Item .env.local-backup   # back to local
```
Local fresh start: `npm run db:reset` (blank) or `npm run db:reset:demo` (demo accounts, password `sonic1234`).

**Test with the real data:** `npm run db:copy-live` in `backend/` copies the live data (from `SUPABASE_DATABASE_URL`)
into your local database (`DATABASE_URL`, must be `localhost`). Supabase is only read. It backs up the local database
first, replaces everything in one transaction (an error changes nothing), and refuses if the two have different tables
(run the missing migration first). `npm run db:copy-live -- --dry-run` only shows the row counts. Afterwards log in
with the live passwords; photos still load from Supabase Storage. The copy holds real customers' details: keep it on
your laptop. It is a snapshot: run it again to get newer orders and menus.

### Steps for every change

1. `git checkout main; git pull`, then a branch: `git checkout -b fix-<what>`.
2. Code and click through it locally (local `.env`).
3. Check: `npm test` (backend), `npm run lint` and `npm run build` (frontend). If the build fails here, it fails on
   Vercel too.
4. `git push -u origin fix-<what>`. Vercel makes a **preview link** for the branch (the live site is untouched).
   Note: the preview website still talks to the live API, so keep tests there to looking around.
5. Open a pull request, a groupmate reviews it, **merge into `main`** → it goes live.
6. **The change needs a new `db/migrations/*.sql`?** Back up and run the migration on Supabase (above) **before**
   merging. New code on old tables crashes.

Something broke after a merge? Vercel → Deployments → an older one → **Promote to Production**; Render → **Rollback**.
Or `git revert <commit>` and push. Code goes back easily; data does not, so back up before every live database task.

## Troubleshooting

| Problem | Fix |
|---|---|
| Every page says the server can't be reached | Start the backend (window 1) and check it for errors |
| `password authentication failed for user "sonic"` | The password in `backend\.env` must match step 2 |
| `database "sonic" does not exist` | Do step 2 |
| `ECONNREFUSED ... 5432` | PostgreSQL isn't running: start the `postgresql-x64-16` service (`services.msc`), or fix the port in `DATABASE_URL` |
| Tables exist but are empty | The reset failed at the seed step: `git pull`, run it again and read the error |
| `This database has ... orders and ... users` | The safety check: add `-- --force` only if you really want to erase it |
| `TEST_DATABASE_URL is not set` or `database "sonic_test" does not exist` | Create `sonic_test` (step 2) and add `TEST_DATABASE_URL` to `backend\.env` (step 3) |
| Backend says `EADDRINUSE`, or the frontend opens on 5174 instead of 5173 | An old server is still running: close that window and start again (the API only accepts the frontend on 5173) |
