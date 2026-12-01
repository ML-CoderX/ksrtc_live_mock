// Shared fleet calibration, deterministic simulation, and provider settings.
export const DEFAULT_FLEET_CONFIG = Object.freeze({
  FLEET_SIZE: 22,
  FAST_SERVICE_FRACTION: 0.35,
  ONE_WAY_MINUTES: 50,
  TRIP_JITTER_MINUTES: 4,
  TERMINAL_LAYOVER_MINUTES: 30,
  LAYOVER_JITTER_MINUTES: 3,
  MIN_LAYOVER_MINUTES: 10,
  STOP_DWELL_MIN_SECONDS: 20,
  STOP_DWELL_MAX_SECONDS: 40,
  TOWN_WINDOW_KM: 0.5,
  TOWN_SPEED_FACTOR: 0.55,
  TICK_MS: 2000,
  SPEED_MULTIPLIER: 1,
  SPEED_OPTIONS: [1, 5, 10, 30],
  SEED: 'karavali-fleet-2026',
  // A shared rotation preserves the equal group spacing. Initialization selects
  // a balanced rotation when possible. Current directions can change as buses
  // turn around; 11/11 always describes the two starting groups.
  STEADY_STATE_OFFSET_MINUTES: 10,
});

export function fleetConfig(overrides = {}, env = process.env) {
  const value = {
    ...DEFAULT_FLEET_CONFIG,
    ...(env.SEED ? { SEED: env.SEED } : {}),
    ...overrides,
  };
  if (
    !Number.isInteger(value.FLEET_SIZE) ||
    value.FLEET_SIZE < 2 ||
    value.FLEET_SIZE > 200 ||
    value.FLEET_SIZE % 2 !== 0
  )
    throw new Error('FLEET_SIZE must be an even integer from 2 to 200.');
  for (const key of [
    'ONE_WAY_MINUTES',
    'TERMINAL_LAYOVER_MINUTES',
    'MIN_LAYOVER_MINUTES',
    'TICK_MS',
    'TOWN_WINDOW_KM',
  ])
    if (!Number.isFinite(value[key]) || value[key] <= 0)
      throw new Error(`${key} must be positive.`);
  for (const key of [
    'TRIP_JITTER_MINUTES',
    'LAYOVER_JITTER_MINUTES',
    'STOP_DWELL_MIN_SECONDS',
    'STOP_DWELL_MAX_SECONDS',
  ])
    if (!Number.isFinite(value[key]) || value[key] < 0)
      throw new Error(`${key} cannot be negative.`);
  if (
    value.TRIP_JITTER_MINUTES >= value.ONE_WAY_MINUTES ||
    value.TERMINAL_LAYOVER_MINUTES - value.LAYOVER_JITTER_MINUTES <
      value.MIN_LAYOVER_MINUTES
  )
    throw new Error(
      'Jitter must leave a positive trip and at least MIN_LAYOVER_MINUTES at the terminal.',
    );
  if (
    value.STOP_DWELL_MAX_SECONDS < value.STOP_DWELL_MIN_SECONDS ||
    value.TOWN_SPEED_FACTOR <= 0 ||
    value.TOWN_SPEED_FACTOR > 1 ||
    value.FAST_SERVICE_FRACTION < 0 ||
    value.FAST_SERVICE_FRACTION > 1
  )
    throw new Error(
      'Invalid dwell, town speed or service fraction configuration.',
    );
  if (
    !Number.isFinite(value.TOWN_SPEED_FACTOR) ||
    !Number.isFinite(value.FAST_SERVICE_FRACTION) ||
    !Number.isInteger(value.TRIP_JITTER_MINUTES) ||
    !Number.isInteger(value.LAYOVER_JITTER_MINUTES)
  )
    throw new Error(
      'Speed factors must be finite and timing jitter must use whole minutes.',
    );
  if (!value.SPEED_OPTIONS.includes(value.SPEED_MULTIPLIER))
    throw new Error('SPEED_MULTIPLIER must be 1, 5, 10 or 30.');
  if (
    typeof value.SEED !== 'string' ||
    value.SEED.length === 0 ||
    value.SEED.length > 128
  )
    throw new Error(
      'SEED must be a nonempty string of at most 128 characters.',
    );
  if (!Number.isFinite(value.STEADY_STATE_OFFSET_MINUTES))
    throw new Error('STEADY_STATE_OFFSET_MINUTES must be finite.');
  return Object.freeze(value);
}

export const DIRECTIONS = ['SOUTHBOUND', 'NORTHBOUND'];
export const oppositeDirection = (direction) =>
  direction === 'SOUTHBOUND' ? 'NORTHBOUND' : 'SOUTHBOUND';
export const terminalForDirection = (direction) =>
  direction === 'SOUTHBOUND' ? 'bhatkal' : 'kundapur';

export const INCIDENTS = {
  TRAFFIC: { reason: 'Heavy traffic', factor: 0.35, min: 4, max: 8 },
  ROAD_WORK: { reason: 'Road work', factor: 0.4, min: 3, max: 6 },
  PUNCTURE: {
    reason: 'Tyre puncture, changing tyre',
    factor: 0,
    min: 10,
    max: 18,
  },
  BREAKDOWN: { reason: 'Minor breakdown', factor: 0, min: 12, max: 25 },
  BLOCKAGE: { reason: 'Road blockage ahead', factor: 0.3, min: 5, max: 10 },
  SHORT_STOP: { reason: 'Short unscheduled stop', factor: 0, min: 4, max: 8 },
};
export const PROVIDER_CONFIG = Object.freeze({
  SPEED: 20,
  SPEED_OPTIONS: [10, 20, 30, 60],
  TICK_MS: 1000,
  INCIDENT_CHANCES: [0.3, 0.08],
  INCIDENT_DELAY_CAP_MINUTES: 30,
  LOSS_CHANCE: 0.02,
  DELAY_CHANCE: 0.025,
  DUPLICATE_CHANCE: 0.015,
  WEAK_SIGNAL_CHANCE: 0.03,
  JITTER_MIN_METRES: 5,
  JITTER_MAX_METRES: 15,
  OFFLINE_MIN_MINUTES: 2,
  OFFLINE_MAX_MINUTES: 5,
  OFFLINE_PERIOD_MINUTES: 30,
  DELAY_MINUTES: 1,
});
