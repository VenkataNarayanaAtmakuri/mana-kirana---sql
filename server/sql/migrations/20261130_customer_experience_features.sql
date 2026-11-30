BEGIN;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'preparing', 'ready', 'collected', 'rejected', 'cancelled'));

CREATE TABLE IF NOT EXISTS back_in_stock_subscriptions (
  customer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, product_id)
);
CREATE INDEX IF NOT EXISTS back_in_stock_product_idx
  ON back_in_stock_subscriptions (product_id);

CREATE TABLE IF NOT EXISTS substitution_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id uuid REFERENCES order_items(id) ON DELETE SET NULL,
  customer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  proposed_product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  original_name text NOT NULL,
  original_unit_price numeric(12,2) NOT NULL CHECK (original_unit_price >= 0),
  proposed_name text NOT NULL,
  proposed_emoji text NOT NULL DEFAULT '🛍️',
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  proposed_unit_price numeric(12,2) NOT NULL CHECK (proposed_unit_price > 0),
  proposed_line_total numeric(12,2) NOT NULL CHECK (proposed_line_total >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS substitution_one_pending_per_item_idx
  ON substitution_proposals (order_item_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS substitution_order_created_idx
  ON substitution_proposals (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_ratings (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_ratings_customer_created_idx
  ON order_ratings (customer_id, created_at DESC);

COMMIT;
