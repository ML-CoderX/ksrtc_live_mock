CREATE TABLE custom_stops (
  id text PRIMARY KEY,
  definition jsonb NOT NULL,
  is_custom boolean NOT NULL DEFAULT true CHECK (is_custom)
);
CREATE UNIQUE INDEX custom_stop_names ON custom_stops (lower(definition->>'name'));

