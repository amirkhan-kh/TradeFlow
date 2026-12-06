ALTER TABLE orders
  ADD COLUMN bonus_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0;

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_bonus_discount_pct_check;
ALTER TABLE orders ADD CONSTRAINT orders_bonus_discount_pct_check
  CHECK (bonus_discount_pct >= 0 AND bonus_discount_pct <= 100);

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_discount_sum_check;
ALTER TABLE orders ADD CONSTRAINT orders_discount_sum_check
  CHECK (discount_pct + bonus_discount_pct <= 100);

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_line_kind_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_line_kind_check
  CHECK (line_kind IN ('sale', 'return', 'replace', 'bonus'));

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_bonus_price_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_bonus_price_check
  CHECK (line_kind <> 'bonus' OR price = 0);
