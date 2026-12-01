import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { freshness } from '../gps/ingestion.js';
import { planJourney } from './plan.js';
import { rideProgress } from '../../../shared/ride.js';
import { t } from '../../../shared/i18n.js';

const leadMinutes = 10;
const ownerPattern = /^[0-9a-f-]{36}$/i;
const publicFields = `id, bus_id AS "busId", trip_id AS "tripId",
  origin_id AS "from", destination_id AS "to", origin_name AS "fromName",
  destination_name AS "toName", bus_number AS "number", status, kind`;

// Only send subscriptions to browser-operated push services. web-push does
// not follow redirects, so an endpoint cannot redirect to a local service.
const pushHosts = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

export function validSubscription(value) {
  if (typeof value?.endpoint !== 'string' || value.endpoint.length > 2048)
    return false;
  let url;
  try {
    url = new URL(value.endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.hash &&
    pushHosts.some(
      (host) => url.hostname === host || url.hostname.endsWith('.' + host),
    ) &&
    typeof value.keys?.p256dh === 'string' &&
    /^B[A-Za-z0-9_-]{86}$/.test(value.keys.p256dh) &&
    typeof value.keys?.auth === 'string' &&
    /^[A-Za-z0-9_-]{22}$/.test(value.keys.auth)
  );
}

function planForBus(snapshot, { from, to, busId, tripId }, now) {
  return planJourney(
    {
      ...snapshot,
      buses: snapshot.buses.filter(
        (bus) => bus.busId === busId && bus.tripId === tripId,
      ),
    },
    { from, to, limit: 1 },
    now,
  );
}

export function boardingDecision(snapshot, reminder, now = Date.now()) {
  const bus = snapshot.buses.find((bus) => bus.busId === reminder.busId);
  if (!bus || freshness(bus.updatedAt, now).state === 'Stale')
    return { status: 'pending' };
  const plan = planForBus(snapshot, reminder, now);
  const option = plan.results?.[0];
  if (!option) return { status: 'expired' };
  return option.pickup.minMinutes <= leadMinutes
    ? { status: 'due', option, fromName: plan.from.name, toName: plan.to.name }
    : { status: 'pending' };
}

function alightingDecision(snapshot, reminder, now = Date.now()) {
  const bus = snapshot.buses.find((bus) => bus.busId === reminder.busId);
  if (!bus || freshness(bus.updatedAt, now).state !== 'Fresh')
    return { status: 'pending' };
  if (bus.tripId !== reminder.tripId) return { status: 'expired' };
  const ride = rideProgress(snapshot.stops[bus.direction] ?? [], bus, reminder);
  if (ride.state === 'arrived' || ride.state === 'unavailable')
    return { status: 'expired' };
  return {
    status: ride.alertDue ? 'due' : 'pending',
    bus,
    ride,
  };
}

function reminderDecision(snapshot, reminder) {
  return reminder.kind === 'alighting'
    ? alightingDecision(snapshot, reminder)
    : boardingDecision(snapshot, reminder);
}

function notification(decision, reminder, speed, language = 'en') {
  if (reminder.kind === 'alighting') {
    const { bus, ride } = decision;
    const minutes =
      bus.stopTimes?.[ride.destination.id]?.etaRange?.minMinutes ?? 0;
    return {
      title: t('alightingPushTitle', {}, language),
      body: t(
        'alightingPushBody',
        { stop: ride.destination.displayName || ride.destination.name },
        language,
      ),
      ttl: Math.min(60, Math.floor((minutes * 60) / speed)),
    };
  }
  const { option, fromName, toName } = decision;
  const { minMinutes, maxMinutes } = option.pickup;
  return {
    title: t('boardingPushTitle', {}, language),
    body: t(
      option.state === 'AT_STOP' ? 'boardingPushHere' : 'boardingPushComing',
      {
        number: option.number,
        from: fromName,
        to: toName,
        minMinutes,
        maxMinutes,
      },
      language,
    ),
    ttl: Math.max(5, Math.ceil((maxMinutes * 60) / speed)),
  };
}

export async function loadPushKeys(pool) {
  const read = () =>
    pool.query('SELECT public_key, private_key FROM boarding_push_keys');
  const existing = await read();
  if (existing.rowCount) return existing.rows[0];
  const { publicKey, privateKey } = generateVAPIDKeys();
  await pool.query(
    'INSERT INTO boarding_push_keys(public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [publicKey, privateKey],
  );
  return (await read()).rows[0];
}

export function remindersRouter({ pool, keys, fleetSource }) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/key', (_req, res) => res.json({ publicKey: keys.public_key }));
  router.use((req, res, next) => {
    if (!ownerPattern.test(req.get('X-Reminder-Token') ?? ''))
      return res.sendStatus(401);
    next();
  });
  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${publicFields} FROM boarding_reminders WHERE owner_token=$1
        AND status <> 'cancelled' AND created_at > now() - interval '24 hours'
        ORDER BY (status = 'pending') DESC, created_at DESC`,
      [req.get('X-Reminder-Token')],
    );
    res.json(rows);
  });
  router.post('/', async (req, res) => {
    const {
      from,
      to,
      busId,
      tripId,
      subscription,
      kind = 'boarding',
    } = req.body ?? {};
    if (
      ![from, to, busId, tripId].every(
        (value) =>
          typeof value === 'string' && value.length > 0 && value.length <= 128,
      ) ||
      !validSubscription(subscription) ||
      !['boarding', 'alighting'].includes(kind)
    )
      return res.sendStatus(400);
    if (!fleetSource.connected) return res.sendStatus(503);
    const snapshot = fleetSource.snapshot();
    const trip = { from, to, busId, tripId };
    let registration;
    if (kind === 'alighting') {
      const { bus, ride } = alightingDecision(snapshot, trip);
      if (ride?.state === 'riding')
        registration = { from: ride.origin, to: ride.destination, bus };
    } else {
      const plan = planForBus(snapshot, trip, Date.now());
      if (plan.results?.length)
        registration = { from: plan.from, to: plan.to, bus: plan.results[0] };
    }
    if (!registration) return res.sendStatus(409);
    const { rows } = await pool.query(
      `INSERT INTO boarding_reminders
       (id, owner_token, bus_id, trip_id, origin_id, destination_id, origin_name,
        destination_name, bus_number, subscription, kind)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (owner_token, trip_id, origin_id, destination_id, kind) DO UPDATE
         SET status = 'pending', created_at = now(), subscription = EXCLUDED.subscription,
             attempts = 0, retry_at = now()
         WHERE boarding_reminders.status IN ('cancelled', 'failed')
       RETURNING ${publicFields}`,
      [
        randomUUID(),
        req.get('X-Reminder-Token'),
        busId,
        tripId,
        from,
        to,
        registration.from.name,
        registration.to.name,
        registration.bus.number,
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.keys.p256dh,
            auth: subscription.keys.auth,
          },
        },
        kind,
      ],
    );
    if (rows.length) return res.status(201).json(rows[0]);
    const existing = await pool.query(
      `SELECT ${publicFields} FROM boarding_reminders
       WHERE owner_token=$1 AND trip_id=$2 AND origin_id=$3 AND destination_id=$4 AND kind=$5`,
      [req.get('X-Reminder-Token'), tripId, from, to, kind],
    );
    if (existing.rows[0]?.status === 'expired' || !existing.rowCount)
      return res.sendStatus(409);
    res.json(existing.rows[0]);
  });
  router.delete('/:id', async (req, res) => {
    if (!ownerPattern.test(req.params.id)) return res.sendStatus(404);
    const identity = [req.get('X-Reminder-Token'), req.params.id];
    const cancelled = await pool.query(
      `UPDATE boarding_reminders SET status='cancelled', subscription=NULL
       WHERE owner_token=$1 AND id=$2 AND status='pending'`,
      identity,
    );
    if (!cancelled.rowCount) {
      const sent = await pool.query(
        "SELECT 1 FROM boarding_reminders WHERE owner_token=$1 AND id=$2 AND status='sent'",
        identity,
      );
      if (sent.rowCount) return res.sendStatus(409);
    }
    res.sendStatus(204);
  });
  return router;
}

export function reminderWorker({
  pool,
  keys,
  fleetSource,
  send = sendNotification,
}) {
  const options = {
    timeout: 3500,
    urgency: 'high',
    vapidDetails: {
      subject: process.env.PUSH_CONTACT || 'mailto:karavali-demo@example.com',
      publicKey: keys.public_key,
      privateKey: keys.private_key,
    },
  };
  let running;
  let cleanupAfter = 0;
  async function deliver(id) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [reminder],
      } = await client.query(
        `SELECT ${publicFields}, subscription, attempts FROM boarding_reminders
         WHERE id=$1 AND status='pending' AND retry_at <= now() FOR UPDATE SKIP LOCKED`,
        [id],
      );
      if (reminder && fleetSource.connected) {
        const snapshot = fleetSource.snapshot();
        const decision = reminderDecision(snapshot, reminder);
        let status = decision.status;
        if (status === 'due') {
          const { title, body, ttl } = notification(
            decision,
            reminder,
            snapshot.speedMultiplier,
          );
          const kannada = notification(
            decision,
            reminder,
            snapshot.speedMultiplier,
            'kn',
          );
          try {
            await send(
              reminder.subscription,
              JSON.stringify({
                id,
                from: reminder.from,
                to: reminder.to,
                busId: reminder.busId,
                tripId: reminder.tripId,
                title,
                body,
                kn: { title: kannada.title, body: kannada.body },
              }),
              {
                ...options,
                TTL: ttl,
              },
            );
            status = 'sent';
          } catch (error) {
            const retryable =
              !error.statusCode ||
              error.statusCode === 429 ||
              error.statusCode >= 500;
            status = retryable && reminder.attempts < 2 ? 'pending' : 'failed';
            await client.query(
              `UPDATE boarding_reminders SET attempts=attempts+1,
                 retry_at=now() + interval '5 seconds' WHERE id=$1`,
              [id],
            );
          }
        }
        if (status !== 'pending')
          await client.query(
            'UPDATE boarding_reminders SET status=$2, subscription=NULL WHERE id=$1',
            [id, status],
          );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async function tick() {
    if (Date.now() >= cleanupAfter) {
      await pool.query(
        "DELETE FROM boarding_reminders WHERE created_at <= now() - interval '24 hours'",
      );
      cleanupAfter = Date.now() + 60 * 60 * 1000;
    }
    if (!fleetSource.connected) return;
    const snapshot = fleetSource.snapshot();
    const { rows } = await pool.query(
      `SELECT ${publicFields} FROM boarding_reminders
       WHERE status='pending' AND retry_at <= now() ORDER BY retry_at`,
    );
    const ready = rows.filter(
      (row) => reminderDecision(snapshot, row).status !== 'pending',
    );
    for (let start = 0; start < ready.length; start += 4) {
      const outcomes = await Promise.allSettled(
        ready.slice(start, start + 4).map(({ id }) => deliver(id)),
      );
      if (outcomes.some((outcome) => outcome.status === 'rejected'))
        throw new Error('A boarding reminder could not be processed.');
    }
  }
  return {
    tick() {
      running ??= tick()
        .catch(() => console.error('Boarding reminder check failed. Retrying.'))
        .finally(() => {
          running = undefined;
        });
      return running;
    },
    idle: () => running,
  };
}
