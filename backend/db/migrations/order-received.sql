-- Adds customer_orders.received_at to a database that already has data, WITHOUT erasing it.
-- A fresh database just runs db/schema.sql (npm run db:reset), which already has it.
--
-- Run once:  npm run db:migrate:received
-- IF NOT EXISTS makes it safe to run again. Only one empty column is added; no data changes.

ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS received_at timestamptz;

COMMENT ON TABLE customer_orders IS 'Order header. Totals are calculated from order_items and order_restaurants. received_at: the customer confirmed receipt; until then the rider (or staff) may undo delivered.';
