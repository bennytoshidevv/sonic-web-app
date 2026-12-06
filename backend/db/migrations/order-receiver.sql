-- "Who will receive the order?" at checkout: the name and mobile number of someone else who receives it, on a
-- database that already has data, WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset).
--
-- Run once:  npm run db:migrate:receiver
-- Safe to run again. Two empty columns are added: existing orders are received by the customer themself.

ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS receiver_name varchar(100);
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS receiver_contact varchar(20);
ALTER TABLE customer_orders DROP CONSTRAINT IF EXISTS customer_orders_receiver_check;
ALTER TABLE customer_orders ADD CONSTRAINT customer_orders_receiver_check
  CHECK ((receiver_name IS NULL) = (receiver_contact IS NULL));
