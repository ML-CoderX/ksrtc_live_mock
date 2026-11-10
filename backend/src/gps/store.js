export class PostgresTelemetryStore {
  constructor(pool) {
    this.pool = pool;
  }
  async load() {
    const result = await this.pool.query(
      'SELECT packet,state,received_at AS "receivedAt" FROM gps_latest',
    );
    return result.rows;
  }
  async save({ packet, state, receivedAt }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO gps_latest(device_id,packet_seq,simulated_at,received_at,packet,state)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(device_id) DO UPDATE SET packet_seq=excluded.packet_seq,
        simulated_at=excluded.simulated_at,received_at=excluded.received_at,packet=excluded.packet,state=excluded.state
        WHERE gps_latest.packet_seq<excluded.packet_seq AND gps_latest.simulated_at<=excluded.simulated_at RETURNING device_id`,
        [
          packet.deviceId,
          packet.packetSeq,
          packet.ts,
          receivedAt,
          packet,
          state,
        ],
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(
        'INSERT INTO gps_history(device_id,packet_seq,simulated_at,received_at,packet) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
        [packet.deviceId, packet.packetSeq, packet.ts, receivedAt, packet],
      );
      await client.query(
        "DELETE FROM gps_history WHERE simulated_at < $1::timestamptz - interval '2 hours'",
        [packet.ts],
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
