# Karavali Bus Tracker: Design System (design.md)

Design spec for the passenger and driver interfaces of the Bhatkal-Kundapur bus tracker (college mini project).
Visual direction: **KSRTC-inspired**, meaning red-bus warmth, plain public-transport clarity and a "Where is my Train" style line view.

> **Branding note.** This is an independent student project, not an official KSRTC product. Do not use the KSRTC logo, emblem, wordmark or official site layout. Use the project name "Karavali" and keep the permanent banner "Simulated GPS - college demonstration". Colors and tone are inspired by red state-transport buses; nothing here copies official branding.

---

## 1. Design principles

1. **Glanceable.** A passenger at a bus stand in sunlight must read "where is my bus, when does it come" in two seconds.
2. **Honest.** Always show data freshness and the simulated-GPS banner. Never show a precise-looking time when the data is stale. Show ranges, not false precision.
3. **Line first, map second.** The vertical route line is the default view. The Leaflet map is a secondary tab.
4. **Mobile first.** Design at 360 px width first. Large touch targets, one-hand use.
5. **Low bandwidth, low effort.** No heavy images, bundled fonts, minimal animation cost.
6. **Bilingual-ready.** Every label can show Kannada beside English.

---

## 2. Design tokens

### 2.1 Color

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
| `--amber-500` | `#F59E0B` | Delayed freshness, private-bus accent    |
| `--green-600` | `#15803D` | Fresh data, on-time                      |
| `--slate-700` | `#334155` | Stale state, offline                     |
| `--sim-bg`    | `#FFF4CC` | Simulation banner background             |
| `--sim-ink`   | `#5C4400` | Simulation banner text                   |

Operator colors (always paired with a text label and an icon, never color alone):

- **KSRTC bus:** `--red-600` solid marker
- **Private bus:** `--amber-500` marker with an outlined ring

Dark theme (optional, later): paper `#121214`, card `#1C1C20`, text `#F4F4F5`, keep reds at 500-level for contrast.

### 2.2 Typography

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

### 2.3 Spacing, radius, elevation

- Spacing scale: 4, 8, 12, 16, 24, 32 px. Page gutter 16 px on mobile, 24 px on desktop.
- Radius: chips 999 px, buttons 10 px, cards 14 px, bottom sheet 20 px top corners.
- Elevation: card `0 1px 2px rgba(0,0,0,.06)`, floating panel `0 8px 24px rgba(0,0,0,.12)`. Prefer borders over heavy shadows.
- Touch targets: minimum 44 x 44 px.

### 2.4 Iconography

Simple outline icons (24 px, 2 px stroke): bus, clock, pin, refresh, wifi-off, swap-direction, info, user, steering wheel, play, stop. Use one icon set (e.g. Lucide). Draw the bus icon as a generic side-on bus, not a branded vehicle.

---

## 3. Layout

### 3.1 App shell (passenger)

```
+------------------------------------------+
| [SIM] Simulated GPS - college demo       |  <- permanent banner (sticky)
+------------------------------------------+
| Karavali          [Line | Map]  [EN|ಕನ್ನ] |  <- header, tab switch
+------------------------------------------+
| Bhatkal  <->  Kundapur      [swap]       |  <- direction control
| [KSRTC 12  v]  Fast  Fresh * 4s ago      |  <- bus selector + status
+------------------------------------------+
|                                          |
|              ROUTE LINE VIEW             |
|                                          |
+------------------------------------------+
| Bus panel (bottom sheet on mobile)       |
+------------------------------------------+
```

- Mobile: single column, bus panel is a bottom sheet (collapsed 96 px, expands to 60% height).
- Desktop (>= 1024 px): two columns, line view on the left (420 px), bus panel and map tab on the right.

### 3.2 Breakpoints

`360` (base), `600` (large phone / small tablet), `1024` (desktop). No horizontal page scroll at any width.

---

## 4. Core component: Route line view ("Where is my Train" style)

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

- Circle 36 px with a bus icon, KSRTC red fill or private amber ring, white outline, small shadow.
- Positioned proportionally between last and next stop from `progressPercent` of that segment. Source: simulation data, never invented in the UI.
- Moves smoothly: interpolate position over the update interval (about 2 s), `transform` animation with ease-linear. No jumps. On a Stale state, stop animating and gray the marker.
- Label next to the marker: bus number and speed.

**Other buses** (optional): small 20 px markers on the same line, tap to switch the selected bus.

**Auto-scroll:** the line auto-centers on the bus position. If the user scrolls away, show a "Jump to bus" floating button.

---

## 5. Components

### 5.1 Simulation banner (permanent)

- Full-width strip, `--sim-bg` background, `--sim-ink` text, 13 px, 36 px tall, sticky on top.
- Text: "Simulated GPS - college demonstration". Cannot be dismissed.

### 5.2 Header

- Left: project name "Karavali" with a small bus glyph. Right: Line/Map tab switch (segmented control) and language toggle EN | ಕನ್ನಡ.
- Background `--red-700`, text white, height 56 px.

### 5.3 Direction control

- Two labels with a swap button between them: "Bhatkal -> Kundapur". Tapping swap reverses the stop order and bus list.
- Large target (full-width row, 52 px).

