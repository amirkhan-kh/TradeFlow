-- Goods an agent holds outside the warehouse. A give is a stock out. A takeback is a stock in.
-- The warehouse ledger stays in stock_movements. This table is the agent's bag.

CREATE TABLE agent_stock (
  user_id INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE agent_allocations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  kind TEXT NOT NULL CHECK (kind IN ('give', 'takeback')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  note TEXT,
  occurred_on DATE NOT NULL,
  movement_id INTEGER NOT NULL REFERENCES stock_movements(id),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX agent_allocations_user_idx ON agent_allocations (user_id, occurred_on DESC, id DESC);
