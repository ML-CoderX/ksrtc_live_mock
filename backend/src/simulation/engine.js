import { stopEstimates } from './eta.js';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { DIRECTIONS, fleetConfig, terminalForDirection } from './config.js';
import {
  createFleetDefinitions,
  initializeSteadyState,
  phaseState,
  departureAfterArrival,
} from './fleet.js';
import { buildTripProfile, evaluateProfile } from './profile.js';
import { pointAtDistance } from './geometry.js';

export class FleetSimulation extends EventEmitter {
  constructor({
    route,
    config = fleetConfig(),
    epochMs = Date.now(),
    monotonicNow = () => performance.now(),
    wallNow = () => Date.now(),
  }) {
    super();
    this.route = route;
    this.config = config;
    this.epochMs = epochMs;
    this.elapsedMs = 0;
    this.monotonicNow = monotonicNow;
    this.wallNow = wallNow;
    this.fleet = initializeSteadyState(createFleetDefinitions(config), config);
    this.profiles = new Map(
      this.fleet.map((bus) => [
        bus.id,
        Object.fromEntries(
          DIRECTIONS.map((direction) => [
            direction,
            buildTripProfile(
              route.directions[direction],
              bus,
              direction,
              config,
            ),
          ]),
        ),
      ]),
    );
    this.lastTick = null;
    this.timer = null;
    this.updatedAt = wallNow();
  }
  busSnapshot(bus) {
    const elapsed = this.elapsedMs + bus.phaseOffsetMs;
    const phase = phaseState(bus, elapsed);
    const directionalRoute = this.route.directions[phase.direction];
    const profile = this.profiles.get(bus.id)[phase.direction];
    const movement = phase.running
      ? evaluateProfile(profile, phase.legPhaseMs)
      : {
          distanceAlongRouteKm: 0,
          speedKmh: 0,
          lastIndex: 0,
          nextIndex: 0,
          dwellingStopId: null,
        };
    const stops = profile.stops;
    const lastStop = stops[movement.lastIndex];
    const nextStop = stops[movement.nextIndex];
    const span =
      nextStop.distance_from_start_km - lastStop.distance_from_start_km;
    const nextDepartureElapsed = phase.running
      ? phase.legStartMs
      : departureAfterArrival(
          phase.legStartMs + phase.tripMs,
          phase.legStartMs + phase.tripMs,
          bus.layoverMinutes * 60000,
          this.config.MIN_LAYOVER_MINUTES * 60000,
        );
    const currentTripStartedAt =
      this.epochMs + phase.legStartMs - bus.phaseOffsetMs;
    const tripStart = phase.running
      ? currentTripStartedAt
      : this.epochMs + nextDepartureElapsed - bus.phaseOffsetMs;
    const stopTimes = stopEstimates(
      profile,
      stops,
      tripStart,
      this.epochMs + this.elapsedMs,
    );
    return {
      skippedStopIds: directionalRoute.stops
        .filter((stop) => !stops.some((served) => served.id === stop.id))
        .map((stop) => stop.id),
      stopTimes,
      etaRange: stopTimes[nextStop.id].etaRange,
      busId: bus.id,
      number: bus.number,
      operatorType: bus.operatorType,
      serviceType: bus.serviceType,
      startingTerminal: bus.startingTerminal,
      startingDirection: bus.startingDirection,
      direction: phase.direction,
      status: phase.status,
      movement: !phase.running
        ? 'TERMINAL'
        : movement.dwellingStopId
          ? 'DWELLING'
          : 'TRAVELLING',
      terminal: !phase.running ? terminalForDirection(phase.direction) : null,
      tripMinutes: bus.tripMinutes,
      layoverMinutes: bus.layoverMinutes,
      ...pointAtDistance(directionalRoute, movement.distanceAlongRouteKm),
      speedKmh: movement.speedKmh,
      distanceAlongRouteKm: movement.distanceAlongRouteKm,
      routeDistanceKm: directionalRoute.lengthKm,
      progressPercent:
        (movement.distanceAlongRouteKm / directionalRoute.lengthKm) * 100,
      position: {
        lastStopId: lastStop.id,
        nextStopId: nextStop.id,
        progressPercent:
          span > 0
            ? ((movement.distanceAlongRouteKm -
                lastStop.distance_from_start_km) /
                span) *
              100
            : 0,
      },
      lastStop: { id: lastStop.id, name: lastStop.name },
      nextStop: { id: nextStop.id, name: nextStop.name },
      dwellingStopId: movement.dwellingStopId,
      tripStartedAt: phase.running
        ? new Date(currentTripStartedAt).toISOString()
        : null,
      plannedArrivalAt: phase.running
        ? new Date(currentTripStartedAt + profile.tripMs).toISOString()
        : null,
      scheduledDepartureAt: !phase.running
        ? new Date(
            this.epochMs + nextDepartureElapsed - bus.phaseOffsetMs,
          ).toISOString()
        : new Date(currentTripStartedAt).toISOString(),
      actualDepartureAt: !phase.running
        ? new Date(
            this.epochMs + nextDepartureElapsed - bus.phaseOffsetMs,
          ).toISOString()
        : new Date(currentTripStartedAt).toISOString(),
      updatedAt: new Date(this.updatedAt).toISOString(),
      simulatedAt: new Date(this.epochMs + this.elapsedMs).toISOString(),
      incident: null,
      gps: 'SIMULATED',
      routeDataStatus: this.route.status,
      cycleNumber: phase.cycleNumber,
      phaseOffsetMs: bus.phaseOffsetMs,
    };
  }
  snapshot() {
    const buses = this.fleet.map((bus) => this.busSnapshot(bus));
    return {
      routeId: this.route.id,
      seed: this.config.SEED,
      speedMultiplier: this.config.SPEED_MULTIPLIER,
      simulatedAt: new Date(this.epochMs + this.elapsedMs).toISOString(),
      updatedAt: new Date(this.updatedAt).toISOString(),
      routeDataStatus: this.route.status,
      warnings: this.route.warnings,
      provenance: this.route.provenance,
      stops: Object.fromEntries(
        DIRECTIONS.map((direction) => [
          direction,
          this.route.directions[direction].stops,
        ]),
      ),
      timing: {
        nominalCycleMinutes:
          2 *
          (this.config.ONE_WAY_MINUTES + this.config.TERMINAL_LAYOVER_MINUTES),
        headwayMinutes: this.fleet[0].headwayMinutes,
        secondGroupOffsetMinutes: this.fleet[0].headwayMinutes / 2,
        tickMs: this.config.TICK_MS,
      },
      summary: {
        total: buses.length,
        running: buses.filter((bus) => bus.status === 'RUNNING').length,
        waiting: buses.filter((bus) => bus.status === 'WAITING_AT_TERMINAL')
          .length,
        delayed: 0,
        northbound: buses.filter((bus) => bus.direction === 'NORTHBOUND')
          .length,
        southbound: buses.filter((bus) => bus.direction === 'SOUTHBOUND')
          .length,
      },
      buses,
    };
  }
  advanceBy(simulatedMilliseconds, wallTime = this.wallNow()) {
    if (!Number.isFinite(simulatedMilliseconds) || simulatedMilliseconds < 0)
      throw new Error('Simulation advances require nonnegative finite time.');
    const fromElapsed = this.elapsedMs;
    this.elapsedMs += simulatedMilliseconds;
    this.updatedAt = wallTime;
    // Process all crossed boundaries, even when an event loop delay or demo
    // speed advances across several legs. ARRIVED is a transition event, not
    // a 2-second artificial pause added to the calibrated trip.
    const transitions = [];
    for (const bus of this.fleet) {
      const from = fromElapsed + bus.phaseOffsetMs;
      const to = this.elapsedMs + bus.phaseOffsetMs;
      const halfCycle = (bus.tripMinutes + bus.layoverMinutes) * 60000;
      const trip = bus.tripMinutes * 60000;
      for (
        let leg = Math.floor(from / halfCycle);
        leg <= Math.floor(to / halfCycle);
        leg++
      ) {
        for (const [time, status] of [
          [leg * halfCycle, 'RUNNING'],
          [leg * halfCycle + trip, 'ARRIVED'],
        ]) {
          if (time <= from || time > to) continue;
          transitions.push({
            busId: bus.id,
            status,
            simulatedAt: new Date(
              this.epochMs + time - bus.phaseOffsetMs,
            ).toISOString(),
            atMs: time - bus.phaseOffsetMs,
          });
          if (status === 'ARRIVED')
            transitions.push({
              busId: bus.id,
              status: 'WAITING_AT_TERMINAL',
              simulatedAt: new Date(
                this.epochMs + time - bus.phaseOffsetMs,
              ).toISOString(),
              atMs: time - bus.phaseOffsetMs,
            });
        }
      }
    }
    transitions.sort((a, b) => a.atMs - b.atMs);
    for (const transition of transitions) this.emit('bus:state', transition);
    const snapshot = this.snapshot();
    this.emit('tick', snapshot);
    return snapshot;
  }
  start() {
    if (this.timer) return;
    this.lastTick = this.monotonicNow();
    this.timer = setInterval(() => this.tick(), this.config.TICK_MS);
    this.timer.unref?.();
  }
  tick() {
    const now = this.monotonicNow();
    const elapsed =
      this.lastTick === null ? 0 : Math.max(0, now - this.lastTick);
    this.lastTick = now;
    return this.advanceBy(elapsed * this.config.SPEED_MULTIPLIER);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.lastTick = null;
  }
}
