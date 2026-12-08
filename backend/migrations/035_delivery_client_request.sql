ALTER TABLE deliveries
  ADD COLUMN client_request_id TEXT NULL;

CREATE UNIQUE INDEX deliveries_client_request_id_uidx
  ON deliveries (client_request_id)
  WHERE client_request_id IS NOT NULL;
