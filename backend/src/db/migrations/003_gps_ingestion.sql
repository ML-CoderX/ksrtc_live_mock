CREATE TABLE gps_latest (
 device_id TEXT PRIMARY KEY, packet_seq BIGINT NOT NULL,
 simulated_at TIMESTAMPTZ NOT NULL, received_at TIMESTAMPTZ NOT NULL,
 packet JSONB NOT NULL, state JSONB NOT NULL
);
CREATE TABLE gps_history (
 device_id TEXT NOT NULL, packet_seq BIGINT NOT NULL,
 simulated_at TIMESTAMPTZ NOT NULL, received_at TIMESTAMPTZ NOT NULL,
 packet JSONB NOT NULL, PRIMARY KEY(device_id, packet_seq)
);
CREATE INDEX gps_history_simulated_at ON gps_history(simulated_at);
