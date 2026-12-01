import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { getPool, closePool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { verifyPin } from '../src/db/pin.js';

test('real PostgreSQL: migrations, seed idempotency, constraints and transactional rollback (isolated schema)', async () => {
  const client = await getPool().connect();
  const schema = `karavali_test_${randomBytes(8).toString('hex')}`;
  const fixture = JSON.parse(
    await readFile(
      new URL('./fixtures/terminal-route.json', import.meta.url),
      'utf8',
    ),
  );
  const snapshot = async () => {
    const result = {};
    for (const table of ['operators', 'routes', 'stops', 'buses', 'trips'])
      result[table] = (
        await client.query(`SELECT * FROM ${table} ORDER BY id`)
      ).rows;
    return result;
  };
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    const migrationNames = await migrate(client);
    await migrate(client);
    assert.equal(
      (await client.query('SELECT * FROM schema_migrations')).rowCount,
      migrationNames.length,
    );
    assert.equal(
      (await seed(client, fixture, '2468', { onlyIfEmpty: true })).buses,
      22,
    );
    await client.query(
      "INSERT INTO custom_stops(id,definition) VALUES('custom-test',$1)",
      [{ name: 'Demo halt' }],
    );
    const first = await snapshot();
    assert.equal(
      await seed(client, fixture, '1357', { onlyIfEmpty: true }),
      null,
    );
    assert.deepEqual(
      await snapshot(),
      first,
      'Startup preserves populated data.',
    );
    assert.ok(
      first.stops.every((stop) => Number.isFinite(stop.distance_from_start_km)),
    );
    // Exercise upgrading an existing seeded database, not just an empty schema.
    await client.query('ALTER TABLE stops DROP COLUMN distance_from_start_km');
    await client.query(
      "DELETE FROM schema_migrations WHERE name='002_stop_route_distance.sql'",
    );
    await migrate(client);
    assert.deepEqual(
      await snapshot(),
      first,
      'Migration backfill must preserve source-derived per-direction distances.',
    );
    await seed(client, fixture, '2468');
    assert.deepEqual(
      await snapshot(),
      first,
      'Running seed twice must preserve every row, including existing PIN hashes.',
    );
    assert.equal(first.operators.length, 1);
    assert.equal(first.routes.length, 1);
    assert.equal(
      first.stops.length,
      4,
      'This fixture has TWO terminals × TWO directions, not the unapproved full 17-stop route.',
    );
    assert.equal(first.buses.length, 22);
    assert.equal(first.trips.length, 0);
    assert.equal(await verifyPin('2468', first.buses[0].driver_pin_hash), true);
    await assert.rejects(
      client.query(
        "INSERT INTO operators (id,name,type) VALUES ('invalid','Invalid','OTHER')",
      ),
      { code: '23514' },
    );
    await assert.rejects(
      client.query(
        "INSERT INTO trips (bus_id,started_at,status) VALUES ('missing-bus',now(),'ACTIVE')",
      ),
      { code: '23503' },
    );
    await client.query(
      "INSERT INTO trips (bus_id,started_at,status) VALUES ('fleet-01',now(),'ACTIVE')",
    );
    await assert.rejects(
      client.query(
        "INSERT INTO trips (bus_id,started_at,status) VALUES ('fleet-01',now(),'ACTIVE')",
      ),
      { code: '23505' },
    );
    await seed(client, fixture, '2468');
    assert.deepEqual(
      await snapshot(),
      first,
      'Reseeding must return demo trips and buses to the known state.',
    );
    assert.equal(
      (await client.query('SELECT * FROM custom_stops')).rowCount,
      1,
    );
    const faulty = {
      query(text, values) {
        if (text.includes('INSERT INTO buses'))
          throw new Error('Injected failure after stop replacement');
        return client.query(text, values);
      },
    };
    await assert.rejects(seed(faulty, fixture, '2468'), /Injected failure/);
    assert.deepEqual(
      await snapshot(),
      first,
      'Partial seeds must roll back completely.',
    );
  } finally {
    await client.query('ROLLBACK');
    await client.query('SET search_path TO public');
    // Identifier is generated from a fixed prefix and hex bytes; only this test-owned schema is dropped.
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    client.release();
    await closePool();
  }
});
