BEGIN;

ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS loyalty_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS loyalty_redeemed_points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loyalty_earned_points integer NOT NULL DEFAULT 0;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_total_check;
ALTER TABLE orders ADD CONSTRAINT orders_total_check CHECK (total >= 0);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_loyalty_redeemed_points_check;
ALTER TABLE orders ADD CONSTRAINT orders_loyalty_redeemed_points_check CHECK (loyalty_redeemed_points >= 0);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_loyalty_earned_points_check;
ALTER TABLE orders ADD CONSTRAINT orders_loyalty_earned_points_check CHECK (loyalty_earned_points >= 0);

CREATE TABLE IF NOT EXISTS loyalty_accounts (
  customer_id uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  points_balance integer NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  spend_progress numeric(12,2) NOT NULL DEFAULT 0 CHECK (spend_progress >= 0 AND spend_progress < 1000),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('redeemed', 'restored', 'earned')),
  points_change integer NOT NULL CHECK (points_change <> 0),
  eligible_spend numeric(12,2) NOT NULL DEFAULT 0 CHECK (eligible_spend >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, entry_type)
);
CREATE INDEX IF NOT EXISTS loyalty_ledger_customer_created_idx
  ON loyalty_ledger (customer_id, created_at DESC);

COMMIT;

