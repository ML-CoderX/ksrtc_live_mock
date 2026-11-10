import {
  fleetConfig,
  oppositeDirection,
  terminalForDirection,
} from './config.js';
import { integer, seededRandom } from './random.js';

export function createFleetDefinitions(config = fleetConfig()) {
  const groupSize = config.FLEET_SIZE / 2;
  const nominalCycleMinutes =
    2 * (config.ONE_WAY_MINUTES + config.TERMINAL_LAYOVER_MINUTES);
  return Array.from({ length: config.FLEET_SIZE }, (_, index) => {
    const id = `fleet-${String(index + 1).padStart(2, '0')}`;
    const random = seededRandom(`${config.SEED}:${id}:calibration`);
    const group = Math.floor(index / groupSize);
    const startingDirection = group === 0 ? 'NORTHBOUND' : 'SOUTHBOUND';
    const tripMinutes =
      config.ONE_WAY_MINUTES +
      integer(random, -config.TRIP_JITTER_MINUTES, config.TRIP_JITTER_MINUTES);
    const layoverMinutes =
      config.TERMINAL_LAYOVER_MINUTES +
      integer(
        random,
        -config.LAYOVER_JITTER_MINUTES,
        config.LAYOVER_JITTER_MINUTES,
      );
    return {
      id,
      number: `KSRTC-${String(index + 1).padStart(2, '0')}`,
      operatorType: 'KSRTC',
      serviceType:
        random() < config.FAST_SERVICE_FRACTION ? 'FAST' : 'ORDINARY',
      startingTerminal: terminalForDirection(startingDirection),
      startingDirection,
      tripMinutes,
      layoverMinutes,
      cycleMs: 2 * (tripMinutes + layoverMinutes) * 60000,
      nominalPhaseFraction:
        (index % groupSize) / groupSize + group / (2 * groupSize),
      headwayMinutes: nominalCycleMinutes / groupSize,
      nominalDepartureOffsetMinutes:
        ((index % groupSize) * nominalCycleMinutes) / groupSize +
        (group * nominalCycleMinutes) / groupSize / 2,
    };
  });
}

export function phaseState(bus, elapsedMs) {
  const cycleNumber = Math.floor(elapsedMs / bus.cycleMs);
  const phaseMs = ((elapsedMs % bus.cycleMs) + bus.cycleMs) % bus.cycleMs;
  const tripMs = bus.tripMinutes * 60000;
  const halfCycleMs = (bus.tripMinutes + bus.layoverMinutes) * 60000;
  const leg = phaseMs < halfCycleMs ? 0 : 1;
  const legPhaseMs = phaseMs - leg * halfCycleMs;
  const running = legPhaseMs < tripMs;
  const travelDirection =
    leg === 0
      ? bus.startingDirection
      : oppositeDirection(bus.startingDirection);
  return {
    cycleNumber,
    phaseMs,
    leg,
    legPhaseMs,
    running,
    status: running ? 'RUNNING' : 'WAITING_AT_TERMINAL',
    direction: running ? travelDirection : oppositeDirection(travelDirection),
    travelDirection,
    legStartMs: cycleNumber * bus.cycleMs + leg * halfCycleMs,
    halfCycleMs,
    tripMs,
  };
}

export function initializeSteadyState(definitions, config) {
  const nominalCycleMs =
    2 * (config.ONE_WAY_MINUTES + config.TERMINAL_LAYOVER_MINUTES) * 60000;
  const preferred =
    (config.STEADY_STATE_OFFSET_MINUTES * 60000) / nominalCycleMs;
  const resolution = config.FLEET_SIZE * 128;
  let fallback;
  for (let index = 0; index < resolution; index++) {
    const rotation = preferred + index / resolution;
    const fleet = definitions.map((bus) => ({
      ...bus,
      phaseOffsetMs:
        ((((bus.nominalPhaseFraction + rotation) % 1) + 1) % 1) * bus.cycleMs,
    }));
    fallback ??= fleet;
    if (
      fleet.filter(
        (bus) => phaseState(bus, bus.phaseOffsetMs).direction === 'NORTHBOUND',
      ).length ===
      fleet.length / 2
    )
      return fleet;
  }
  // With zero jitter, two perfectly interleaved odd-sized groups can have only
  // 10/12 current directions. Do not break headways or reject a valid timing
  // configuration merely to force an impossible instantaneous count. Starting
  // groups remain exactly 11/11; the snapshot reports current counts honestly.
  return fallback;
}

// Absolute simulated timestamps (milliseconds). Incident handling will supply
// actualArrivalMs in Stage 2; this rule never hides an outstanding late arrival.
export function departureAfterArrival(
  plannedArrivalMs,
  actualArrivalMs,
  layoverMs,
  minimumLayoverMs,
) {
  if (
    ![plannedArrivalMs, actualArrivalMs, layoverMs, minimumLayoverMs].every(
      Number.isFinite,
    ) ||
    minimumLayoverMs < 0 ||
    layoverMs < minimumLayoverMs
  )
    throw new Error('Invalid layover timestamps or minimum.');
  return Math.max(
    actualArrivalMs + minimumLayoverMs,
    plannedArrivalMs + layoverMs,
  );
}
