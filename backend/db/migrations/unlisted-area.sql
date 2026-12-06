-- Lets a customer type a barangay that is not on the price list; staff then set the delivery fee of that order.
-- Changes a database that already has data, WITHOUT erasing it. A fresh database just runs db/schema.sql.
--
-- Run once:  npm run db:migrate:unlisted
-- Safe to run again (IF NOT EXISTS / DROP ... IF EXISTS). Existing addresses and orders keep working as before.

ALTER TABLE customer_addresses ALTER COLUMN barangay_id DROP NOT NULL;
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS other_barangay varchar(100);
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS other_city varchar(100);
ALTER TABLE customer_addresses DROP CONSTRAINT IF EXISTS customer_addresses_area_check;
ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_area_check
  CHECK ((barangay_id IS NOT NULL AND other_barangay IS NULL AND other_city IS NULL)
      OR (barangay_id IS NULL AND other_barangay IS NOT NULL AND other_city IS NOT NULL));

ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS unlisted_area boolean NOT NULL DEFAULT false;
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS fee_set_at timestamptz;

COMMENT ON TABLE customer_addresses IS 'Saved delivery addresses. City comes from the barangay; a barangay not on the price list is typed (other_barangay, other_city) and staff set the fee per order.';
COMMENT ON TABLE customer_orders IS 'Order header. Totals are calculated from order_items and order_restaurants. received_at: the customer confirmed receipt; until then the rider (or staff) may undo delivered. unlisted_area: the barangay was typed, so base_delivery_fee is 0 until staff set it (fee_set_at); COD only.';
