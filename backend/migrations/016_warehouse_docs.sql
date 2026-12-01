-- Draft documents. Stock moves only when a manager confirms, inside one transaction.
CREATE TABLE warehouse_docs (
  id           SERIAL PRIMARY KEY,
  number       TEXT NOT NULL UNIQUE,
  type         TEXT NOT NULL CHECK (type IN ('receipt', 'writeoff', 'adjustment')),
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'cancelled')),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  note         TEXT,
  created_by   INTEGER REFERENCES users(id),
  confirmed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX warehouse_docs_list_idx ON warehouse_docs (type, status, created_at DESC);

CREATE TABLE warehouse_doc_lines (
  id         SERIAL PRIMARY KEY,
  doc_id     INTEGER NOT NULL REFERENCES warehouse_docs(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty        INTEGER NOT NULL CHECK (qty <> 0),
  UNIQUE (doc_id, product_id)
);
