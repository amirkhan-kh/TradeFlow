ALTER TABLE orders
  ADD COLUMN client_request_id TEXT NULL;

CREATE UNIQUE INDEX orders_client_request_id_uidx
  ON orders (client_request_id)
  WHERE client_request_id IS NOT NULL;
