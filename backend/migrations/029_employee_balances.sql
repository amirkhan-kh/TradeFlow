-- Cash the employee holds for the company. Not client debt, not stock, not an expense.
-- kind in raises the balance. kind out lowers it and cannot pass zero.

CREATE TABLE employee_ledger (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  note TEXT,
  occurred_on DATE NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX employee_ledger_user_idx ON employee_ledger (user_id, occurred_on DESC, id DESC);
