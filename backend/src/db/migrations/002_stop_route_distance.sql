ALTER TABLE stops
  ADD COLUMN distance_from_start_km DOUBLE PRECISION;

-- Backfill existing seeded stops from their independently routed direction's legs.
-- Missing source legs leave non-origin stops NULL, so the NOT NULL step fails
-- transactionally rather than assigning an invented distance.
UPDATE stops AS s
SET distance_from_start_km = CASE WHEN s.sequence = 1 THEN 0 ELSE (
  SELECT SUM((item.leg->>'distanceMeters')::DOUBLE PRECISION) / 1000
  FROM routes AS r
  CROSS JOIN LATERAL jsonb_array_elements(r.direction_polylines->s.direction->'legs')
    WITH ORDINALITY AS item(leg, position)
  WHERE r.id = s.route_id AND item.position < s.sequence
) END;

ALTER TABLE stops
  ALTER COLUMN distance_from_start_km SET NOT NULL,
  ADD CONSTRAINT stops_distance_from_start_valid
    CHECK (distance_from_start_km >= 0 AND distance_from_start_km < 1000);
