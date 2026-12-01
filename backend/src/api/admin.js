import express from 'express';
import { customStop, withCustomStops } from '../simulation/custom-stops.js';

export async function loadCustomStops(pool) {
  return (
    await pool.query('SELECT definition FROM custom_stops ORDER BY id')
  ).rows.map((r) => r.definition);
}
export function adminRouter({
  adapter,
  ingestion,
  pool,
  base,
  feed,
  broadcast,
}) {
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (process.env.ADMIN_ENABLED === 'false')
      return res.status(403).json({ error: 'Admin tools are disabled.' });
    if (req.method === 'POST' && !req.is('application/json'))
      return res.status(415).json({ error: 'Use application/json.' });
    next();
  });
  api.get('/state', async (_req, res) => {
    const controls = await adapter.request('/controls');
    res.json({
      ...controls,
      connected: ingestion.connected,
      enabled: feed.enabled,
      adapter: adapter.name,
      mode: adapter.mode,
      baseUrl: '/mock-gps/v1',
      metrics: ingestion.metrics,
      stats: feed.stats,
      packets: feed.log,
      rate: feed.receipts.filter((ts) => Date.now() - ts < 60000).length,
    });
  });
  api.get('/key', (_req, res) => res.json({ key: adapter.key }));
  let pending = Promise.resolve();
  async function change(action, data) {
    if (action === 'connection') {
      if (typeof data.enabled !== 'boolean')
        throw new Error('Choose a connection state.');
      feed.enabled = data.enabled;
      if (!feed.enabled) ingestion.connected = false;
    } else if (['add-stop', 'delete-stop', 'reset-stops'].includes(action)) {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query('LOCK TABLE custom_stops IN EXCLUSIVE MODE');
        const existing = await loadCustomStops(db);
        let next = existing;
        if (action === 'add-stop') {
          const stop = customStop(withCustomStops(base, existing), data);
          next = [...existing, stop];
          await db.query(
            'INSERT INTO custom_stops(id,definition) VALUES ($1,$2)',
            [stop.id, stop],
          );
        } else {
          if (
            action === 'delete-stop' &&
            !existing.some((s) => s.id === data.id)
          )
            throw new Error('Choose an existing custom stop.');
          next =
            action === 'reset-stops'
              ? []
              : existing.filter((s) => s.id !== data.id);
          await db.query(
            'DELETE FROM custom_stops WHERE ($1::boolean OR id=$2)',
            [action === 'reset-stops', data.id ?? null],
          );
        }
        const route = withCustomStops(base, next);
        await adapter.request('/controls/stops', { stops: next });
        try {
          await db.query('COMMIT');
        } catch (error) {
          await adapter.request('/controls/stops', { stops: existing });
          throw error;
        }
        ingestion.route = route;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    } else {
      if (
        ![
          'speed',
          'pause',
          'restart',
          'automatic',
          'bus-speed',
          'clear',
          'delay',
        ].includes(action)
      )
        throw new Error('Unknown admin action.');
      const state = await adapter.request('/controls/' + action, data);
      ingestion.speed = state.speed;
    }
    broadcast();
  }
  api.post('/:action', async (req, res) => {
    const job = pending.then(() => change(req.params.action, req.body ?? {}));
    pending = job.catch(() => {});
    try {
      await job;
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  return api;
}
