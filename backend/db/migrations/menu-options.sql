-- Choices on menu items (decision Dec 14, 2026): flavor, drink type, sides, add-ons, set per item by staff.
-- New tables menu_option_groups, menu_options, order_item_options; order_items may now hold the same item twice
-- (different choices), so its UNIQUE (order_id, item_id) goes. Safe to run twice. Supabase: back up first, run BEFORE merging.
CREATE TABLE IF NOT EXISTS menu_option_groups (
  group_id     SERIAL PRIMARY KEY,
  item_id      integer NOT NULL REFERENCES menu_items (item_id),
  name         varchar(60) NOT NULL,
  min_choices  integer NOT NULL DEFAULT 0,
  max_choices  integer NOT NULL DEFAULT 1,
  sort_order   integer NOT NULL DEFAULT 0,
  CONSTRAINT menu_option_groups_choices_check CHECK (min_choices >= 0 AND max_choices >= 1 AND min_choices <= max_choices)
);

CREATE TABLE IF NOT EXISTS menu_options (
  option_id    SERIAL PRIMARY KEY,
  group_id     integer NOT NULL REFERENCES menu_option_groups (group_id) ON DELETE CASCADE,
  name         varchar(60) NOT NULL,
  extra_price  numeric(10,2) NOT NULL DEFAULT 0 CHECK (extra_price >= 0),
  is_available boolean NOT NULL DEFAULT true,
  sort_order   integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS order_item_options (
  order_item_option_id SERIAL PRIMARY KEY,
  order_item_id integer NOT NULL REFERENCES order_items (order_item_id) ON DELETE CASCADE,
  option_id     integer REFERENCES menu_options (option_id) ON DELETE SET NULL,
  group_name    varchar(60) NOT NULL,
  option_name   varchar(60) NOT NULL,
  extra_price   numeric(10,2) NOT NULL CHECK (extra_price >= 0)
);

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_order_id_item_id_key;

COMMENT ON TABLE menu_option_groups IS 'Choice groups of a menu item (flavor, drink type, sides, add-ons): pick 1 or up to max_choices; min_choices >= 1 = required.';
COMMENT ON TABLE menu_options IS 'One choice of a group, with its extra price (0 = free).';
COMMENT ON TABLE order_item_options IS 'Choices picked on an order line, frozen at checkout; included in order_items.unit_price.';
COMMENT ON TABLE order_items IS 'Associative: orders <-> menu_items (M:N) with frozen name and price (unit_price = item price + picked choices). unavailable_at: the store did not have it; the order waits for the customer (continue without it, replace it, or cancel).';
