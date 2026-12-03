-- Named price lists. A missing product row means the order uses products.price.
-- The chosen price is copied onto the order line, so later edits do not rewrite history.

CREATE TABLE price_lists (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE prices (
  list_id    INTEGER NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price      NUMERIC(14,2) NOT NULL CHECK (price >= 0),
  PRIMARY KEY (list_id, product_id)
);

ALTER TABLE clients ADD COLUMN price_list_id INTEGER REFERENCES price_lists(id) ON DELETE SET NULL;
CREATE INDEX clients_price_list_idx ON clients (price_list_id);
