CREATE TABLE company_profile (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  legal_name   TEXT NOT NULL DEFAULT '',
  brand_name   TEXT NOT NULL DEFAULT 'TradeFlow',
  phone        TEXT,
  email        TEXT,
  address      TEXT,
  region_text  TEXT,
  director     TEXT,
  bank_details TEXT,
  inn          TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO company_profile (id, legal_name, brand_name)
VALUES (1, 'TradeFlow', 'TradeFlow');
