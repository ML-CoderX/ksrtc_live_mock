import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { getPool, closePool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import {
  loadPushKeys,
  remindersRouter,
  reminderWorker,
} from '../src/api/reminders.js';

test('boarding reminders are browser scoped, follow the selected trip and send once', async () => {
  const client = await getPool().connect();
  const schema = 'reminder_test_' + randomUUID().replaceAll('-', '');
  const pool = {
    query: (...args) => client.query(...args),
    connect: async () => ({
      query: (...args) => client.query(...args),
      release() {},
    }),
  };
  const timestamp = new Date().toISOString();
  const stops = [
    { id: 'start', name: 'Start', distance_from_start_km: 0 },
    { id: 'shiroor', name: 'Shiroor', distance_from_start_km: 10 },
    { id: 'trasi', name: 'Trasi', distance_from_start_km: 37 },
    { id: 'kundapur', name: 'Kundapur', distance_from_start_km: 50 },
  ];
  const bus = {
    busId: 'fleet-01',
    tripId: 'fleet-01:1:0',
    direction: 'SOUTHBOUND',
    number: 'KA 47 0001',
    operatorType: 'KSRTC',
    status: 'WAITING_AT_TERMINAL',
    updatedAt: timestamp,
    simulatedAt: timestamp,
    distanceAlongRouteKm: 0,
    stopTimes: {
      shiroor: { etaRange: { minMinutes: 11, maxMinutes: 15 } },
      kundapur: { etaRange: { minMinutes: 50, maxMinutes: 55 } },
    },
  };
  const fasterBuses = Array.from({ length: 3 }, (_, index) => ({
    ...bus,
    busId: 'fleet-0' + (index + 2),
    tripId: 'alternate-' + index,
    stopTimes: {
      ...bus.stopTimes,
      shiroor: { etaRange: { minMinutes: 1, maxMinutes: 3 } },
    },
  }));
  const fleet = {
    connected: true,
    snapshot: () => ({
      buses: [bus, ...fasterBuses],
      stops: { SOUTHBOUND: stops },
      speedMultiplier: 60,
    }),
  };
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/reminder-test',
    keys: { auth: 'A'.repeat(22), p256dh: 'B' + 'A'.repeat(86) },
  };
  let server;
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await migrate(client);
    const keys = await loadPushKeys(pool);
    assert.deepEqual(await loadPushKeys(pool), keys);
    server = createServer(
      createApp({
        remindersApi: remindersRouter({ pool, keys, fleetSource: fleet }),
      }),
    );
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/reminders';
    const token = randomUUID();
    const headers = {
      'X-Reminder-Token': token,
      'Content-Type': 'application/json',
    };
    const list = async () => (await fetch(url, { headers })).json();
    const save = (target = subscription, kind) =>
      fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: 'shiroor',
          to: 'kundapur',
          busId: bus.busId,
          tripId: bus.tripId,
          subscription: target,
          kind,
        }),
      });
    assert.deepEqual(await (await fetch(url + '/key')).json(), {
      publicKey: keys.public_key,
    });
    assert.equal((await fetch(url)).status, 401);
    assert.equal(
      (await save({ ...subscription, endpoint: 'https://127.0.0.1' })).status,
      400,
    );
    const first = await save();
    assert.equal(first.status, 201);
    const { id } = await first.json();
    assert.equal((await (await save()).json()).id, id);
    const other = { 'X-Reminder-Token': randomUUID() };
    await fetch(url + '/' + id, { method: 'DELETE', headers: other });
    assert.deepEqual(await (await fetch(url, { headers: other })).json(), []);
    assert.equal((await list())[0].status, 'pending');

    const sends = [];
    const worker = reminderWorker({
      pool,
      keys,
      fleetSource: fleet,
      send: async (_subscription, payload, options) =>
        sends.push({ ...JSON.parse(payload), ttl: options.TTL }),
    });
    await worker.tick();
    bus.status = 'RUNNING';
    bus.stopTimes.shiroor.etaRange = { minMinutes: 10, maxMinutes: 14 };
    fleet.connected = false;
    await worker.tick();
    fleet.connected = true;
    bus.updatedAt = new Date(Date.now() - 91000).toISOString();
    await worker.tick();
    assert.equal(sends.length, 0);
    bus.updatedAt = timestamp;
    bus.stopTimes.shiroor.etaRange = { minMinutes: 18, maxMinutes: 25 };
    await worker.tick();
    assert.equal(sends.length, 0);
    bus.stopTimes.shiroor.etaRange = { minMinutes: 10, maxMinutes: 14 };
    await Promise.all([worker.tick(), worker.tick()]);
    await worker.tick();
    assert.equal(sends.length, 1);
    assert.equal(sends[0].tripId, bus.tripId);
    assert.equal(sends[0].ttl, 14);
    assert.match(sends[0].body, /Shiroor.*Kundapur.*10–14 simulated min/);
    assert.match(sends[0].kn.body, /ಶಿರೂರು.*ಕುಂದಾಪುರ.*10–14/);
    assert.equal((await list())[0].status, 'sent');
    assert.equal(
      (await fetch(url + '/' + id, { method: 'DELETE', headers })).status,
      409,
    );
    assert.equal(
      (await client.query('SELECT subscription FROM boarding_reminders'))
        .rows[0].subscription,
      null,
    );

    bus.tripId = 'fleet-01:1:1';
    const next = await (await save()).json();
    await fetch(url + '/' + next.id, { method: 'DELETE', headers });
    await worker.tick();
    assert.equal(sends.length, 1);
    assert.equal((await list()).length, 1);

    const rearmed = await save();
    assert.equal(rearmed.status, 201);
    bus.tripId = 'fleet-01:2:0';
    await worker.tick();
    assert.equal(sends.length, 1);
    assert.equal(
      (await list()).find((item) => item.id === next.id).status,
      'expired',
    );

    bus.stopTimes.shiroor.etaRange = { minMinutes: 3, maxMinutes: 7 };
    bus.distanceAlongRouteKm = 10;
    bus.dwellingStopId = 'shiroor';
    assert.equal((await save()).status, 201);
    await worker.tick();
    assert.match(sends[1].body, /is at Shiroor now/);
    assert.match(sends[1].kn.body, /ಈಗ ಶಿರೂರು/);
    assert.equal(sends[1].ttl, 5);

    bus.tripId = 'fleet-01:2:1';
    assert.equal((await save()).status, 201);
    bus.dwellingStopId = null;
    bus.distanceAlongRouteKm = 10.2;
    await worker.tick();
    assert.equal(sends.length, 2);
    assert.equal((await list())[0].status, 'expired');

    const getOff = () => save(subscription, 'alighting');
    bus.tripId = 'fleet-01:2:2';
    bus.distanceAlongRouteKm = 5;
    assert.equal((await getOff()).status, 409);
    const pickup = await (await save()).json();
    bus.distanceAlongRouteKm = 12;
    const armed = await getOff();
    assert.equal(armed.status, 201);
    const alert = await armed.json();
    assert.equal(alert.kind, 'alighting');
    assert.equal((await (await getOff()).json()).id, alert.id);
    assert.notEqual(pickup.id, alert.id);
    assert.equal(
      (await list()).find((item) => item.id === pickup.id).kind,
      'boarding',
    );
    await worker.tick();
    bus.distanceAlongRouteKm = 37;
    bus.dwellingStopId = 'trasi';
    await worker.tick();
    assert.equal(sends.length, 2);

    bus.distanceAlongRouteKm = 38;
    bus.dwellingStopId = null;
    fleet.connected = false;
    await worker.tick();
    fleet.connected = true;
    bus.updatedAt = new Date(Date.now() - 91000).toISOString();
    await worker.tick();
    assert.equal(sends.length, 2);
    bus.updatedAt = new Date().toISOString();
    await worker.tick();
    await worker.tick();
    assert.equal(sends.length, 3);
    assert.equal(sends[2].title, 'Karavali get-off reminder');
    assert.match(sends[2].body, /Kundapur is next/);
    assert.match(sends[2].kn.body, /ಮುಂದಿನ ನಿಲ್ದಾಣ ಕುಂದಾಪುರ/);
    assert.equal(sends[2].tripId, bus.tripId);

    bus.tripId = 'fleet-01:2:3';
    const immediate = await getOff();
    assert.equal(immediate.status, 201);
    await worker.tick();
    assert.equal(sends.length, 4);

    bus.tripId = 'fleet-01:2:4';
    const cancelled = await (await getOff()).json();
    await fetch(url + '/' + cancelled.id, { method: 'DELETE', headers });
    await worker.tick();
    assert.equal(sends.length, 4);

    bus.tripId = 'fleet-01:2:5';
    const missed = await (await getOff()).json();
    fleet.connected = false;
    await worker.tick();
    bus.distanceAlongRouteKm = 50;
    fleet.connected = true;
    await worker.tick();
    assert.equal(sends.length, 4);
    assert.equal(
      (await list()).find((item) => item.id === missed.id).status,
      'expired',
    );

    bus.tripId = 'fleet-01:2:6';
    bus.distanceAlongRouteKm = 38;
    const turnaround = await (await getOff()).json();
    bus.tripId = 'fleet-01:2:7';
    bus.direction = 'NORTHBOUND';
    await worker.tick();
    assert.equal(sends.length, 4);
    assert.equal(
      (await list()).find((item) => item.id === turnaround.id).status,
      'expired',
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await client.query('SET search_path TO public');
    await client.query(`DROP SCHEMA ${schema} CASCADE`);
    client.release();
    await closePool();
  }
});
