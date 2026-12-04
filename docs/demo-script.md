# Demo script – one order, all four roles

About 12–15 minutes. Every account's password is `sonic1234`.
The story: Maria orders from 2 "to buy" stores, Ana confirms it and the system picks a rider, Ramon buys and delivers it,
and Jose sees it in the reports. Then a second, "to pickup" order shows how Ana sends an order to a store by Messenger.

| Who | Email | Login page |
|---|---|---|
| Customer – Maria Santos | `customer@sonic.ph` | `/customer/login` |
| Operator – Ana Villanueva | `operator@sonic.ph` | `/operator/login` |
| Rider – Ramon Cruz (an applicant, approved during the demo) | `ramon@sonic.ph` | `/rider/login` |
| Admin – Jose Dela Cruz | `admin@sonic.ph` | `/admin/login` |

**Why Ramon?** A rider can have only one shift per day, and only a rider on shift can be assigned. Marcelo and Carlo
already have a shift open in the demo data, so they cannot show "Start shift". Ramon can, so he starts his shift
*before* the operator assigns him.

## Before the panel arrives

1. Stop any running `npm run dev` windows.
2. In `backend/`: `npm run db:reset:demo -- --force`. **This erases everything and loads fresh demo data dated today. Do
   it on the same day as the demo, and again before every rehearsal** (Ramon can only be approved and start a shift
   once). `--force` is needed because the database already has orders (the safety check). Not `npm run db:reset`: that
   is the blank start, with only the admin.
3. Start the backend first: in `backend/`, `npm run dev`. Then in `frontend/`, `npm run dev`.
4. Open four **new, empty tabs** at `http://localhost:5173` + each login page above. Each tab keeps its own login.
   Don't use "Duplicate tab": it copies the login of the first tab.
5. Log in as customer, operator and admin. Ramon cannot log in yet.
6. In the admin tab, write down **Total sales** and the number of **delivered orders** on Reports. You compare them in step 9.
7. Have the audit log query (end of this file) ready in a terminal.
8. Operator tab → Restaurants → **Golden Roast Express** → Edit: the Messenger link is a placeholder
   (`https://m.me/sonic.demo.store`). Put in a real page you control (e.g. your own m.me link), or don't click
   **Open Messenger** in step 10.

Pages do not update by themselves. **Refresh the page (F5) when you switch to another role's tab.**
The **bell** is the exception: every tab checks for new notifications every 15 seconds, so the count, a toast and
(for the operator and rider) a short beep appear without refreshing. Click once anywhere in each tab before the demo,
so the browser allows the sound.

## The demo

### 1. Ramon is blocked, then approved (rider, then operator)
- **Rider tab:** try to log in as `ramon@sonic.ph` → "Account not active yet".
- **Operator tab:** Riders & customers → **Applications** → **Approve**.
- Point out: new riders need approval, and the approval is saved in the **audit log**. Operators can approve riders;
  only the admin can approve operators.

### 2. Rider starts the shift (rider)
- Log in again as Ramon → **Start shift**.
- Point out: starting a shift charges ₱10.00 box rent + ₱10.00 savings. The savings also become a deposit in his savings ledger.

### 3. Customer places a 2-store order (customer)
- Open **Kusina ni Aling Rosa** → add **Tapsilog** (₱95.00).
- Open **Sipocot Pearl Milk Tea & Snacks** → add **Brown Sugar Milk Tea** (₱79.00) → **Add anyway (+₱10.00)**.
- Cart → **Checkout** → address **Change** → **Add new address** → barangay **Mangga**, street `Purok 2` → save.
- Payment: keep **Cash on Delivery** → **Place order**. The order number should end in `1014`.

| | |
|---|---|
| Items (95 + 79) | ₱174.00 |
| Delivery fee (Mangga) | ₱250.00 |
| Extra store (1 × ₱10) | ₱10.00 |
| **Total** | **₱434.00** |

- Point out:
  - The browser sends only item ids and quantities. **The API reads the prices and fees itself**, so a customer can't change a price.
  - Checkout is **one transaction**: if any part fails, nothing is saved (rollback).

### 3b. A notification arrives (operator)
- Put the customer and operator windows **side by side**. Within 15 seconds of **Place order**, the operator's bell shows
  **1**, a toast says "New order SSD-… from Maria – ₱434.00, COD, 2 stores" and a short beep plays.
- Click the bell: the new order is highlighted. Click it to open the order (the notification is marked as read).
- Point out: in-app only, no push or SMS. The notification is saved **in the same transaction** as the order, so a failed
  checkout never notifies anyone. The bell asks the server every 15 seconds (paused while the tab is hidden).

