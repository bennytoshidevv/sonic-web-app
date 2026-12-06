-- Short order numbers (TB#1 = to buy, TP#2 = to pickup, #1 again every day) on a database that already has data,
-- WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset), which already has this.
--
-- Run once:  npm run db:migrate:order-number
-- Safe to run again. Existing orders keep their SSD-YYYYMMDD-<id> number (messages already sent mention it).
-- The number alone is no longer unique (TB#1 comes back every day), so uniqueness moves to "number + order date".

ALTER TABLE customer_orders DROP CONSTRAINT IF EXISTS customer_orders_order_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS customer_orders_number_per_day
  ON customer_orders (order_number, ((placed_at AT TIME ZONE 'Asia/Manila')::date));