### 5.4 Bus selector

- Dropdown / bottom-sheet list of buses for the current direction.
- Each item: operator chip (KSRTC / Private), bus number, service type (Fast / Ordinary), next departure or current state.
- Selected item shows a red left border.

### 5.5 Freshness chip

| State   | Rule              | Look                                                                             |
| ------- | ----------------- | -------------------------------------------------------------------------------- |
| Fresh   | update under 30 s | green dot + "Live - 4s ago"                                                      |
| Delayed | 30-90 s           | amber dot + "Delayed - 52s ago", ETA range widened                               |
| Stale   | over 90 s         | slate dot + "No signal - last seen 2m ago", live countdown hidden, marker grayed |

Always show text, not color only.

### 5.6 ETA block

- Display size minutes as a **range**: "4-6 min". Below it: "to Yedthere".
- When Stale, replace with "Last known position" and show the last stop passed.
- Never show seconds-level precision.

### 5.7 Bus info panel (bottom sheet / side panel)

Fields in order:

1. Bus number + operator chip + service type
2. Next stop and ETA range (largest element)
3. Speed (km/h), route progress bar with % and km remaining
4. Freshness chip
5. Scheduled vs estimated arrival at the final stop
   Progress bar: 8 px high, `--red-600` fill on `--line` track, labeled with both terminals.

### 5.8 Stop search and arrivals list

- Search field: "Where are you waiting?" with typeahead over stop names.
- Result: list "Arrivals at Shiroor": each row has operator chip, bus number, ETA range, direction. Sorted by soonest ETA.
- Empty state: "No buses expected at this stop in the next 2 hours."

### 5.9 Map tab (secondary)

- Leaflet, OSM tiles with visible attribution "(c) OpenStreetMap contributors".
- Route polyline in `--red-600`, 4 px. Stop markers: small circles with names on zoom. Bus markers match the line view (red KSRTC, amber-ring private).
- "Fit route" button. If tiles fail, show a notice: "Map tiles unavailable - use Line view" and switch the tab automatically.

### 5.10 Buttons

- Primary: `--red-600` fill, white text, 48 px height, radius 10 px.
- Secondary: white fill, 1.5 px `--red-600` border, red text.
- Ghost: no border, red text.
- Focus ring: 3 px `#1D4ED8` at 2 px offset (keyboard).
- Disabled: `--line` fill, `--ink-400` text.

### 5.11 Toasts and inline alerts

- Network offline: slate bar "You are offline. Showing last known positions."
- Reconnected: green bar, auto-dismiss in 3 s.

---

## 6. Driver interface (demo only)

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

## 7. Demo controls (presenter panel)

Hidden behind a small gear icon, or `?demo=1`:

- Speed multiplier: 1x / 5x / 10x
- Reset demo
- Simulate network drop (triggers Delayed then Stale states)
- Bus out of service
  Visually separated, labeled "Presenter tools", never shown to normal users.

---

## 8. Motion

- Bus marker: linear interpolation over the update interval. No bounce.
- Next-stop ring: slow pulse (1.6 s). Disable under `prefers-reduced-motion`.
- Bottom sheet: 220 ms ease-out. Tab switch: instant or 150 ms fade.
- No parallax, no decorative animation.

---

## 9. Content and microcopy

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

## 10. Accessibility

- Contrast: text 4.5:1 minimum, large text and UI elements 3:1. Check `--red-600` on white (passes), amber on white (use dark text on amber backgrounds).
- Never use color alone: every status has text and an icon or shape.
- Keyboard: all controls reachable, visible focus ring, logical tab order (banner, header, direction, selector, line, panel).
- Screen readers: the line is an ordered list; each stop row is a list item with a label such as "Yedthere, next stop, estimated 10:29 to 10:32". Announce bus moves politely (`aria-live="polite"`) only on stop changes, not every tick.
- Respect `prefers-reduced-motion` and text zoom to 200%.
- Tap targets 44 px minimum.

---

## 11. States checklist (design every screen in all of these)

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

## 12. Responsive behavior

- **360-599 px:** single column, bottom-sheet panel, stop names wrap to two lines max.
- **600-1023 px:** wider line column, panel as a sheet anchored to the bottom with max width 560 px centered.
- **>= 1024 px:** two-column layout, map tab content visible beside the line, panel docked right.
- The line view scrolls vertically only. The banner and header stay sticky.

---

## 13. Handoff notes for the coding agent

- Implement the tokens above as CSS variables on `:root`.
- Build the route line from stops sorted by `sequence` for the current direction, using `distance_from_start_km` for segment lengths. Bus position must come from simulation/socket data (`progressPercent`, last/next stop), never from UI-side guesses.
- Component list to build: `SimBanner`, `Header`, `DirectionControl`, `BusSelector`, `RouteLine`, `StopRow`, `BusMarker`, `FreshnessChip`, `EtaBlock`, `BusPanel`, `StopSearch`, `ArrivalsList`, `MapTab`, `Toast`, `DriverLogin`, `DriverTrip`, `PresenterPanel`.
- Review the Line view with static sample data first and pause for visual approval before wiring live data.
- Keep OSM attribution visible wherever map data or tiles appear.
