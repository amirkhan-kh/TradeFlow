CREATE TABLE agent_locations (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lat          DOUBLE PRECISION NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng          DOUBLE PRECISION NOT NULL CHECK (lng >= -180 AND lng <= 180),
  accuracy_m   DOUBLE PRECISION CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  battery_pct  SMALLINT CHECK (battery_pct IS NULL OR (battery_pct >= 0 AND battery_pct <= 100)),
  status       TEXT NOT NULL DEFAULT 'online'
                 CHECK (status IN ('online', 'waiting', 'offline', 'sleeping')),
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX agent_locations_status_idx ON agent_locations (status);
CREATE INDEX agent_locations_recorded_idx ON agent_locations (recorded_at DESC);
