# Decision: "To buy" and "To pickup" stores (Dec 4, 2026, not built yet)

Adds to section 3 of "Sonic System Context (latest).md".

- Each restaurant has a fixed type, set by the operator/admin:
  - **To buy:** the rider orders and pays at the store with petty cash.
  - **To pickup:** the operator sends the order to the store through Facebook Messenger, and the rider only picks it up.
- Checkout copies each store's type into `order_restaurants` (snapshot).
- The order's type is calculated: if any store is to pickup, the whole order is handled as to pickup.
- **To buy orders are auto-assigned right after the operator confirms them.**
  - The system picks an active rider on an open shift who is available, has no unanswered assignment, and has the fewest deliveries this shift. On a tie, the rider free the longest wins. The rider is notified.
  - If no rider is free, the order waits and goes to the next rider who becomes free.
  - If a rider rejects, the order goes to the next rider (never back to anyone who rejected it).
- To pickup and mixed orders keep the manual flow: confirm → send to the store → preparing → ready → the operator assigns a rider. Preparing is blocked until every to-pickup store is marked as sent.
- For to buy orders, the rider moves the order from confirmed straight to picked up ("Bought and picked up").
- Messenger is **not** integrated through Meta's API (24-hour reply window, needs a Page token and app review, and stores use personal accounts). Instead the system:
  - writes the message for each store (that store's items only, no customer phone or address)
  - opens the store's Messenger link
  - records "sent to store" (who and when)
- Schema changes (ERD v8):
  - new enum `fulfillment_type`
  - `restaurants.fulfillment_type`, `restaurants.messenger_link`
  - `order_restaurants.fulfillment_type`, `sent_to_store_at`, `sent_to_store_by`