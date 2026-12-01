-- Operating expenses. They reduce the rough P&L and leave cash.
-- Sales and cost of goods stay on orders; this table is only the expense side.

CREATE TABLE expenses (
  id         SERIAL PRIMARY KEY,
  spent_on   DATE NOT NULL,
  category   TEXT NOT NULL CHECK (category IN ('rent', 'salary', 'transport', 'other')),
  amount     NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  note       TEXT,
  user_id    INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX expenses_spent_idx ON expenses (spent_on DESC, id DESC);
