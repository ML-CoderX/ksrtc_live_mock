import { Router } from 'express';
import { planJourney } from './plan.js';

export function fleetApi(simulation) {
  const router = Router();
  router.get('/fleet', (_request, response) =>
    response.json(simulation.snapshot()),
  );
  router.get('/plan', (request, response) => {
    const plan = planJourney(simulation.snapshot(), request.query);
    response
      .set('Cache-Control', 'no-store')
      .status(plan.error ? 400 : 200)
      .json(plan);
  });
  router.get('/buses', (_request, response) => {
    const { buses, ...meta } = simulation.snapshot();
    response.json({ data: buses, meta });
  });
  router.get('/buses/:id', (request, response) => {
    if (!/^fleet-\d{2,3}$/.test(request.params.id))
      return response.status(400).json({
        error: {
          code: 'INVALID_BUS_ID',
          message: 'Bus ID must use the fleet-NN format.',
        },
      });
    const bus = simulation
      .snapshot()
      .buses.find((item) => item.busId === request.params.id);
    if (!bus)
      return response
        .status(404)
        .json({ error: { code: 'BUS_NOT_FOUND', message: 'Bus not found.' } });
    response.json({ data: bus });
  });
  return router;
}
