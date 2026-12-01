-- Suppliers. A receipt may name one. A supplier return is a warehouse doc
-- that takes stock out. Payable balance is not written here (task 6.5a).
CREATE TABLE suppliers (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT,
  inn        TEXT,
  address    TEXT,
  note       TEXT,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX suppliers_name_idx ON suppliers (name);

ALTER TABLE warehouse_docs
  ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id);
CREATE INDEX warehouse_docs_supplier_idx ON warehouse_docs (supplier_id);

ALTER TABLE warehouse_docs DROP CONSTRAINT warehouse_docs_type_check;
ALTER TABLE warehouse_docs ADD CONSTRAINT warehouse_docs_type_check
  CHECK (type IN ('receipt', 'writeoff', 'adjustment', 'supplier_return'));
