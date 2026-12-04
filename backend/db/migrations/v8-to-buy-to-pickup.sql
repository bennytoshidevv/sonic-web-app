-- Upgrades an existing ERD v7 database to v8 ("to buy" and "to pickup" stores) WITHOUT erasing data.
-- Use it on a database that already has real data. A fresh database just runs db/schema.sql (npm run db:reset).
--
-- Run once:  npm run db:migrate:v8
-- Every existing store becomes "to buy" (the default), and every existing order keeps being handled as
-- "to buy". Switch a store to "to pickup" on the operator Restaurants page afterwards.
-- Everything runs in one transaction: if one step fails, nothing is changed.

BEGIN;

CREATE TYPE fulfillment_type AS ENUM ('to_buy', 'to_pickup');

ALTER TABLE restaurants
  ADD COLUMN fulfillment_type fulfillment_type NOT NULL DEFAULT 'to_buy',
  ADD COLUMN messenger_link varchar(255) CHECK (messenger_link LIKE 'https://%');

-- Old orders get 'to_buy' through a temporary default; new orders always copy the store's type at checkout.
ALTER TABLE order_restaurants
  ADD COLUMN fulfillment_type fulfillment_type NOT NULL DEFAULT 'to_buy',
  ADD COLUMN sent_to_store_at timestamptz,
  ADD COLUMN sent_to_store_by integer REFERENCES users (user_id),
  ADD CHECK (fulfillment_type = 'to_pickup' OR (sent_to_store_at IS NULL AND sent_to_store_by IS NULL)),
  ADD CHECK ((sent_to_store_at IS NULL) = (sent_to_store_by IS NULL));
ALTER TABLE order_restaurants ALTER COLUMN fulfillment_type DROP DEFAULT;

COMMENT ON TABLE restaurants IS 'Partner restaurants. Managed by operators (restaurants do not log in). fulfillment_type: to_buy = the rider orders and pays at the store; to_pickup = Sonic sends the order by Messenger (messenger_link) and the rider picks it up.';
COMMENT ON TABLE order_restaurants IS 'Associative: orders <-> restaurants (M:N). One primary store plus any number of extra stores. fulfillment_type is copied from the store at checkout; sent_to_store_at/_by record the Messenger hand-off (to_pickup only). Order type is calculated: any to_pickup store makes the whole order to_pickup.';

COMMIT;
