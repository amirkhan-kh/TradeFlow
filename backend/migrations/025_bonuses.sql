CREATE TABLE bonuses (
  id               SERIAL PRIMARY KEY,
  name             TEXT NOT NULL UNIQUE,
  kind             TEXT NOT NULL CHECK (kind IN ('product', 'discount')),
  product_id       INTEGER NOT NULL REFERENCES products(id),
  min_qty          INTEGER NOT NULL CHECK (min_qty > 0),
  bonus_product_id INTEGER REFERENCES products(id),
  bonus_qty        INTEGER,
  discount_pct     NUMERIC(5,2),
  active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'product' AND bonus_product_id IS NOT NULL AND bonus_qty > 0 AND discount_pct IS NULL)
    OR
    (kind = 'discount' AND discount_pct > 0 AND discount_pct <= 50 AND bonus_product_id IS NULL AND bonus_qty IS NULL)
  )
);

CREATE INDEX bonuses_match_idx ON bonuses (product_id, active, min_qty DESC);
