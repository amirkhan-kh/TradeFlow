CREATE TABLE units (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO units (name)
SELECT DISTINCT trim(unit) FROM products
WHERE unit IS NOT NULL AND trim(unit) <> ''
ON CONFLICT (name) DO NOTHING;

INSERT INTO units (name) VALUES
  ('dona'),
  ('kg'),
  ('litr'),
  ('quti'),
  ('blok'),
  ('qop'),
  ('paket')
ON CONFLICT (name) DO NOTHING;
