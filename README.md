# Karavali — Bhatkal–Kundapur bus tracker

Karavali is an independent college demonstration of fleet tracking and trip planning. The fleet consists of 22 simulated KSRTC buses, with Fast and Ordinary services. The bus numbers, timetable, timings, and incidents are demonstration values. The permanent banner reads **Simulated GPS - college demonstration**. The project does not use official KSRTC branding or an operational feed.

## Run locally

Prerequisites: Node.js 22.12 or later, npm, and a running PostgreSQL instance with an existing database. From the repository root:

```sh
npm install
npm run dev
```

Open [Karavali](http://127.0.0.1:5173) when the launcher reports that all 22 buses are ready. On first launch the preflight creates .env from .env.example and generates a local GPS API key. It checks PostgreSQL, applies checksum-verified migrations, and seeds the demo only if the application tables are empty. Set DATABASE_URL in .env if the example database or credentials differ from yours. Ctrl+C stops Vite and the backend. PostgreSQL runs independently.

| Command                                             | Purpose                                                                                                                                                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run db:local / npm run db:stop                  | Start or stop the workspace PostgreSQL cluster on 127.0.0.1:55432. Startup can create the cluster and database. It preserves an existing .env and writes its connection setting to ignored .local/connection.env. |
| npm run migrate / npm run db:status                 | Apply migrations explicitly or inspect database counts and seed records.                                                                                                                                          |
| npm run seed                                        | Explicitly reconcile the reserved demo route, stops, and bus seed rows. This resets trips for the seeded demo buses. Normal startup skips the seed if the application tables contain data.                        |
| npm run fleet:status / npm run gps:status           | Inspect the live fleet, or check provider connectivity, ingestion counters and persisted telemetry without printing the key.                                                                                      |
| npm test / npm run test:db                          | Run application regressions or PostgreSQL integration checks in isolated temporary schemas.                                                                                                                       |
| npm run lint / npm run format:check / npm run build | Check source and formatting, or build the frontend into frontend/dist. Use npm run format to apply formatting.                                                                                                    |

Optional accessibility audit against a running development server: npx lighthouse http://127.0.0.1:5173/#/user --only-categories=accessibility.

### Configuration

| Variable                               | Meaning                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| DATABASE_URL                           | PostgreSQL connection string.                                                                                                               |
| HOST, PORT                             | Backend bind address and port. Defaults: 127.0.0.1 and 3001.                                                                                |
| FRONTEND_ORIGIN, VITE_API_PROXY_TARGET | Browser origin allowed by the API and Vite's backend target. Defaults: http://localhost:5173 and http://127.0.0.1:3001.                     |
| GPS_API_KEY                            | Local simulated provider key, at least 16 characters. Sent in the X-API-Key header.                                                         |
| GPS_WEBHOOK_URL, GPS_WEBHOOK_KEY       | Optional push delivery URL and key. The receiver defaults to GPS_API_KEY when GPS_WEBHOOK_KEY is unset.                                     |
| SIM_SPEED                              | Simulation multiplier: 10, 20, 30, or 60. Default: 20.                                                                                      |
| SIM_START_TIME                         | Initial simulation clock in Asia/Kolkata, using HH:MM. Default: 07:00. If persisted simulated time is later, startup resumes just after it. |
| SEED                                   | Reproducible fleet calibration, incident draws, and simulated telemetry faults.                                                             |
| DEMO_DRIVER_PIN                        | Demo seed PIN, default 2468. The database stores salted scrypt hashes. There is no driver sign-in interface yet.                            |

### Troubleshooting

- **PostgreSQL unavailable:** start your PostgreSQL instance and check DATABASE_URL. If you use the workspace cluster, run npm run db:local before restarting the app.
- **Port occupied:** use the existing Karavali instance, or stop the process you started before launching again. If you change PORT, update VITE_API_PROXY_TARGET and restart Vite too.
- **No fresh positions:** use Retry after restoring the API. Run npm run gps:status to check the provider, and check that Vite forwards /api and /socket.io to the backend.
- **Kannada:** EN / ಕನ್ನಡ switches the passenger and admin screens and saves the choice on this browser. The Kannada copy is a draft pending review by a Kannada speaker. Stop names in the planner and reminder text use the selected language. Bus identifiers, custom stop names and custom incident descriptions retain their original spelling.

## User and Admin dashboards

The header has a 44 px User/Admin switch, simulation time and speed, EN/ಕನ್ನಡ, and the permanent demonstration banner. User is the first-visit default. The last dashboard is remembered locally, and an explicit hash takes precedence.

- [User dashboard](http://127.0.0.1:5173/#/user): choose **Destination** first. If From is empty, the planner asks the browser for location and fills the nearest route stop. The browser keeps raw coordinates in memory for the nearest-stop calculation and sends only stop IDs. Users can edit From, request their location again, or swap stops. A manual From selection takes precedence over an in-flight location request.
- The planner refreshes up to three ranked buses and selects **Best option** automatically. A user can select an alternative. The Line view highlights boarding through destination, dims other stops, marks the boarding and exit stops, and shows the selected bus's next stop and destination ETA. Fast service skips Purvarga; **Show all stops** reveals it. If live estimates become stale, the last known selected bus position can remain visible without a countdown.
- With no trip selected, browse the 22-bus fleet by direction and filter by running, waiting, delayed, or offline. The Line view tracks one selected bus, follows its marker until the user scrolls away, and offers **Jump to bus** when the marker is out of view. The secondary Map tab shows the saved route, stops and selected bus on Leaflet.
- [Admin dashboard](http://127.0.0.1:5173/#/admin): live GPS devices, speed controls, delay scheduling and custom stops, available without a login. Both views read the same ingested feed.

To demo the current app, open User, choose Trasi from Shiroor, compare Best option and its alternatives, and check the highlighted journey and arrival at Trasi. Swap the stops to see the reverse trip. Switch to Admin to see the live fleet count, then back to User to resume the same trip.

### Boarding reminders

1. In **User**, select **Kundapur Bus Stand (KSRTC stand)** as the destination and **Shiroor** as **From**.
2. Pick an option whose pickup estimate starts above 10 minutes to see a countdown to the reminder. Choose **Remind me 10 min before pickup** and allow browser notifications. **Boarding reminders** shows the saved bus and boarding stop and lets you cancel.
3. Close the User tab. Leave `npm run dev` running. When the earliest pickup estimate reaches 10 simulated minutes, the device shows a notification. Tap it to reopen the journey and the same bus trip.

Reminders use the earliest end of the **pickup** ETA range. At 20× speed, 10 simulated minutes take 30 real seconds. A pickup already within the window triggers immediately. If the bus is boarding, the message says it is at the stop. Delays can change a pending reminder's trigger. Planner re-ranking keeps the chosen trip, stale or disconnected GPS suspends evaluation, and passing the stop or restarting the simulation expires the reminder.

Web Push needs a supported browser, permission, and internet access to its push service. Use the usual loopback URL on the development computer or HTTPS on another device. On iOS and iPadOS, add Karavali to the Home Screen and open it there before enabling notifications. Keep OS notifications enabled for the browser. The server generates and persists Web Push signing keys on first launch. Set the optional `PUSH_CONTACT` to the maintainer's mailto address or HTTPS URL for a deployment.

The reminder endpoints are `GET /api/reminders/key` for the public push key, `GET /api/reminders` for the browser's reminder list, `POST /api/reminders` to register a specific bus trip and subscription, and `DELETE /api/reminders/:id` to cancel. A random token stored by this browser scopes list, create and cancel. Records contain stop and trip IDs and the browser push subscription. The worker clears the subscription after a reminder ends and removes records after 24 hours. Reminders use the selected stops and do not collect device location.

If you miss your bus, tap **I missed my bus** in the planner. Your stops stay selected, Karavali cancels any pending pickup reminder for that trip, and the next eligible bus appears with its own reminder button. The planner uses the repeatable `excludeTrip` query parameter to skip missed trips before ranking the available buses.

### On-board tracking and get-off alerts

1. Plan **Shiroor → Kundapur Bus Stand** and select the bus you intend to board. The selected trip stays available after it passes Shiroor.
2. Once the bus reaches Shiroor, tap **I’m on board**. The line view stays pinned to that trip and shows the next stop and remaining stops. Allow notifications to receive a get-off alert. The ride can still be tracked if permission is denied.
3. With the Karavali server running, close the passenger tab. The alert arrives when the bus leaves Trasi and Kundapur is next. Tap it to reopen the journey. Use **End ride** to cancel a pending alert.

Get-off alerts use fresh simulated GPS and the stops served by the selected bus. An alert expires if the destination has already been reached or the trip has changed. The reminders API accepts `kind: "alighting"` for a get-off alert and defaults to `kind: "boarding"` when omitted.

## Architecture and interfaces

```mermaid
flowchart LR
  P["Embedded Demo GPS Provider"] -->|"Authenticated HTTP polling"| A["MockGpsAdapter"]
  P -. optional webhook .-> I["Validate, deduplicate, map-match"]
  A --> I
  I --> DB[("PostgreSQL: latest and history")]
  I --> API["Fleet and planner REST API"]
  I --> WS["Socket.IO"]
  API --> UI["React User and Admin dashboards"]
  WS --> UI
  I --> R["Boarding ETA reminder worker"]
  R -->|"Web Push"| N["Browser service worker and device notification"]
```

- **frontend/** — React/Vite, planner, line view, bus panel, and shared dashboard header. The app fetches a fleet snapshot before subscribing to Socket.IO and receives a new snapshot after reconnect. Test fixtures live under frontend/test.
- **backend/** — Express, Socket.IO, PostgreSQL migrations and seed, provider, simulation, ingestion, and trip planning. The provider is an Express module mounted at /mock-gps/v1 in the same backend process. The HTTP adapter is the boundary between provider and ingestion. The real-feed adapter stub requires an authorized feed contract with consistent vehicle IDs, timestamps, units, and route/trip assignments.
- **data/** — current route and stops, the validated ordered list, and retained coordinate provenance. **scripts/** contains startup, local database, and diagnostics tools.

| Method and path                             | Definition                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /health                                 | Backend liveness with fleet and route-data status.                                                                                                                                                                                                                                  |
| GET /api/fleet                              | Current buses, directional stops, summary, simulated time, multiplier and route metadata.                                                                                                                                                                                           |
| GET /api/buses                              | Bus list and snapshot metadata.                                                                                                                                                                                                                                                     |
| GET /api/buses/:id                          | One bus. Invalid IDs return 400. Unknown buses return 404.                                                                                                                                                                                                                          |
| GET /api/plan?from=shiroor&to=trasi&limit=3 | Ranked options with pickup and destination ranges, direction, service, boarding state, and incident details. Limit accepts 1–3. Equal or unknown stops return 400. Reverse trips are supported by inferring direction; a conflicting optional direction returns 400 REVERSED_STOPS. |
| GET /api/provider/status                    | Adapter connection, mode, and ingestion counters.                                                                                                                                                                                                                                   |
| GET /mock-gps/v1/vehicles                   | Authenticated vehicle/device list and calibration.                                                                                                                                                                                                                                  |
| GET /mock-gps/v1/positions?since=0          | Authenticated batch from the delivery log, with nextSeq, simulated time, and provider counters.                                                                                                                                                                                     |
| GET /mock-gps/v1/stream                     | Authenticated server-sent packet feed. The built-in adapter uses polling.                                                                                                                                                                                                           |
| POST /ingest                                | Optional authenticated webhook accepting a packets array of up to 100 items.                                                                                                                                                                                                        |

Socket clients join route:<routeId>. They receive route:snapshot, followed by bus:update and fleet:summary. route:subscribe validates the requested route and returns a snapshot. The socket interface can forward bus:state, incident:started, and incident:cleared events when emitted by its source. Incident details are also carried on the accepted bus snapshot.

### Telemetry, freshness, and ETA

Provider packets identify the simulated feed and include packetSeq, deviceId, vehicleNo, tripId, UTC ts, lat/lng, speedKmh, headingDeg, ignition, gpsFix, satellites, hdop, odometerKm, signalStrength, batteryV, status, and eventCode. Trip metadata carries direction, planned/actual departure, and delay; an incident carries type, reason, timing, and movement effect. deliverySeq and nextSeq are delivery cursors. packetSeq identifies and orders device updates, and is the SSE event ID. The provider holds up to 10,000 recent deliveries.

Ingestion rejects fixes over 250 m from the road, projects the remaining fixes onto the saved polyline, and commits before publishing. Duplicate and older sequence/timestamp packets cannot overwrite a newer bus state. PostgreSQL holds latest positions and two simulated hours of history. A failed write leaves the poll cursor available for retry.

| State   | Real time since receipt | Display                                                                                                          |
| ------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Fresh   | Under 30 seconds        | Live position and ETA.                                                                                           |
| Delayed | 30–90 seconds           | Amber status and update age. The planner widens the range by two minutes at either end, with a zero lower bound. |
| Stale   | Over 90 seconds         | Last known position with a gray marker, no live countdown. Stale buses are excluded from recommendations.        |
| Offline | Over 120 seconds        | Included in the offline fleet count.                                                                             |

ETA includes remaining segment travel, dwell, terminal waiting, and known incident effects. Let R be the remaining simulated minutes including estimated incident delay. The lower bound is R − max(1 min, 8% of R), rounded down and clamped to zero. The upper bound is R + max(2 min, 20% of R), rounded up, plus five minutes for a stopped incident. Dwell estimates use the midpoint of the configured dwell window when the exact remaining dwell is unknown.

The planner considers buses serving both stops in the requested order that are approaching From or waiting at the origin terminal. It excludes buses that have passed From and estimates beyond the two-hour horizon. A fresh bus dwelling within about 150 m of the pickup can be **At stop now**. Options rank by pickup-range midpoint, then by upper bound and bus ID. Incident delays and reasons remain visible. The empty message is “No buses expected in the next 2 hours.”

## Fleet and route data

Simulation settings are in backend/src/simulation/config.js. Nominal one-way travel is 50 simulated minutes with a seeded ±4 minute bus variation. Intermediate dwell of 20–40 seconds is included. Terminal layover is 30 ±3 minutes, making the nominal round trip cycle 160 minutes. Eleven buses start from each terminal, with group phases spaced about 14.55 minutes apart and a half-headway offset between groups. Buses are already spread across running and waiting phases at startup. Actual departure is the later of actual arrival + 10 minutes and planned arrival + configured layover.

Movement follows the saved polyline and slows near stops. The provider advances using elapsed monotonic time and publishes every real second. At 20×, 50 simulated minutes take 2.5 real minutes. Fault settings simulate 5–15 m of jitter, 2% packet loss, 2.5% packet delay, 1.5% duplicates, short periodic outages on two seeded devices, and 3% weak HDOP. These are demo assumptions.

Departure rolls give a 30% chance of a first incident and an independent 8% chance of a second, placed between 15% and 85% of the trip. Extra delay is capped at 30 simulated minutes per trip.

| Incident        | Movement  | Simulated duration | Passenger reason             |
| --------------- | --------- | ------------------ | ---------------------------- |
| Heavy traffic   | 35% speed | 4–8 min            | Heavy traffic                |
| Road work       | 40% speed | 3–6 min            | Road work                    |
| Tyre puncture   | Stopped   | 10–18 min          | Tyre puncture, changing tyre |
| Minor breakdown | Stopped   | 12–25 min          | Minor breakdown              |
| Road blockage   | 30% speed | 5–10 min           | Road blockage ahead          |
| Medical stop    | Stopped   | 4–8 min            | Short unscheduled stop       |

data/route.json contains the saved OSRM geometry, including the original line and measured directional legs. data/stops.json contains full-precision cumulative distances and coordinates. data/confirmed-stop-list.json defines the expected order. data/stop-candidates.json, data/stop-selections.json and data/sources/ retain the historical coordinate audit. The reverse direction reverses the stop order and measures distance from Kundapur. No network routing or geocoding runs at startup.

Coordinates remain provisional. The 49.691 km route follows the stored road between terminal projections. A stand coordinate and its road projection can differ. See [OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright) and the [OSRM routing API](https://project-osrm.org/docs/v5.24.0/api/).

### Stop audit

**Zero sequence conflicts.** Every distance was recomputed by projection onto the saved OSRM line; full precision is retained in stops.json. The displayed rounded kilometres are not used for calculations. Coordinates remain **auto-selected, provisional**. Road endpoints are projections, not a claim that the stored road enters each stand.

| Stop                             | Candidate | Route km | Previous segment km | Road offset m |
| -------------------------------- | --------- | -------: | ------------------: | ------------: |
| Bhatkal Bus Stand (KSRTC stand)  | C01       |    0.000 |               0.000 |           901 |
| Purvarga                         | C02       |    3.308 |               3.308 |            19 |
| Shiroor                          | C11       |   11.465 |               8.157 |             4 |
| Yedthere                         | C13       |   16.300 |               4.835 |            11 |
| Byndoor                          | C18       |   18.494 |               2.194 |            16 |
| Uppunda                          | C19       |   20.961 |               2.467 |             8 |
| Maravanthe                       | C21       |   32.902 |              11.941 |           324 |
| Trasi                            | C23       |   37.795 |               4.893 |            31 |
| Kundapur Bus Stand (KSRTC stand) | C24       |   49.691 |              11.896 |            23 |

#### Dropped stops

- Sarpankatte: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Sodigadde: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Gorte: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Karikalkatte: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Shiroor market: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Shiroor pete: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Karnigadde: dropped by user; no distinct eligible OSM point, duplicate projection or non-stop landmark candidate.
- Shiroor toll plaza: previously removed; non-stop landmark.

## Interface design specification

### Design principles

1. **Glanceable.** A passenger at a bus stand in sunlight must read "where is my bus, when does it come" in two seconds.
2. **Honest.** Always show data freshness and the simulated-GPS banner. Never show a precise-looking time when the data is stale. Show ranges, not false precision.
3. **Line first, map second.** The vertical route line is the default view. The secondary Map tab shows the Leaflet reference map.
4. **Mobile first.** Design at 360 px width first. Large touch targets, one-hand use.
5. **Low bandwidth, low effort.** No heavy images, bundled fonts, minimal animation cost.
6. **Bilingual-ready.** Every label can show Kannada beside English.

---

### Design tokens

#### Color

| Token         | Hex       | Use                                      |
| ------------- | --------- | ---------------------------------------- |
| `--red-700`   | `#A4161A` | Primary brand, header, active bus marker |
| `--red-600`   | `#C1121F` | Buttons, highlights, "Next stop"         |
| `--red-100`   | `#FDE8E8` | Soft red backgrounds, selected row       |
| `--ink-900`   | `#1B1B1F` | Primary text                             |
| `--ink-600`   | `#52525B` | Secondary text                           |
| `--ink-400`   | `#A1A1AA` | Disabled, muted lines                    |
| `--paper`     | `#FAFAF7` | Page background                          |
| `--white`     | `#FFFFFF` | Cards                                    |
| `--line`      | `#E4E4E7` | Dividers, borders                        |
| `--amber-500` | `#F59E0B` | Delayed freshness                        |
| `--green-600` | `#15803D` | Fresh data, on-time                      |
| `--slate-700` | `#334155` | Stale state, offline                     |
| `--sim-bg`    | `#FFF4CC` | Simulation banner background             |
| `--sim-ink`   | `#5C4400` | Simulation banner text                   |

Operator colors (always paired with a text label and an icon, never color alone):

- **KSRTC bus:** `--red-600` solid marker

Dark theme (optional, later): paper `#121214`, card `#1C1C20`, text `#F4F4F5`, keep reds at 500-level for contrast.

#### Typography

- Latin: **Geist** (bundled via npm, no runtime Google Fonts request). Fallback: system-ui.
- Kannada: **Noto Sans Kannada** (bundle the subset), fallback system Kannada font.
- Monospace (times, vehicle numbers): Geist Mono.

| Role                  | Size / line-height | Weight |
| --------------------- | ------------------ | ------ |
| Display (ETA minutes) | 40 / 44            | 700    |
| H1 page title         | 24 / 30            | 700    |
| H2 section            | 18 / 24            | 600    |
| Body                  | 16 / 24            | 400    |
| Stop name             | 16 / 22            | 600    |
| Caption / meta        | 13 / 18            | 400    |
| Chip                  | 12 / 16            | 600    |

Minimum body size 16 px. Never go below 12 px.

#### Spacing, radius, elevation

- Spacing scale: 4, 8, 12, 16, 24, 32 px. Page gutter 16 px on mobile, 24 px on desktop.
- Radius: chips 999 px, buttons 10 px, cards 14 px, bottom sheet 20 px top corners.
- Elevation: card `0 1px 2px rgba(0,0,0,.06)`, floating panel `0 8px 24px rgba(0,0,0,.12)`. Prefer borders over heavy shadows.
- Touch targets: minimum 44 x 44 px.

#### Iconography

Simple outline icons (24 px, 2 px stroke): bus, clock, pin, refresh, wifi-off, swap-direction, info, user, steering wheel, play, stop. Use one icon set (e.g. Lucide). Draw the bus icon as a generic side-on bus, not a branded vehicle.

---

### Layout

- Mobile: one column with the destination-first planner above the route. The bus panel is a bottom sheet (collapsed 96 px, expands to 60% height).
- At 600 px, the line and sheet are centered on a wider canvas. At 1024 px, the line occupies the left column (420 px) and the bus panel docks on the right.
- The dashboard header and simulation banner stay sticky. The line has one vertical scroll region. Base width is 360 px with no horizontal page scroll.

### Core component: Route line view ("Where is my Train" style)

Vertical timeline, stops listed top to bottom in the selected direction.

```
 10:05   o  Bhatkal Bus Stand              Passed
          |
          |  6.2 km
          |
 10:14   o  Shiroor                        Passed
          |
          |  4.8 km
          |
         [BUS]  KSRTC 12 - 52 km/h
          |
          |  3.1 km  (about 4-5 min)
          |
 10:30   (O) Yedthere                      NEXT  - est 10:29-10:32
          |
          |  5.0 km
          |
 10:41   o  Byndoor                        Upcoming
          |
         ...
 11:10   o  Kundapur Bus Stand             Upcoming
```

**Stop row**

- Left column: scheduled time (monospace, `--ink-600`). If the estimate differs, show the estimate under it in `--red-600`.
- Center: the line (2 px) and the stop dot (16 px).
- Right: stop name, then state chip.
- Between stops: distance label (caption) on the line.

**Stop states**

| State                  | Dot                                    | Text   | Chip            |
| ---------------------- | -------------------------------------- | ------ | --------------- |
| Passed                 | filled `--ink-400`                     | muted  | "Passed" (gray) |
| Next                   | ring 20 px `--red-600`, pulsing slowly | bold   | "Next" (red)    |
| Upcoming               | outlined `--ink-600`                   | normal | none or ETA     |
| Origin / terminal      | square dot                             | bold   | "Start" / "End" |
| Skipped (fast service) | dashed outline                         | muted  | "Not stopping"  |

**Line segments**

- Completed segments: solid `--ink-400`.
- Remaining segments: solid `--red-600`.
- Bus position: the colored part of the line ends where the bus is.

**Bus marker on the line**

- Circle 36 px with a bus icon, KSRTC red fill, white outline, small shadow.
- Positioned proportionally between last and next stop from `progressPercent` of that segment. Source: simulation data, never invented in the UI.
- Moves smoothly: interpolate position over the update interval (about 2 s), `transform` animation with ease-linear. No jumps. On a Stale state, stop animating and gray the marker.
- Label next to the marker: bus number and speed.

**Other buses** (optional): small 20 px markers on the same line, tap to switch the selected bus.

**Auto-scroll:** the line auto-centers on the bus position. If the user scrolls away, show a "Jump to bus" floating button.

---

### Components

#### Simulation banner (permanent)

- Full-width strip, `--sim-bg` background, `--sim-ink` text, 13 px, 36 px tall, sticky on top.
- Text: "Simulated GPS - college demonstration". Cannot be dismissed.

#### Header

- Project name "Karavali" with a small bus glyph, the User/Admin segmented switch, simulation clock and speed, and EN/ಕನ್ನಡ. Line/Map sits in the User dashboard.
- Background `--red-700`, text white, minimum 56 px. The mobile header can wrap to two rows.

#### Direction control

- Two labels with a swap button between them: "Bhatkal -> Kundapur". Tapping swap reverses the stop order and bus list.
- Large target (full-width row, 52 px).

#### Bus selector

- Dropdown / bottom-sheet list of buses for the current direction.
- Each item: KSRTC operator chip, bus number, service type (Fast / Ordinary), next departure or current state.
- Selected item shows a red left border.

#### Freshness chip

| State   | Rule              | Look                                                                             |
| ------- | ----------------- | -------------------------------------------------------------------------------- |
| Fresh   | update under 30 s | green dot + "Live - 4s ago"                                                      |
| Delayed | 30-90 s           | amber dot + "Delayed - 52s ago", ETA range widened                               |
| Stale   | over 90 s         | slate dot + "No signal - last seen 2m ago", live countdown hidden, marker grayed |

Always show text, not color only.

#### ETA block

- Display size minutes as a **range**: "4-6 min". Below it: "to Yedthere".
- When Stale, replace with "Last known position" and show the last stop passed.
- Never show seconds-level precision.

#### Bus info panel (bottom sheet / side panel)

Fields in order:

1. Bus number + operator chip + service type
2. Next stop and ETA range (largest element)
3. Speed (km/h), route progress bar with % and km remaining
4. Freshness chip
5. Scheduled vs estimated arrival at the final stop
   Progress bar: 8 px high, `--red-600` fill on `--line` track, labeled with both terminals.

#### Stop search and arrivals list (future design)

- Search field: "Where are you waiting?" with typeahead over stop names.
- Result: list "Arrivals at Shiroor": each row has operator chip, bus number, ETA range, direction. Sorted by soonest ETA.
- Empty state: "No buses expected at this stop in the next 2 hours."

#### Map tab (secondary view)

- Leaflet, OSM tiles with visible attribution "(c) OpenStreetMap contributors".
- Route polyline in `--red-600`, 4 px. Stop markers: small circles with names on zoom. Bus markers match the line view (red KSRTC).
- "Fit route" button. If tiles fail, show a notice: "Map tiles unavailable - use Line view" and switch the tab automatically.

#### Buttons

- Primary: `--red-600` fill, white text, 48 px height, radius 10 px.
- Secondary: white fill, 1.5 px `--red-600` border, red text.
- Ghost: no border, red text.
- Focus ring: 3 px `#1D4ED8` at 2 px offset (keyboard).
- Disabled: `--line` fill, `--ink-400` text.

#### Toasts and inline alerts

- Network offline: slate bar "You are offline. Showing last known positions."
- Reconnected: green bar, auto-dismiss in 3 s.

---

### Driver interface (planned demo specification)

Simple, glove-friendly, no distractions. Route `/driver`.

**Login screen**

- Fields: Bus ID, PIN (numeric keypad). One primary button "Sign in".
- Error text below field, never a modal. Lock out after 5 failed tries for 60 s.

**Trip screen**

```
+------------------------------------------+
| [SIM] Simulated GPS - college demo       |
| KSRTC 12 - Fast - Bhatkal -> Kundapur    |
|                                          |
|        [  START TRIP  ]   (huge)         |
|                                          |
| Status: Not tracking                     |
+------------------------------------------+
```

- During a trip: big **END TRIP** button (red outline for safety, confirm with a hold-to-confirm), status "Tracking - sending every 2 s", last-ack time, current/next stop.
- Large status dot: green when updates acknowledged, amber when queued offline, slate when disconnected.
- No map, no scrolling, no text entry while a trip is active.

---

### Demo controls

The [Admin dashboard](#admin-dashboard) documents the presenter controls, live feed and custom stop editor.

### Motion

- Bus marker: linear interpolation over the update interval. No bounce.
- Next-stop ring: slow pulse (1.6 s). Disable under `prefers-reduced-motion`.
- Bottom sheet: 220 ms ease-out. Tab switch: instant or 150 ms fade.
- No parallax, no decorative animation.

---

### Content and microcopy

Tone: plain, short, helpful. Use "bus", not "vehicle".

| Situation | Copy (EN)                                      | Copy (Kannada, review with a native speaker) |
| --------- | ---------------------------------------------- | -------------------------------------------- |
| Banner    | Simulated GPS - college demonstration          | (add reviewed translation)                   |
| Next stop | Next stop                                      | (add reviewed translation)                   |
| Fresh     | Live - {n}s ago                                | (add reviewed translation)                   |
| Stale     | No signal - last seen {n} min ago              | (add reviewed translation)                   |
| No buses  | No buses expected in the next 2 hours          | (add reviewed translation)                   |
| Offline   | You are offline. Showing last known positions. | (add reviewed translation)                   |

Have a Kannada speaker review every translation before shipping. Do not machine-translate safety or status text unreviewed.

Time format: 12-hour with am/pm for passengers ("10:30 am"), ranges as "10:29-10:32".

---

### Accessibility

- Contrast: text 4.5:1 minimum, large text and UI elements 3:1. Check `--red-600` on white (passes), amber on white (use dark text on amber backgrounds).
- Never use color alone: every status has text and an icon or shape.
- Keyboard: all controls reachable, visible focus ring, logical tab order (banner, header, direction, selector, line, panel).
- Screen readers: the line is an ordered list; each stop row is a list item with a label such as "Yedthere, next stop, estimated 10:29 to 10:32". Announce bus moves politely (`aria-live="polite"`) only on stop changes, not every tick.
- Respect `prefers-reduced-motion` and text zoom to 200%.
- Tap targets 44 px minimum.

---

### States checklist (design every screen in all of these)

| State                   | Behavior                                                          |
| ----------------------- | ----------------------------------------------------------------- |
| Loading                 | Skeleton rows for the line, no spinner-only screens               |
| Empty (no active buses) | "No buses running right now. Next scheduled departure at {time}." |
| Fresh                   | Normal view                                                       |
| Delayed                 | Amber chip, widened ETA                                           |
| Stale / disconnected    | Slate chip, grayed marker, countdown hidden                       |
| Offline                 | Offline bar, last known data shown                                |
| Out of service          | Bus row grayed, "Out of service" chip                             |
| Map tiles failed        | Notice, switch to Line view                                       |
| Error (API)             | Plain message and a Retry button                                  |

---

### Responsive behavior

- **360-599 px:** single column, bottom-sheet panel, stop names wrap to two lines max.
- **600-1023 px:** wider line column, panel as a sheet anchored to the bottom with max width 560 px centered.
- **>= 1024 px:** two-column layout, map tab content visible beside the line, panel docked right.
- The line view scrolls vertically only. The banner and header stay sticky.

---

Use tokens from frontend/src/tokens.css. Show OSM attribution wherever map data or tiles appear.

## Admin dashboard

Open **Admin** in a second tab and keep **User** open in the first. The two views share the backend clock, route and ingested fleet. Admin uses the same design tokens, banner and language fallback. Controls stack on mobile. On desktop, control cards form a two-column grid with a full-width device table. The raw log can be paused independently of the clock.

The GPS card displays real receipt ages, rolling packet throughput and ingestion counters. Select a device by bus number, selector or route marker. Reveal or copy the local demo vendor key on demand. Disconnecting stops ingestion while the simulated provider keeps moving. Reconnecting resumes with current packets.

Clock presets are 10×, 20×, 30× and 60×. Custom speed accepts 1–120×. Pause freezes simulated time. Restart initializes a steady-state fleet at the current clock with the chosen seed. Per-bus overrides accept trip minutes or cruise km/h and rebuild the travel profile at its current road distance. Reset restores the seeded duration.

Manual delays can affect one bus, a random running bus, all running buses, or buses approaching a selected road segment on their current trip. Choose a reason, speed percentage (zero stops movement), simulated duration and optional future stop. An immediate delay at a terminal becomes visible while the bus is waiting. Active delays run one at a time per bus. Clear a delay individually or clear them all. Disable automatic incidents to suppress future random draws.

Add a stop by clicking the map or entering a distance from the first of two neighbouring stops. The form previews its measured position. Choose Fast, Ordinary or both. Both directional sequences require at least 300 m spacing around the new stop. Custom definitions persist separately in PostgreSQL and survive seeding. Saving, deleting or restoring defaults updates the shared route and rebuilds service profiles, including dwell. Each connected passenger receives the new stop list through Socket.IO.

### Admin API

Set ADMIN_ENABLED=false in .env to disable the dashboard API. It defaults to true for the local demo. GET /api/admin/state supplies diagnostic counters, controls, scheduled incidents and the last 50 delivered packets. GET /api/admin/key reveals the demo provider key. GET /api/geometry returns the saved southbound coordinates. POST /api/admin/{action} accepts JSON:

| Action                   | Payload                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| connection               | enabled (boolean)                                                                                                        |
| speed, pause, automatic  | value (number for speed, boolean otherwise)                                                                              |
| restart                  | seed                                                                                                                     |
| bus-speed                | busId and one of minutes, kmh or reset:true                                                                              |
| delay                    | scope (bus, all, random, segment), busId or segment endpoints from/to, type, factor, minutes, optional reason and stopId |
| clear                    | id, or an empty object to clear all                                                                                      |
| add-stop                 | name, distanceKm or point [longitude, latitude], services array                                                          |
| delete-stop, reset-stops | custom id for deletion, empty object for reset                                                                           |

### Five-minute demo

1. From User choose Bhatkal as Destination and Kundapur as From. Note the best bus and its pickup range.
2. Open Admin in a second tab, select that bus and create a tyre puncture. Watch the passenger options and widened ETA after the next accepted packet.
3. Add an Ordinary stop 1 km after Shiroor. Find its name in the User selector, then inspect an Ordinary bus line. Delete the demo stop when finished.
4. Disconnect the provider. Real receipt age passes 30 seconds for Delayed, 90 for Stale and 120 for Offline. Reconnect and watch the fleet recover.
5. Run npm run smoke against the running app to check health, provider authentication, ingestion and planner ranking.
