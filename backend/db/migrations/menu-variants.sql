-- Sizes of one dish ("Americano (16oz)" and "Americano (22oz)" shown as one card) on a database that already has
-- data, WITHOUT erasing it. A fresh database just runs db/schema.sql (npm run db:reset).
--
-- Run once:  npm run db:migrate:variants        then fill them from the names: npm run tag:variants (-- --apply)
-- Safe to run again. Two empty columns are added: every item stays a single item until it is tagged.

ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS variant_group varchar(150);
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS variant_name varchar(50);
ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_variant_check;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_variant_check CHECK ((variant_group IS NULL) = (variant_name IS NULL));
