ALTER TABLE boarding_reminders
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'boarding'
    CHECK (kind IN ('boarding', 'alighting'));

ALTER TABLE boarding_reminders
  DROP CONSTRAINT boarding_reminders_owner_token_trip_id_origin_id_destinatio_key,
  ADD CONSTRAINT boarding_reminders_kind_per_journey
    UNIQUE (owner_token, trip_id, origin_id, destination_id, kind);
