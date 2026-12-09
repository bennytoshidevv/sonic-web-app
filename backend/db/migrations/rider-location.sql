-- Adds the rider's latest GPS point to deliveries ("See rider's location"), on a database that already has data,
-- WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset), which already has them.
--
-- Run once:  npm run db:migrate:rider-location
-- Safe to run again. Three empty columns are added: the app keeps working before and after (old code ignores them).

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS rider_latitude numeric(9,6);
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS rider_longitude numeric(9,6);
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS rider_location_at timestamptz;
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_rider_location_check;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_rider_location_check
  CHECK ((rider_latitude IS NULL) = (rider_longitude IS NULL) AND (rider_latitude IS NULL) = (rider_location_at IS NULL)
     AND (rider_latitude IS NULL OR (rider_latitude BETWEEN -90 AND 90 AND rider_longitude BETWEEN -180 AND 180)));
