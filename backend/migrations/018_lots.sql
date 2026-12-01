-- Optional batches. Sum of lot qty for a product in a warehouse never exceeds stock.quantity.
-- Stock with no lot row is unlotted. FEFO consumes dated lots first.
CREATE TABLE lots (
  id           SERIAL PRIMARY KEY,
  product_id   INTEGER NOT NULL REFERENCES products(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  lot_code     TEXT NOT NULL,
  expires_at   DATE,
  qty          INTEGER NOT NULL CHECK (qty >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, warehouse_id, lot_code)
);
CREATE INDEX lots_fefo_idx ON lots (warehouse_id, product_id, expires_at);

ALTER TABLE stock_movements
  ADD COLUMN lot_id INTEGER REFERENCES lots(id);
CREATE INDEX stock_movements_lot_idx ON stock_movements (lot_id);

ALTER TABLE warehouse_doc_lines
  ADD COLUMN lot_code TEXT,
  ADD COLUMN expires_at DATE;
