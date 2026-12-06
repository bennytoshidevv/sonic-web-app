-- Adds the exact GPS point ("Use my current location") and the house description ("pink roof, orange gate") to saved
-- addresses and orders, on a database that already has
-- data, WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset), which already has them.
--
-- Run once:  npm run db:migrate:location
-- Safe to run again. Four empty columns are added; existing addresses and orders simply have no point.

ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS latitude numeric(9,6);
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS longitude numeric(9,6);
ALTER TABLE customer_addresses DROP CONSTRAINT IF EXISTS customer_addresses_location_check;
ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_location_check
  CHECK ((latitude IS NULL) = (longitude IS NULL)
     AND (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)));

ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS dropoff_latitude numeric(9,6);
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS dropoff_longitude numeric(9,6);

ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS house_description varchar(255);
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS dropoff_house_description varchar(255);
