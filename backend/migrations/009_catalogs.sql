CREATE TABLE product_categories (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_channels (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refusal_reasons (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('order', 'delivery', 'visit')),
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, kind)
);

CREATE TABLE return_reasons (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE photo_report_categories (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO product_categories (name)
SELECT DISTINCT trim(category) FROM products
WHERE category IS NOT NULL AND trim(category) <> ''
ORDER BY 1
ON CONFLICT (name) DO NOTHING;

ALTER TABLE products
  ADD COLUMN category_id INTEGER REFERENCES product_categories(id);
UPDATE products p
SET category_id = c.id
FROM product_categories c
WHERE p.category_id IS NULL AND p.category = c.name;
CREATE INDEX products_category_id_idx ON products (category_id);

INSERT INTO client_channels (name) VALUES
  ('Do''kon'),
  ('HoReCa'),
  ('Opt'),
  ('Supermarket'),
  ('Boshqa')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE clients
  ADD COLUMN channel_id INTEGER REFERENCES client_channels(id);
CREATE INDEX clients_channel_id_idx ON clients (channel_id);

INSERT INTO refusal_reasons (name, kind) VALUES
  ('Mijoz rad etdi', 'order'),
  ('Narx mos emas', 'order'),
  ('Kredit limiti', 'order'),
  ('Manzil topilmadi', 'delivery'),
  ('Mijoz yo''q', 'delivery'),
  ('Yopiq', 'delivery'),
  ('Tashrif bekor', 'visit'),
  ('Mijoz band', 'visit')
ON CONFLICT (name, kind) DO NOTHING;

INSERT INTO return_reasons (name) VALUES
  ('Yaroqsiz'),
  ('Muddati o''tgan'),
  ('Noto''g''ri tovar'),
  ('Orticha'),
  ('Mijoz rad etdi')
ON CONFLICT (name) DO NOTHING;

INSERT INTO photo_report_categories (name) VALUES
  ('Vitrina'),
  ('Narx yorlig''i'),
  ('POS material'),
  ('Raqobat'),
  ('Ombor')
ON CONFLICT (name) DO NOTHING;
