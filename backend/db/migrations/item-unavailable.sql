-- "Item not available" (decision Dec 10, 2026): on a database that already has data, WITHOUT erasing it.
-- A fresh database just runs db/schema.sql (npm run db:reset), which already has these.
--
-- Run once:  npm run db:migrate:item-unavailable
-- Safe to run again. Two empty columns and one empty table are added: the app keeps working before and after
-- (old code ignores them).

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unavailable_at timestamptz;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unavailable_by integer REFERENCES users (user_id);
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_unavailable_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_unavailable_check CHECK ((unavailable_at IS NULL) = (unavailable_by IS NULL));

CREATE TABLE IF NOT EXISTS order_item_changes (
  change_id      SERIAL PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES customer_orders (order_id),
  action         varchar(20) NOT NULL CHECK (action IN ('unavailable', 'available', 'removed', 'replaced')),
  item_name      varchar(150) NOT NULL,
  quantity       integer NOT NULL CHECK (quantity > 0),
  unit_price     numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  new_item_name  varchar(150),
  new_quantity   integer CHECK (new_quantity > 0),
  new_unit_price numeric(10,2) CHECK (new_unit_price >= 0),
  changed_by     integer NOT NULL REFERENCES users (user_id),
  changed_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((action = 'replaced') = (new_item_name IS NOT NULL AND new_quantity IS NOT NULL AND new_unit_price IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS order_item_changes_order_id_idx ON order_item_changes (order_id);

COMMENT ON TABLE order_items IS 'Associative: orders <-> menu_items (M:N) with frozen name and price. unavailable_at: the store did not have it; the order waits for the customer (continue without it, replace it, or cancel).';
COMMENT ON TABLE order_item_changes IS 'History of items the store did not have: reported, available after all, removed or replaced (who and when).';
