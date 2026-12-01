import { config } from '../backend/src/config.js';

const host = config.host === '0.0.0.0' ? '127.0.0.1' : config.host;
const response = await fetch(`http://${host}:${config.port}/api/fleet`, {
  signal: AbortSignal.timeout(5000),
});
if (!response.ok)
  throw new Error(
    `Fleet API returned HTTP ${response.status}. Start npm run dev first.`,
  );
const fleet = await response.json();
console.log(
  JSON.stringify(
    {
      seed: fleet.seed,
      summary: fleet.summary,
      timing: fleet.timing,
      simulatedAt: fleet.simulatedAt,
      routeDataStatus: fleet.routeDataStatus,
      warnings: fleet.warnings,
    },
    null,
    2,
  ),
);
console.table(
  fleet.buses.map((bus) => ({
    bus: bus.number,
    id: bus.busId,
    operator: bus.operatorType,
    firstTerminal: bus.startingTerminal,
    direction: bus.direction,
    state: bus.status,
    progress: `${bus.progressPercent.toFixed(1)}%`,
    speedKmh: bus.speedKmh.toFixed(1),
    tripMin: bus.tripMinutes,
    layoverMin: bus.layoverMinutes,
    next: bus.nextStop.name,
  })),
);
