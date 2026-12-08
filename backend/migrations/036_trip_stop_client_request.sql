ALTER TABLE trip_stops
  ADD COLUMN client_request_id TEXT NULL;

CREATE UNIQUE INDEX trip_stops_client_request_id_uidx
  ON trip_stops (client_request_id)
  WHERE client_request_id IS NOT NULL;
