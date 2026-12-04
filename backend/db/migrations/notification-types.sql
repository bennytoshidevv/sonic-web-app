-- Adds the new notification types to a database that already has data, WITHOUT erasing it.
-- A fresh database just runs db/schema.sql (npm run db:reset), which already has them.
--
-- Run once (after db:migrate:v8 on a v7 database):  npm run db:migrate:notifications
-- IF NOT EXISTS makes it safe to run again. No tables or columns change.

ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'new_order';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'review';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'shift';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'petty_cash';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'settlement';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'savings';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'application';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'account';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'rates';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'store';
