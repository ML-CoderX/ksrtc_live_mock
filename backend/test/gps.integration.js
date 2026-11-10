import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { getPool, closePool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { PostgresTelemetryStore } from '../src/gps/store.js';
test('PostgreSQL telemetry: atomic latest state, sequence guard, restart recovery and two-hour retention', async () => {
  const client = await getPool().connect(),
    schema = 'gps_test_' + randomBytes(8).toString('hex');
  const scoped = {
    query: (...args) => client.query(...args),
    connect: async () => ({
      query: (...args) => client.query(...args),
      release() {},
    }),
  };
  const store = new PostgresTelemetryStore(scoped);
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await migrate(client);
    const row = (seq, hour) => ({
      packet: {
        deviceId: 'demo-test',
        packetSeq: seq,
        ts: `2026-11-07T${hour}:00:00Z`,
      },
      state: { busId: 'fleet-test' },
      receivedAt: '2026-11-07T10:00:00Z',
    });
    assert.equal(await store.save(row(1, '07')), true);
    assert.equal(await store.save(row(1, '07')), false);
    assert.equal(await store.save(row(2, '06')), false);
    assert.equal(await store.save(row(3, '10')), true);
    assert.equal((await store.load())[0].packet.packetSeq, 3);
    assert.equal((await client.query('SELECT * FROM gps_history')).rowCount, 1);
    assert.equal(
      (await new PostgresTelemetryStore(scoped).load())[0].state.busId,
      'fleet-test',
    );
  } finally {
    await client.query('SET search_path TO public');
    await client.query(`DROP SCHEMA ${schema} CASCADE`);
    client.release();
    await closePool();
  }
});
