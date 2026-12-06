CREATE TABLE team_tasks (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT,
  assignee_id INTEGER NOT NULL REFERENCES users(id),
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  due_on DATE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX team_tasks_assignee_idx ON team_tasks (assignee_id, status);
