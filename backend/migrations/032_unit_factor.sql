ALTER TABLE units
  ADD COLUMN factor INTEGER NOT NULL DEFAULT 1 CHECK (factor > 0);

ALTER TABLE order_items
  ADD COLUMN unit_name TEXT,
  ADD COLUMN entered_qty INTEGER;

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_entered_qty_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_entered_qty_check
  CHECK (entered_qty IS NULL OR entered_qty > 0);
