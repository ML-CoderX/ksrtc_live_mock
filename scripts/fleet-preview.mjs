import '../backend/src/config.js';
import { fleetConfig } from '../backend/src/simulation/config.js';
import { loadFleetRoute } from '../backend/src/simulation/route.js';
import { FleetSimulation } from '../backend/src/simulation/engine.js';

// No network, database, frontend sample data or running server is needed.
const simulation = new FleetSimulation({
  route: await loadFleetRoute(),
  config: fleetConfig(),
});
const initial = simulation.snapshot();
console.log(
  JSON.stringify(
    {
      gps: 'SIMULATED',
      seed: initial.seed,
      summary: initial.summary,
      timing: initial.timing,
      routeDataStatus: initial.routeDataStatus,
      warnings: initial.warnings,
    },
    null,
    2,
  ),
);
console.table(
  initial.buses.map((bus) => ({
    bus: bus.number,
    id: bus.busId,
    operator: bus.operatorType,
    firstTerminal: bus.startingTerminal,
    direction: bus.direction,
    state: bus.status,
    progress: `${bus.progressPercent.toFixed(2)}%`,
    tripMin: bus.tripMinutes,
    layoverMin: bus.layoverMinutes,
  })),
);
const later = simulation.advanceBy(2 * 60000);
const running = initial.buses.filter((bus) => bus.status === 'RUNNING');
console.log(
  `After two simulated minutes: ${
    running.filter((bus) => {
      const next = later.buses.find((item) => item.busId === bus.busId);
      return bus.lat !== next.lat || bus.lng !== next.lng;
    }).length
  } initially running buses changed position along the saved road.`,
);
