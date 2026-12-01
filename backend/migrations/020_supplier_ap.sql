-- Supplier accounts payable. Balance is what the company owes.
-- A confirmed receipt increases it, a confirmed supplier return and a payment decrease it.
-- ap_amount is frozen at confirm so a later cost edit does not rewrite history.

ALTER TABLE suppliers
  ADD COLUMN balance NUMERIC(14,2) NOT NULL DEFAULT 0;

ALTER TABLE warehouse_docs
  ADD COLUMN ap_amount NUMERIC(14,2) NOT NULL DEFAULT 0;

CREATE TABLE supplier_payments (
  id          SERIAL PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL CHECK (method IN ('cash', 'card', 'transfer')),
  note        TEXT,
  user_id     INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX supplier_payments_supplier_idx ON supplier_payments (supplier_id, created_at DESC);

UPDATE warehouse_docs d
SET ap_amount = (CASE WHEN d.type = 'supplier_return' THEN -1 ELSE 1 END) * COALESCE((
  SELECT ROUND(SUM(l.qty * p.cost)::numeric, 2)
  FROM warehouse_doc_lines l
  JOIN products p ON p.id = l.product_id
  WHERE l.doc_id = d.id
), 0)
WHERE d.status = 'confirmed'
  AND d.supplier_id IS NOT NULL
  AND d.type IN ('receipt', 'supplier_return');

UPDATE suppliers s
SET balance = COALESCE((
  SELECT SUM(d.ap_amount) FROM warehouse_docs d
  WHERE d.supplier_id = s.id AND d.status = 'confirmed'
), 0);