### 4. Operator confirms; the system picks a rider; the snapshot (operator)
- Live orders: the new order has a **To buy** badge (both stores are "to buy" stores).
- Open the order → **Confirm order**. The Rider box now says **Auto-assigned to Carlo Santos**.
- Point out:
  - **To buy** = the rider orders and pays at the store with petty cash. The store never gets the order in advance,
    so the order goes to a rider as soon as Ana has checked it (fake orders).
  - The system picks the rider: active, on shift, available, no unanswered dispatch, **fewest deliveries this shift**;
    on a tie, the one **free the longest**. Carlo and Ramon both have 0 deliveries today, and Carlo's shift started
    earlier, so Carlo wins. Two operators confirming at the same moment never get the same rider
    (`FOR UPDATE SKIP LOCKED`).
  - Ana can't mark a to-buy order "preparing": the rider moves it forward.
- Menus → Kusina ni Aling Rosa → Tapsilog → **Edit** → clear the price, type `105` → **Save item**.
- Go back to the order: it still shows **₱95.00** and **₱434.00**.
- Point out: **snapshot** – the order keeps its own copy of the item name, price and fees. New carts pay ₱105.00.
  The price edit is in the audit log with the old and new price.

### 5. Operator gives it to Ramon instead (operator)
- On the order: **Reassign rider** → choose **Ramon Cruz** → **Send to rider**.
- Point out: the operator can always override the automatic choice. Reassigning ends the old assignment but keeps it,
  so the history shows who had the order. The order row is locked while assigning (`SELECT ... FOR UPDATE`).
- **Rider tab:** within 15 seconds the bell shows the new delivery, with a beep and (on a phone) a vibration.
- **Customer tab** (refresh): the order says "Your rider is buying your order."

### 6. Rider delivers (rider)
- Refresh → Deliveries → **Accept** → open the delivery. Each store says **BUY HERE**: order and pay with petty cash.
- **Bought and picked up** → **On the way** → **Arrived · Mark as delivered**.
  (In real use Ramon records what he paid under petty cash. He has no petty cash issued in the demo, so skip it.)
- Choose **₱434.00 (exact)** → **Cash received · Complete**.
- Show the Dashboard, then History (tap the delivery for its breakdown).
- **Customer tab:** the bell has "Your rider is Ramon Cruz (…)" (sent when he accepted), "Your order was delivered." and
  "Enjoy! Rate your order and rider." The operator's bell has "Ramon Cruz accepted …" and "… was delivered by Ramon Cruz."

**Rider pay computation**

| Step | Amount |
|---|---|
| Gas allowance (fee ₱250 is in the ₱151–₱300 tier) | ₱50.00 |
| Rider share: (250 − 50) × 70% | ₱140.00 |
| Extra store (100% to the rider) | ₱10.00 |
| **Gross** | **₱200.00** |
| Operator fee ₱10 + box rent ₱10 + savings ₱10 | −₱30.00 |
| **Net pay** | **₱170.00** |

- Point out: the gas allowance uses the **barangay fee only**. On delivery the allowance and share % are saved as a
  **snapshot** (`delivery_earnings`). Totals such as gross and net are **calculated, never stored**.

### 7. Customer rates (customer)
- Orders → the delivered order → rate both stores and the rider → **Submit ratings**.
- Point out: only delivered orders, once per store and once for the rider. Average ratings are calculated in SQL.

### 8. End of shift and settlement (rider, then operator)
- **Rider:** Dashboard → **End shift** → confirm. The operator gets "Ramon Cruz ended a shift – ready to settle." and the
  Live Orders page shows a reminder banner: "1 closed shift not settled yet – View".
- **Operator:** Settlements → **Ramon Cruz** → **Exact amount** → **Record settlement** → shows **Settled**.

| | |
|---|---|
| COD cash collected | ₱434.00 |
| Ramon keeps his net pay | −₱170.00 |
| **Cash handed to Sonic** | **₱264.00** |

- Point out: if net pay were higher than the COD cash, Sonic would pay the rider the difference. A shift can be settled only once.
- The "not settled" reminder is gone by itself: reminders are **calculated** each time (never saved), so there is nothing
  to delete and no timer on the server. Ramon's bell says "Your shift on … was settled: you remitted ₱264.00."
- Open the order again → **Status history**: every step, with who and when (Maria, then Ana, then Ramon).

### 9. Admin sees it (admin)
- Refresh **Reports**: Total sales is **₱434.00 higher** and delivered orders is **1 higher** than what you wrote down.
  Ramon is in the rider table.
