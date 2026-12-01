-- Order type: a sale, a shelf return, or an exchange.
-- Stock and client balance for the new types move in 6.4b; until then only `sale` can leave `new`.
ALTER TABLE orders
  ADD COLUMN type TEXT NOT NULL DEFAULT 'sale',
  ADD COLUMN return_reason_id INTEGER REFERENCES return_reasons(id);

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_type_check;
ALTER TABLE orders ADD CONSTRAINT orders_type_check
  CHECK (type IN ('sale', 'shelf_return', 'exchange'));

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_return_reason_check;
ALTER TABLE orders ADD CONSTRAINT orders_return_reason_check
  CHECK (
    (type = 'sale' AND return_reason_id IS NULL)
    OR (type IN ('shelf_return', 'exchange') AND return_reason_id IS NOT NULL)
  );

ALTER TABLE order_items
  ADD COLUMN line_kind TEXT NOT NULL DEFAULT 'sale';

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_line_kind_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_line_kind_check
  CHECK (line_kind IN ('sale', 'return', 'replace'));

CREATE INDEX IF NOT EXISTS orders_type_idx ON orders (type);
CREATE INDEX IF NOT EXISTS orders_return_reason_idx ON orders (return_reason_id);
