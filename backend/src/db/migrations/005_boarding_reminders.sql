CREATE TABLE boarding_push_keys (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL
);

CREATE TABLE boarding_reminders (
  id UUID PRIMARY KEY,
  owner_token TEXT NOT NULL,
  bus_id TEXT NOT NULL,
  trip_id TEXT NOT NULL,
  origin_id TEXT NOT NULL,
  destination_id TEXT NOT NULL,
  origin_name TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  bus_number TEXT NOT NULL,
  subscription JSONB,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'cancelled', 'expired', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_token, trip_id, origin_id, destination_id)
);

CREATE INDEX boarding_reminders_pending ON boarding_reminders (retry_at)
  WHERE status = 'pending';