- **Rider savings:** Ramon has a ₱10.00 deposit.
- **Settings:** show the gas tiers. Point out: changes affect only new orders and shifts.

### 10. A "to pickup" order (customer, then operator)
- **Customer tab:** open **Golden Roast Express** → add **Half Lechon Manok** → Checkout (COD) → **Place order**.
- **Operator tab:** Live orders → the new order has a **To pickup** badge → open it → **Confirm order**.
  No rider is picked: to-pickup orders keep the manual flow.
- **Mark preparing** is disabled: "Send the order to Golden Roast Express first".
- The **Send to store** box shows the message: only this store's items, the notes, "Rider: to follow". No customer phone
  or address. **Copy message** → **Open Messenger** (only if you replaced the placeholder link) → paste → send.
- **Mark as sent** → the box shows "Sent 2:15 PM by Ana Villanueva". Now **Mark preparing** → **Mark ready for pickup**
  → **Assign rider** (Carlo is available).
- Point out:
  - **To pickup** = Sonic sends the order to the store, the store prepares it, the rider only picks it up.
    A mixed order (one store of each kind) is handled as to pickup; the rider still buys at the to-buy store.
  - **Why not the Messenger API?** Meta's Send API only lets a Page reply within 24 hours after the store messaged
    the Page first, needs a Page access token and Meta app review, and many stores use personal accounts. So the
    system writes the message, opens the chat, and records who sent it and when.
  - Each order copies the store's type at checkout (snapshot), like prices: changing a store later doesn't change old orders.

### 11. Audit log (terminal)
There is no audit log page, so show the table (database password: `sonic`, the local default):

```
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h localhost -U sonic -d sonic -c "SELECT a.created_at::timestamp(0) AS time, u.full_name AS who, a.action, a.old_value->>'price' AS old_price, a.new_value->>'price' AS new_price, a.new_value->>'account_status' AS new_status FROM audit_logs a LEFT JOIN users u ON u.user_id = a.user_id ORDER BY a.audit_id DESC LIMIT 5;"
```

You should see Ana's Messenger hand-off (`send_to_store`), her price change (95 → 105) and Ramon's approval.

## Do not click / be careful

| Avoid | Why |
|---|---|
| GCash, Maya, QR Ph, card at checkout | Without PayMongo keys in `backend/.env` the order can't be paid, and an unpaid online order can't be confirmed. Use COD. (The demo GCash order ending in 1004 also answers "Waiting for online payment".) |
| Ending Ramon's shift before the order is delivered, or twice | One shift per day; he can't start again until `db:reset:demo`. |
| `npm run db:reset` or `db:reset:demo` during the demo | A reset erases the order. (`npm test` is safe now: it uses its own `sonic_test` database.) |
| "Duplicate tab", or logging in as another role in the same tab | The tab switches to that account. |
| Photos and logos | There is no upload button in the pages (the API supports it). "Logo upload comes with the backend" is still on the restaurant form. |
| Muting the bell sound in the operator or rider tab | Then the "new order" / "new delivery" beep can't be heard. Click the page once first so the browser allows sound. |
| Settings → Save new rates, gas tiers | Works, but changes the numbers in this script. |
| Suspending Maria or Ramon | Locks that account out immediately. |

If "Can't reach the server" appears: check the backend window, start it again, then click **Try again**.

**Morning demo:** some demo orders have fixed times up to 11:20 AM. Before then, they appear to be in the future
(and the "minutes ago" labels look wrong). Present after 11:30 AM, or ignore those orders. Carlo's shift also
starts at 7:50 AM, so before then step 4 auto-assigns Ramon instead of Carlo (Ramon looks "free the longest").

## Likely questions

- **Why snapshots?** Prices and fees change. A receipt must never change after it is placed.
- **Why not store totals?** Two copies can disagree. We store the facts and calculate the totals with the same `calc.js` rules.
- **Can a customer see another customer's order?** No. The user comes from the login token, so someone else's order answers "not found".
- **Are passwords safe?** They are stored as bcrypt hashes and never sent to the browser.
- **Are things really deleted?** Users, restaurants and menu items are never deleted, only deactivated, so old orders stay complete.
- **What if no rider is free for a to-buy order?** It shows "Waiting for rider" and goes to the next rider who becomes
  free (starts a shift, sets "available", finishes a delivery). If a rider rejects, it goes to the next free rider,
  never back to anyone who rejected it.
- **How was it tested?** 183 automated backend tests, all passing, plus this whole flow run in a browser.
