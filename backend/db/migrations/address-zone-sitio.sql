-- Adds the zone / purok and sitio of a customer's address to a database that already has data, WITHOUT erasing it,
-- and makes the house no. / street optional (the zone is required by the form instead).
-- A fresh database just runs db/schema.sql (npm run db:reset), which already has them.
--
-- Run once:  npm run db:migrate:zone
-- IF NOT EXISTS makes it safe to run again. Two empty columns are added; no data changes.
-- (Orders don't get new columns: checkout copies "street, zone, sitio" into dropoff_street, the order's own copy.)

ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS zone varchar(50);
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS sitio varchar(100);
ALTER TABLE customer_addresses ALTER COLUMN street_address DROP NOT NULL;
