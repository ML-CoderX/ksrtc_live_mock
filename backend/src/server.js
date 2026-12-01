import { receiveBatch } from './gps/feed.js';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config.js';
import { loadFleetRoute } from './simulation/route.js';
import { attachFleetSockets } from './socket/fleet.js';
import { createProvider, authorized } from './gps/provider.js';
import { MockGpsAdapter } from './gps/adapter.js';
import { IngestionService } from './gps/ingestion.js';
import { PostgresTelemetryStore } from './gps/store.js';
import { getPool, closePool } from './db/pool.js';
import { adminRouter, loadCustomStops } from './api/admin.js';
import {
  loadPushKeys,
  remindersRouter,
  reminderWorker,
} from './api/reminders.js';
import { withCustomStops } from './simulation/custom-stops.js';
const base = await loadFleetRoute();
const pool = getPool();
const route = withCustomStops(base, await loadCustomStops(pool));
const key = process.env.GPS_API_KEY;
const last = await pool.query(
  'SELECT max(simulated_at) AS latest FROM gps_latest',
);
const date = new Date().toLocaleDateString('en-CA', {
  timeZone: 'Asia/Kolkata',
});
const start = Date.parse(
  `${date}T${process.env.SIM_START_TIME || '07:00'}:00+05:30`,
);
if (!Number.isFinite(start)) throw new Error('SIM_START_TIME must be HH:MM.');
const provider = createProvider({
  route,
  key,
  seed: process.env.SEED,
  speed: Number(process.env.SIM_SPEED || 20),
  epochMs: Math.max(
    start,
    last.rows[0].latest ? Date.parse(last.rows[0].latest) + 1000 : 0,
  ),
  webhookUrl: process.env.GPS_WEBHOOK_URL,
  webhookKey: process.env.GPS_WEBHOOK_KEY || key,
});
const adapter = new MockGpsAdapter({
  baseUrl: `${config.apiOrigin}/mock-gps/v1`,
  key,
});
const ingestion = new IngestionService({
  route,
  store: new PostgresTelemetryStore(pool),
});
const feed = { enabled: true, stats: {}, log: [], receipts: [] };
const keys = await loadPushKeys(pool);
const reminders = reminderWorker({ pool, keys, fleetSource: ingestion });
const app = createApp({
  remindersApi: remindersRouter({ pool, keys, fleetSource: ingestion }),
  adminApi: adminRouter({
    adapter,
    ingestion,
    pool,
    base,
    feed,
    broadcast: () => io.emit('route:snapshot', ingestion.snapshot()),
  }),
  fleetSource: ingestion,
  providerApp: provider.app,
  ingestHandler: async (req, res) => {
    if (!authorized(req, process.env.GPS_WEBHOOK_KEY || key))
      return res.status(401).json({ error: 'Invalid ingestion key.' });
    if (!Array.isArray(req.body?.packets) || req.body.packets.length > 100)
      return res
        .status(400)
        .json({ error: 'Expected up to 100 telemetry packets.' });
    if (!feed.enabled)
      return res.status(503).json({ error: 'Provider disconnected.' });
    await ingestion.ingest(req.body.packets);
    if (!closing) void reminders.tick();
    res.json({ accepted: true });
  },
});
const server = createServer(app);
const io = new Server(server, {
  cors: { origin: config.frontendOrigin },
  serveClient: false,
});
const detach = attachFleetSockets(io, ingestion);
let cursor = 0,
  timer,
  closing = false,
  initialized = false;
async function poll() {
  if (closing) return;
  try {
    if (!initialized) {
      const data = await adapter.vehicles();
      await ingestion.initialize(
        data.vehicles,
        data.speedMultiplier,
        data.seed,
      );
      initialized = true;
    }
    const batch = await adapter.poll(cursor);
    await receiveBatch(ingestion, feed, batch);
    cursor = batch.nextSeq;
    if (!closing) void reminders.tick();
  } catch (error) {
    ingestion.connected = false;
    console.error('GPS ingestion unavailable:', error.code || error.message);
  }
  if (!closing) timer = setTimeout(poll, 1000);
}
server.listen(config.port, config.host, () => {
  provider.start();
  poll();
  console.log(
    `API ready at ${config.apiOrigin}/health (embedded simulated GPS via HTTP adapter).`,
  );
});
server.on('error', (error) => {
  provider.stop();
  console.error(error.code);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    provider.stop();
    detach();
    io.close();
    server.close();
    await ingestion.queue;
    await reminders.idle();
    await closePool();
    process.exit(0);
  });
