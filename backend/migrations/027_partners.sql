CREATE TABLE partners (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  legal_name  TEXT,
  inn         TEXT,
  phone       TEXT,
  address     TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (inn IS NULL OR inn ~ '^(\d{9}|\d{14})$')
);

CREATE UNIQUE INDEX partners_inn_uidx ON partners (inn) WHERE inn IS NOT NULL;
