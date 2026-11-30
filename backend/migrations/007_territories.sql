CREATE TABLE territories (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  code       TEXT UNIQUE,
  parent_id  INTEGER REFERENCES territories(id) ON DELETE SET NULL,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX territories_name_idx ON territories (name);
CREATE INDEX territories_active_idx ON territories (active) WHERE active;

-- Distinct free-text regions become master rows (clients + users).
INSERT INTO territories (name)
SELECT DISTINCT trim(r.region)
FROM (
  SELECT region FROM clients WHERE region IS NOT NULL AND trim(region) <> ''
  UNION
  SELECT region FROM users WHERE region IS NOT NULL AND trim(region) <> ''
) r
ORDER BY 1;

ALTER TABLE clients
  ADD COLUMN territory_id INTEGER REFERENCES territories(id);
UPDATE clients c
SET territory_id = t.id
FROM territories t
WHERE c.territory_id IS NULL AND c.region = t.name;
CREATE INDEX clients_territory_idx ON clients (territory_id);

ALTER TABLE users
  ADD COLUMN territory_id INTEGER REFERENCES territories(id);
UPDATE users u
SET territory_id = t.id
FROM territories t
WHERE u.territory_id IS NULL AND u.region = t.name;
CREATE INDEX users_territory_idx ON users (territory_id);
