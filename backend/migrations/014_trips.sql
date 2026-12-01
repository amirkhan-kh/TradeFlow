CREATE TABLE trips (
  id            SERIAL PRIMARY KEY,
  number        TEXT NOT NULL UNIQUE,
  trip_date     DATE NOT NULL,
  courier_id    INTEGER NOT NULL REFERENCES users(id),
  vehicle       TEXT,
  status        TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'on_route', 'done', 'cancelled')),
  warehouse_id  INTEGER REFERENCES warehouses(id),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trip_stops (
  id           SERIAL PRIMARY KEY,
  trip_id      INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL CHECK (position >= 1),
  delivery_id  INTEGER NOT NULL REFERENCES deliveries(id),
  status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'done', 'failed')),
  note         TEXT,
  UNIQUE (trip_id, position),
  UNIQUE (trip_id, delivery_id)
);

-- One delivery may sit on only one active (draft / on_route) trip.
CREATE UNIQUE INDEX trip_stops_delivery_active_uidx
  ON trip_stops (delivery_id)
  WHERE status = 'pending';

CREATE INDEX trips_date_idx ON trips (trip_date DESC);
CREATE INDEX trips_courier_idx ON trips (courier_id, trip_date DESC);
CREATE INDEX trips_status_idx ON trips (status);
CREATE INDEX trip_stops_trip_idx ON trip_stops (trip_id, position);
