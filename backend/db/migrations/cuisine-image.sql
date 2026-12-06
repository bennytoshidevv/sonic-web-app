-- Adds a photo to each food category (the tabs on the customer Home page), on a database that already has data,
-- WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset), which already has it.
--
-- Run once:  npm run db:migrate:cuisine-image
-- IF NOT EXISTS makes it safe to run again. One empty column is added: staff upload the photos
-- in Restaurants > Food categories. Until then a tab shows a plain icon.

ALTER TABLE cuisine_types ADD COLUMN IF NOT EXISTS image_url varchar(255);
