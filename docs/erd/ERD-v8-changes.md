# ERD v8: "to buy" and "to pickup" stores

What changed from v7 (`backend/db/schema.sql`), written in dbdiagram.io (DBML) so you can paste it into the diagram.
One new enum and five new columns. No new tables; the only new relationship is `sent_to_store_by → users`.

## Why
Sonic handles each store in one of two ways:
- **To buy:** the store does not get the order in advance. The rider goes to the store, orders and pays there with
  Sonic petty cash, then delivers. These orders go to a rider automatically after the operator confirms them.
- **To pickup:** the operator sends the order to the store through Facebook Messenger. The store prepares it and the
  rider only picks it up.

Design choices to explain to the panel:
1. **The type belongs to the store** (`restaurants.fulfillment_type`), set by the operator or admin.
2. **Each order copies it at checkout** (`order_restaurants.fulfillment_type`), the same snapshot rule as the item price
   and the delivery fee: changing a store's type later never changes old orders.
3. **The order's own type is calculated, not stored:** if any store in the order is `to_pickup`, the whole order is
   handled as to pickup; otherwise it is to buy. Storing it would duplicate data that can be derived (3NF).
4. **"Sent to store" is recorded per store**, because a mixed order has one store to message and one store to buy from.
   `sent_to_store_at` / `sent_to_store_by` record when and which operator sent it. One CHECK keeps them empty for
   to-buy stores; a second CHECK requires both or neither.
5. **No Messenger API.** Meta's Send API only lets a Page reply within 24 hours after the store messaged the Page first,
   needs a Page access token and Meta app review, and many stores use personal accounts. Instead the system writes the
   message, opens the store's chat (`messenger_link`), and records that it was sent.

## DBML to add or change

```dbml
// NEW enum
Enum fulfillment_type {
  to_buy    [note: 'The rider orders and pays at the store (petty cash)']
  to_pickup [note: 'Sonic sends the order by Messenger; the rider picks it up']
}

Table restaurants {
  // ...existing columns...
  fulfillment_type fulfillment_type [not null, default: 'to_buy', note: 'NEW v8: how Sonic handles this store']
  messenger_link varchar(255) [note: 'NEW v8: m.me or Facebook page link, must start with https://']
}

Table order_restaurants {
  // ...existing columns...
  fulfillment_type fulfillment_type [not null, note: 'NEW v8: copy of the store type at checkout (snapshot)']
  sent_to_store_at timestamptz [note: 'NEW v8: when the operator sent the order by Messenger (to_pickup only)']
  sent_to_store_by integer [ref: > users.user_id, note: 'NEW v8: which operator sent it (to_pickup only)']
}
```

Table notes to update:
- **restaurants:** "Partner restaurants. Managed by operators (restaurants do not log in). fulfillment_type: to_buy = the
  rider orders and pays at the store; to_pickup = Sonic sends the order by Messenger (messenger_link) and the rider picks it up."
- **order_restaurants:** "Associative: orders <-> restaurants (M:N). One primary store plus any number of extra stores.
  fulfillment_type is copied from the store at checkout; sent_to_store_at/_by record the Messenger hand-off (to_pickup only).
  Order type is calculated: any to_pickup store makes the whole order to_pickup."

Rules the drawing can't show (CHECK constraints in `schema.sql`):
- `messenger_link LIKE 'https://%'`
- `fulfillment_type = 'to_pickup' OR (sent_to_store_at IS NULL AND sent_to_store_by IS NULL)`
- `(sent_to_store_at IS NULL) = (sent_to_store_by IS NULL)`

Calculated, never stored (like totals and rider pay): the order type (`orderFulfillmentType()` in calc.js, `orderTypeSql()`
in the API) and "Waiting for rider" (a confirmed to-buy order, not picked up yet, with no current rider assignment).

## Upgrading a database that already has data
`npm run db:reset` rebuilds everything from `schema.sql` and erases the data. To keep existing data, run once in `backend/`:
`npm run db:migrate:v8` (`backend/db/migrations/v8-to-buy-to-pickup.sql`). Every existing store and order becomes "to buy";
switch stores to "to pickup" on the operator Restaurants page afterwards.
