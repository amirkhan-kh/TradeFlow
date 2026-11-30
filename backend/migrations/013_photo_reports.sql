CREATE TABLE photo_reports (
  id           SERIAL PRIMARY KEY,
  visit_id     INTEGER REFERENCES visits(id) ON DELETE SET NULL,
  agent_id     INTEGER NOT NULL REFERENCES users(id),
  client_id    INTEGER NOT NULL REFERENCES clients(id),
  category_id  INTEGER NOT NULL REFERENCES photo_report_categories(id),
  caption      TEXT,
  storage_key  TEXT NOT NULL,
  mime_type    TEXT NOT NULL DEFAULT 'image/jpeg',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX photo_reports_created_idx ON photo_reports (created_at DESC);
CREATE INDEX photo_reports_agent_idx ON photo_reports (agent_id, created_at DESC);
CREATE INDEX photo_reports_client_idx ON photo_reports (client_id);
CREATE INDEX photo_reports_visit_idx ON photo_reports (visit_id);
CREATE INDEX photo_reports_category_idx ON photo_reports (category_id);
