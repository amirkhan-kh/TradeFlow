ALTER TABLE payments
  ADD COLUMN client_request_id TEXT NULL;

CREATE UNIQUE INDEX payments_client_request_id_uidx
  ON payments (client_request_id)
  WHERE client_request_id IS NOT NULL;
