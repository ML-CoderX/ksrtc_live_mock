import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { fleetApi } from './api/fleet.js';

export function createApp({
  simulation,
  fleetSource = simulation,
  providerApp,
  adminApi,
  remindersApi,
  ingestHandler,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.frontendOrigin }));
  app.use(express.json({ limit: '256kb' }));
  if (providerApp) app.use('/mock-gps/v1', providerApp);
  if (adminApi) app.use('/api/admin', adminApi);
  if (remindersApi) app.use('/api/reminders', remindersApi);
  app.get('/api/provider/status', (_req, res) =>
    res.json({
      provider: 'Demo GPS Provider (simulated)',
      adapter: 'MockGpsAdapter',
      mode: 'polling',
      connected: fleetSource?.connected ?? false,
      metrics: fleetSource?.metrics ?? {},
    }),
  );

  app.get('/api/geometry', (_req, res) =>
    res.json(fleetSource?.route.directions.SOUTHBOUND.coordinates ?? []),
  );
  app.get('/health', (_request, response) => {
    response.json({
      status: 'ok',
      service: 'karavali-api',
      stage: 'b',
      gps: 'simulated',
      ...(fleetSource
        ? {
            fleetStage: 'b',
            fleetSize: fleetSource.fleet.length,
            routeDataStatus: fleetSource.route.status,
          }
        : {}),
    });
  });

  if (ingestHandler) app.post('/ingest', ingestHandler);
  if (fleetSource) app.use('/api', fleetApi(fleetSource));

  app.use((_request, response) => {
    response
      .status(404)
      .json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
  });
  app.use((error, _request, response, _next) => {
    const invalidJson = error.type === 'entity.parse.failed';
    const tooLarge = error.type === 'entity.too.large';
    const status = invalidJson ? 400 : tooLarge ? 413 : 500;
    if (status === 500) console.error(error);
    response.status(status).json({
      error: {
        code: invalidJson
          ? 'INVALID_JSON'
          : tooLarge
            ? 'PAYLOAD_TOO_LARGE'
            : 'INTERNAL_ERROR',
        message: invalidJson
          ? 'Request body must be valid JSON.'
          : tooLarge
            ? 'Request body is too large.'
            : 'An unexpected error occurred.',
      },
    });
  });
  return app;
}
