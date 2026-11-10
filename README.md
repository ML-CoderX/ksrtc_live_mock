# Karavali — Bhatkal–Kundapur bus tracker

Requires Node 22.12+ and a running PostgreSQL instance with an existing database. The first startup creates .env from .env.example. If your PostgreSQL login or database differs from the template, set DATABASE_URL in .env and retry.

From the repository root:

```sh
npm install
npm run dev
```

Open [Karavali](http://localhost:5173) once the launcher prints that it is ready. Startup applies migrations, seeds an empty database, and starts the API and frontend. Ctrl+C stops both app processes, including the embedded GPS provider. PostgreSQL runs as a prerequisite.

## Change Request 2 — stage (b): provider and ingestion

The passenger Line view now reads accepted PostgreSQL-backed telemetry through REST and Socket.IO. It does not read the simulator. GPS remains simulated. Stage (c), the control room UI and its presenter controls, has not started; the planner remains stage (d).

```mermaid
flowchart LR
  P[Demo GPS Provider: simulation and telemetry faults] -->|Authenticated HTTP polling| A[MockGpsAdapter]
  P -. optional webhook .-> I[Validation and map matching]
  A --> I
  I --> DB[(PostgreSQL latest and 2-hour history)]
  I --> R[REST and Socket.IO]
  R --> UI[Passenger Line view]
```

The provider is a separate Express app mounted at `/mock-gps/v1` (the permitted same-port option). Its engine alone owns 22 KSRTC buses, seeded incidents and the accelerated clock. The application polls over HTTP through `GpsAdapter`; `MockGpsAdapter` is implemented and `KsrtcVtmsAdapter` is a fail-closed stub with integration TODOs. No real feed is configured.

Run `npm run gps:status` to check the authenticated provider, accepted fleet and persisted history without printing the key. `npm test` exercises provider and ingestion contracts. `npm run test:db` verifies PostgreSQL in isolated temporary schemas.

- `GET /mock-gps/v1/vehicles`: device/vehicle metadata, service type and timing calibration.
- `GET /mock-gps/v1/positions?since=0`: bounded telemetry batch, `nextSeq`, simulation timestamp and fault counters.
- `GET /mock-gps/v1/stream`: SSE packet feed; connect with `X-API-Key`. The main app currently uses polling.
- `POST /ingest`: optional push, authenticated with `GPS_WEBHOOK_KEY` (defaults to the provider key). Set `GPS_WEBHOOK_URL` to enable provider push. Polling remains recovery transport; duplicate packets are safe.
- `GET /api/provider/status`: adapter connection and accepted/rejected/duplicate/out-of-order counters.

All provider responses identify **Demo GPS Provider (simulated)**. Packets contain packetSeq, deviceId, vehicleNo, tripId, UTC ts, lat/lng, speedKmh, headingDeg, ignition, gpsFix, satellites, hdop, odometerKm, signalStrength, batteryV, status and eventCode. Vendor extensions carry direction, planned/actual departure and known incident metadata. They never carry line-marker positions. `deliverySeq`/`nextSeq` are delivery-log cursors so delayed and duplicate packets reach ingestion; `packetSeq` is the per-device ordering/deduplication identity. SSE IDs use packetSeq. The bounded log retains 10,000 deliveries; offline consumers may miss expired telemetry and then recover the newest state.

Ingestion validates metadata, rejects fixes more than 250 m from the route, projects onto the stored road line, derives served stops and ETA ranges, and commits before publishing. Duplicate or older sequence/timestamp packets cannot overwrite newer state. Latest state survives process restarts; history is pruned to two hours of simulation time. Database failure leaves the packet cursor uncommitted for retry. Freshness uses real receipt seconds: Fresh <30, Delayed 30–90, Stale >90, Offline >120. Missing GPS remains at its last known position. Known incidents add delay uncertainty and show a reason in the bus panel. Dwell ETA uses the midpoint of the configured dwell window because packets do not expose an exact dwell timer.

`SIM_SPEED=20` supports 10/20/30/60; telemetry is generated every real second. `SIM_START_TIME=07:00` uses Asia/Kolkata on the first start. Restart initializes the fleet in steady state and resumes timestamps beyond persisted telemetry if needed, avoiding a backward simulation clock. `SEED` reproduces calibration, incident rolls and telemetry faults for the same clock advances. Real timer jitter can change which samples are observed. Manual restart/seed controls are stage (c).

Demo fault parameters: 5–15 m GPS jitter; 2% random packet loss; 2.5% delayed by one simulated minute; 1.5% duplicates; two seeded devices offline for 2–5 simulated minutes per 30-minute window; 3% weak HDOP. At 20×, these short device outages last 6–15 real seconds and need not reach the real-time Stale threshold. These are illustrative vendor behaviors, not measured KSRTC data.

Each departure rolls 30% for an incident and independently 8% for a second, between 15% and 85% of route distance. Heavy traffic (×0.35, 4–8 min), road work (×0.4, 3–6), puncture (stopped, 10–18), breakdown (stopped, 12–25), blockage (×0.3, 5–10), and short unscheduled stop (stopped, 4–8) are seeded. Additional trip delay is capped at 30 minutes. Actual departure is max(actual arrival + 10 min, planned arrival + layover). Incident lifecycle events are emitted from accepted telemetry; an event entirely missed during a feed outage cannot be reconstructed.

To replace the mock, implement the adapter contract against an authorized feed, map vendor IDs and units to the packet schema, and configure its credentials server-side. The ingestion and passenger interfaces remain unchanged. The real adapter must supply route/trip assignments or an equivalent authoritative lookup; they cannot safely be inferred from one noisy coordinate.

## Change Request 2 — stage (a) status

The nine selected OSM stops are active, with zero sequence conflicts. Seven ambiguous stops were dropped rather than assigned neighboring points; see data/STOP_REVIEW.md. Coordinates retain the provenance “auto-selected, provisional”. The saved OSRM road line is trimmed to the terminal projections and measures 49.691 km. This uses the existing road geometry, not a new routing request; actual OSM stand coordinates and their road projections remain distinct.

Ordinary serves all nine stops. Fast skips only Purvarga. Both retain seeded 50 ±4 minute trips, including intermediate dwell. Production, sample fixtures, reverse direction and database seed rows use measured cumulative distances. ETA ranges include preceding dwell and terminal waiting; active incident generation is now owned by the stage (b) provider.

Stage (a) was reviewed before stage (b). See the current provider architecture and run instructions above.

Independent college demonstration. **GPS is always simulated.** The permanent banner reads "Simulated GPS - college demonstration". No official KSRTC logo, wordmark, layout or operational feed is used. UI follows design.md, except where the latest change request explicitly overrides it.

## Previous delivery: stage (a)

- Passenger Line view now fetches /api/fleet before connecting to Socket.IO. Reconnection receives a new snapshot; real update age and freshness continue independently of simulation time. sampleData.js is retained only as a test fixture and is not imported by the application.
- The fleet, seed definitions and UI contain 22 assumed KSRTC buses, KSRTC-01 through KSRTC-22. There is no operator filter or private-bus styling. Both Fast and Ordinary are represented.
- Page scrolling is natural. The route card clips its contents and has one bounded vertical scroll area. One floating Jump to bus appears only when IntersectionObserver finds the selected marker outside that area. User scrolling suspends auto-follow; jumping resumes it.
- Fast-service not-stopping rows collapse by default. Show all stops expands them. Projection uses original cumulative route distance even when a source stop is hidden. Ordinary service displays every passenger stop. Shiroor toll plaza is excluded from passenger rows and future seed rows; old coordinate-review files remain provenance, not a passenger stop list.
- Desktop bus information is sticky, without a separate panel scrollbar. Mobile retains the 96 px collapsed / 60dvh expanded bottom sheet. The fleet strip filters the selector by running, waiting or incident-delayed status; clicking an active filter again clears it.
- Scheduled times and ETA ranges come from backend trip profiles. The UI does not substitute static sample estimates. Map remains a clearly labelled placeholder.

## Diagnosis before code changes

The existing backend answered with 22 buses; a real Socket.IO client through Vite's port 5173 received both the initial snapshot and live ticks. The passenger app imported only static samples and opened no fleet socket, so it could never show the running engine. Browser console inspection showed no original application errors. The layout constrained the entire app to one viewport, allocated the route only leftover height, left route-card overflow visible and gave the desktop right column its own scrollbar. Both server ports were already occupied; duplicate npm run dev launches failed rather than replacing the existing servers.

Browser console and rendered geometry were inspected directly. HTTP and socket traffic were verified through the local proxy with a real client; a graphical browser Network-panel capture was not available through the browser inspection API. These checks do not claim such a capture.

## Run and review

Requires Node 22.12+ and npm. Install dependencies with npm install. Copy .env.example to .env if needed; keep credentials local.

```sh
npm run dev
```

Open http://localhost:5173/. API defaults to http://127.0.0.1:3001. If the servers are already running, reuse them; another launch reports occupied ports. Do not kill unrelated processes. Vite proxies /api, /health and /socket.io to VITE_API_PROXY_TARGET.

```sh
npm run fleet:status
npm run fleet:preview
npm test
npm run lint
npm run format:check
npm run build
```

fleet:status inspects the running backend. fleet:preview requires no HTTP server, database or internet and advances two simulated minutes. npm run build produces frontend/dist.

For stage (a), check both directions, select a moving and a waiting bus, filter using the fleet strip, expand/collapse the mobile panel, and scroll away from a marker to check the single Jump to bus control. Verify visible keyboard focus, no horizontal page overflow, and the permanent banner at 360, 768 and 1280 px. A short route that fits entirely in its scroll area correctly needs no jump button.

## Route data and provenance

The live route contains Bhatkal KSRTC stand, Purvarga, Shiroor, Yedthere, Byndoor, Uppunda, Maravanthe, Trasi and Kundapur KSRTC stand. Reverse direction reverses this sequence and measures distance from Kundapur.

- data/route.json: saved OSRM road geometry trimmed to terminal projections, original geometry retained, and measured directional legs.
- data/stops.json: nine provisional OSM coordinates, projections, cumulative distances and source links.
- data/confirmed-stop-list.json and stop-selections.json: the final nine names and chosen candidate IDs.
- data/STOP_REVIEW.md: zero sequence conflicts, projection offsets and dropped-stop reasons.

OSM data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright, under ODbL. Saved road geometry derives from OSRM, https://project-osrm.org/docs/v5.24.0/api/. The application makes no routing or geocoding requests at startup. A future Map tab requires online OSM tiles and visible attribution; offline tiles are not bundled.

## Timing model and assumptions

The fleet count **22 is an assumed demo number, not an official fleet count**. All operator assignments are KSRTC demo assignments. Bus numbers are demonstration identifiers, not registrations. Service mix, trip timings and incident parameters are assumptions.

backend/src/simulation/config.js is the single fleet/timing configuration file. Current SEED and SPEED_MULTIPLIER environment values are read on restart. The legacy simulator remains a test fixture. The live provider defaults to SIM_SPEED=20, emits every real second and accepts 10/20/30/60. Provider timing and fault parameters are centralized in backend/src/simulation/config.js.

- One-way trip: 50 simulated minutes, fixed seeded per-bus jitter ±4 minutes.
- Intermediate dwell: 20–40 simulated seconds, included in that trip budget. Ordinary serves all nine stops; Fast omits Purvarga.
- Terminal layover: 30 simulated minutes, fixed per-bus jitter ±3 minutes.
- Nominal full cycle: 2 × (50 + 30) = 160 simulated minutes.
- Eleven buses start from each terminal, evenly phased across each full cycle; nominal group headway 160/11 ≈ 14.55 minutes. The second group has a half-headway offset. Individual timing jitter changes actual departure spacing.
- Startup uses existing cycle phases: buses are already running and waiting. The default seed initializes 13 running / 9 waiting. Starting groups remain 11 each; instantaneous current-direction counts change as buses turn around. Waiting buses may share the same terminal coordinates, with distinct cycle phases.
- Movement follows the stored road polyline, with slower stop/town zones and faster intervening segments. A monotonic elapsed clock avoids wall-clock adjustments changing distance.
- State transitions: WAITING_AT_TERMINAL → RUNNING → ARRIVED → WAITING_AT_TERMINAL. ARRIVED is an instantaneous event rather than extra travel time.
- Delay recovery: actual departure = max(actual arrival + 10 simulated minutes, planned arrival + configured layover). The rule is implemented and tested; provider incidents supply late arrivals.

Schedules, estimates and layovers use the simulation clock; future planner times will use it too, starting at 07:00 by default and wrapping at midnight. Updated X s ago / Fresh / Delayed / Stale always use real timestamps. At 20x a 50-minute trip takes 2.5 real minutes and a 30-minute layover takes 1.5 real minutes.

## Incidents — provider implemented, presenter controls pending

Seeded departure rolls: 30% chance of one incident and 8% chance of a second, placed at 15–85% of the trip, with total added delay capped at 30 simulated minutes.

| Incident        | Movement    | Simulated duration | Reason                       |
| --------------- | ----------- | ------------------ | ---------------------------- |
| Heavy traffic   | speed ×0.35 | 4–8 min            | Heavy traffic                |
| Road work       | speed ×0.4  | 3–6 min            | Road work                    |
| Tyre puncture   | stopped     | 10–18 min          | Tyre puncture, changing tyre |
| Minor breakdown | stopped     | 12–25 min          | Minor breakdown              |
| Road blockage   | speed ×0.3  | 5–10 min           | Road blockage ahead          |
| Medical stop    | stopped     | 4–8 min            | Short unscheduled stop       |

Presenter controls will provide selected/random incident triggers, clear all, pause/resume, speed, seed and steady-state restart. incident:started / incident:cleared and incident reason/since in bus:update are implemented for accepted telemetry.

## Planner — specified for stage (d), not implemented yet

GET /api/plan?from=<stopId>&to=<stopId>&limit=3 will infer direction from route order, validate directional ordering, and reject invalid/same-stop input clearly. Candidates run in that direction, have not passed From, or wait at the origin terminal before it. Rank by ETA at From; label the first Best option and return two alternatives. Within about 150 m show At stop now. Delayed buses stay eligible with the reason and widened ETA. Empty: No buses expected in the next 2 hours.

ETA will sum remaining travel/dwell and known incident effects. Range low = ETA − max(1 minute, 8% remaining); high = ETA + max(2 minutes, 20% remaining), plus 5 minutes for a stopped incident. Never display a precise incident arrival. Results show arrival at From, arrival at To, service/state/freshness and incident reason. Selection opens the Line view. Geolocation will be used only in the browser to snap to a nearest measured stop, never stored or sent to the backend.

## API and sockets currently implemented

- GET /health: application liveness, fleet size and route-data status; not a database health check.
- GET /api/fleet: buses, directional stops, summary, simulatedAt, seed, speed, timing and provenance.
- GET /api/buses: data array and snapshot meta.
- GET /api/buses/:id: single data bus. Invalid syntax returns 400 INVALID_BUS_ID; unknown identity returns 404 BUS_NOT_FOUND.
- Unknown endpoints: 404 NOT_FOUND. Malformed JSON: 400 INVALID_JSON; oversized bodies: 413 PAYLOAD_TOO_LARGE. Internal errors hide server details.

Each socket joins route:<routeId>, receives route:snapshot before updates, then bus:update per bus and fleet:summary each tick. State boundaries emit bus:state. route:subscribe validates routeId, acknowledges and emits a snapshot. Updates include real updatedAt, simulatedAt, source coordinates, distance, last/next-stop progress and gps:SIMULATED. etaRange is null until implemented. No driver-authentication or presenter mutation endpoints exist yet.

## Database tools

PostgreSQL stores accepted telemetry. Migrations are checksum verified, and seeding runs in a transaction. The provider simulates bus movement in memory.

```sh
npm run db:local
npm run migrate
npm run db:status
npm run test:db
```

The local project cluster uses port 55432. The demo database is seeded with 22 buses and 18 directional stop records. Seed validation checks coordinates, fingerprints and provisional provenance. Telemetry latest/history tables are created by migration 003 and populated only by ingestion. Driver PINs use salted scrypt hashes; authentication UI is pending. The test PIN is 2468 unless configured otherwise.

The isolated test:db suite creates a random temporary schema, runs migrations/seed twice, verifies constraints/backfill/rollback/PIN hashes and removes only that schema. Its two-terminal route fixture is not approval for the production stops. Seeding resets trips only for the reserved demo buses; it does not reset unrelated routes.

## Five-minute demo at 20x — available after stages (b)–(d)

1. 0:00 — Open Line; show the simulated banner, 07:00-based moving clock and already-spread KSRTC fleet.
2. 0:45 — Open planner: Kundapur → Bhatkal. Compare Best option with two alternatives.
3. 1:30 — Open presenter tools and trigger a tyre puncture on the best bus before From.
4. 2:00 — Watch the reason, widened ETA and planner re-ranking. Select the new best bus and inspect its Line position.
5. 3:00 — Clear incidents or let the bus recover; observe shortened layover with a 10-minute minimum.
6. 4:00 — Pause/resume; restart with the same seed to reproduce the initial fleet. Finish by showing the permanent simulation banner.

For stage (b), use npm run gps:status and review the live Line view. Manual incident controls and planner UI remain pending.

## Troubleshooting

- Frozen positions: confirm /api/fleet responds and the /socket.io proxy connects. Current stale/connection states retain last known positions rather than reverting to samples.
- Port occupied: reuse the existing servers, or stop the specific process you own before starting another copy.
- API error: start the backend and use Retry. Changing PORT also requires updating VITE_API_PROXY_TARGET and restarting Vite.
- Route should contain nine stops, or eight served stops with Fast. Check the stored route data if the list differs.
- Kannada toggle: English remains visible while every Kannada key is TODO: reviewed translation. No machine translations are supplied.
#   k s r t c _ l i v e _ m o c k  
 