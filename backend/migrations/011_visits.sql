CREATE TABLE visits (
  id                 SERIAL PRIMARY KEY,
  agent_id           INTEGER NOT NULL REFERENCES users(id),
  client_id          INTEGER NOT NULL REFERENCES clients(id),
  planned_at         DATE NOT NULL,
  status             TEXT NOT NULL DEFAULT 'planned'
                       CHECK (status IN ('planned', 'done', 'skipped', 'failed')),
  outcome            TEXT,
  refusal_reason_id  INTEGER REFERENCES refusal_reasons(id),
  checkin_at         TIMESTAMPTZ,
  lat                DOUBLE PRECISION CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  lng                DOUBLE PRECISION CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180)),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agent_id, client_id, planned_at),
  CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE INDEX visits_planned_idx ON visits (planned_at DESC);
CREATE INDEX visits_agent_day_idx ON visits (agent_id, planned_at);
CREATE INDEX visits_status_idx ON visits (status);
CREATE INDEX visits_client_idx ON visits (client_id);
