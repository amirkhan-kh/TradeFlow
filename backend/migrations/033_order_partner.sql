ALTER TABLE orders
  ADD COLUMN partner_id INTEGER NULL REFERENCES partners(id);

CREATE INDEX orders_partner_idx ON orders (partner_id) WHERE partner_id IS NOT NULL;
