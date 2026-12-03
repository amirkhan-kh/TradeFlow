-- One supervisor per agent. KPI rows are the editable plan for a role metric.
-- plan_source monthly_plan uses users.monthly_plan; manual uses kpi_definitions.plan.

CREATE TABLE manager_agents (
  supervisor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (supervisor_id, agent_id),
  UNIQUE (agent_id)
);

CREATE TABLE kpi_definitions (
  id          SERIAL PRIMARY KEY,
  role        TEXT NOT NULL CHECK (role IN ('agent', 'courier', 'manager')),
  metric      TEXT NOT NULL,
  plan_source TEXT NOT NULL CHECK (plan_source IN ('manual', 'monthly_plan')),
  plan        NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (plan >= 0),
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (role, metric)
);

INSERT INTO kpi_definitions (role, metric, plan_source, plan) VALUES
  ('agent', 'revenue', 'monthly_plan', 0),
  ('agent', 'orders', 'manual', 0),
  ('agent', 'visits', 'manual', 0),
  ('courier', 'delivered', 'manual', 0),
  ('courier', 'failed', 'manual', 0),
  ('manager', 'team_revenue', 'manual', 0),
  ('manager', 'team_orders', 'manual', 0);
