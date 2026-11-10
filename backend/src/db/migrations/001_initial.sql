CREATE TABLE operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('KSRTC', 'PRIVATE'))
);

CREATE TABLE routes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  polyline JSONB NOT NULL CHECK (jsonb_typeof(polyline) = 'object' AND polyline->>'type' = 'LineString'),
  distance_km DOUBLE PRECISION NOT NULL CHECK (distance_km > 0 AND distance_km < 1000),
  direction_polylines JSONB NOT NULL CHECK (jsonb_typeof(direction_polylines) = 'object'),
  provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'object')
);

CREATE TABLE stops (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES routes(id),
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  direction TEXT NOT NULL CHECK (direction IN ('SOUTHBOUND', 'NORTHBOUND')),
  source_stop_id TEXT NOT NULL,
  provenance JSONB NOT NULL CHECK (jsonb_typeof(provenance) = 'object'),
  UNIQUE (route_id, direction, sequence),
  UNIQUE (route_id, direction, source_stop_id)
);

CREATE TABLE buses (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL REFERENCES operators(id),
  route_id TEXT NOT NULL REFERENCES routes(id),
  number TEXT NOT NULL UNIQUE,
  service_type TEXT NOT NULL CHECK (service_type IN ('FAST', 'ORDINARY')),
  direction TEXT NOT NULL CHECK (direction IN ('SOUTHBOUND', 'NORTHBOUND')),
  scheduled_departure TIME WITHOUT TIME ZONE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'ACTIVE', 'LAYOVER', 'OUT_OF_SERVICE')),
  trip_duration_minutes INTEGER NOT NULL CHECK (trip_duration_minutes BETWEEN 20 AND 180),
  driver_pin_hash TEXT NOT NULL
);

CREATE TABLE trips (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bus_id TEXT NOT NULL REFERENCES buses(id),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  CHECK (ended_at IS NULL OR ended_at >= started_at),
  CHECK ((status = 'ACTIVE' AND ended_at IS NULL) OR (status <> 'ACTIVE' AND ended_at IS NOT NULL))
);

CREATE UNIQUE INDEX one_active_trip_per_bus ON trips (bus_id) WHERE status = 'ACTIVE';
CREATE INDEX trips_by_bus_started ON trips (bus_id, started_at DESC);
CREATE INDEX buses_by_route_direction ON buses (route_id, direction);
