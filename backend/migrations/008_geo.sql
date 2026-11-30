ALTER TABLE clients
  ADD COLUMN lat DOUBLE PRECISION CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  ADD COLUMN lng DOUBLE PRECISION CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180));

ALTER TABLE warehouses
  ADD COLUMN lat DOUBLE PRECISION CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  ADD COLUMN lng DOUBLE PRECISION CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180));

-- Both coords set together, or both null (map pins need a pair).
ALTER TABLE clients
  ADD CONSTRAINT clients_lat_lng_pair CHECK ((lat IS NULL) = (lng IS NULL));
ALTER TABLE warehouses
  ADD CONSTRAINT warehouses_lat_lng_pair CHECK ((lat IS NULL) = (lng IS NULL));
