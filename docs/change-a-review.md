# Change request: stage (a) review

Diagnosis was reported before source changes: the backend and Socket.IO proxy were healthy, but the app rendered only sample fixtures. Original console inspection showed no app error. Route sizing and desktop panel scrolling came from the full-viewport shell. Duplicate server launches failed on occupied ports. A real client verified the HTTP/socket proxy; the browser API did not expose a graphical Network panel.

Implemented: REST-before-socket live data, real freshness, no production sample import, KSRTC-only fleet/seed/UI, 16-stop passenger source list without the toll landmark, contained route scrolling, single visibility-driven jump button, keyboard focus restoration, sticky desktop panel, mobile sheet, Fast-row collapse projection and fleet filters. Future time/ETA/incident/planner features remain staged in README.

Verification:

- 360, 768 and 1280 px reviewed in the real browser; page width equalled viewport content width, with no horizontal overflow.
- Desktop panel/right-column overflow is visible, with sticky positioning and no separate scrollbar.
- At 360 × 480, keyboard End on a waiting-bus route scrolls its marker out of view: exactly one jump button. Enter restores scrollTop=0, removes the jump button, and returns focus to the route region with a solid focus outline.
- Mobile sheet expansion reviewed; permanent banner stays visible. The sheet owns its one internal scroll area.
- Empty delayed filter shows a plain empty state and All buses recovery.
- CSS reduced-motion override disables marker/rail/sheet transitions and the next-stop pulse. Runtime OS preference emulation was not performed through this browser API.
- Lighthouse mobile accessibility: **100/100**, no failed audits. Report in artifacts/change-a/lighthouse-mobile.report.html.
- 29 unit tests; isolated PostgreSQL migration/seed/rollback suite passes with one operator and 22 buses. Production unresolved stops were not seeded.
- Lint, formatting and production build checked; final command outcomes are reported at delivery.
- Design skill source scan: 0 FAIL, 15 WARN. Warnings concern required design.md tokens, monospace times/numbers, specified card/floating shadows, and legitimate clock zero-padding. Those are retained per the user's source-of-truth design. Browser inspection used CUA instead of the skill's separate browser runner.

ROUND 1
Seen in one second: red transport schematic, static clock, private/sample choices.
Idea (one sentence): Follow one simulated bus along the corridor without requiring a geographic map.
Live thing: Backend fleet existed but passenger data was frozen.
Layout words by section: header=sticky / controls=direction-and-selector / line=constrained-card / panel=separate-scroll
Scores: design 6 · usability 5 · creativity 6 · content 5 → overall 5.5
Caps applied: static passenger data and constrained scroll area limited usefulness.
Top three problems (most visible first), each with the screenshot it shows in and the fix:

1. Original route area was only 190 px at the inspected default viewport; switch to natural page flow with a bounded route scroll region.
2. Frozen sample input made the working backend invisible; attach snapshot-first Socket.IO without inventing marker positions or ETA.
3. Desktop right column had its own scrollbar; replace it with sticky, naturally sized information.

ROUND 2
Seen in one second: an independent simulated KSRTC fleet and a live selected bus.
Idea (one sentence): Follow one source-driven simulated bus while preserving honest route-data limits.
Live thing: Real socket distance updates and fleet-state filters.
Layout words by section: header=sticky / controls=direction-and-selector / fleet=compact-buttons / line=contained-scroll / panel=sticky-or-sheet
Scores: design 7 · usability 8 · creativity 6 · content 6 → overall 6.9
Caps applied: current two-reference route and pending ETA/Map limit product content; this is a stage review, not a completed product.
Top three problems (most visible first), each with the screenshot it shows in and the fix:

1. Route has only two references (desktop-1280.jpg); retain the explicit warning until approved measured stop data exists.
2. ETA is unavailable (all screenshots); keep it honest until the backend ETA stage.
3. On a short phone, page scrolling is needed to see the full card (mobile-360.jpg); this is the chosen natural-scroll option, with the permanent header/banner and fixed collapsed sheet.

Interpretations: only the toll plaza is positively identified as a non-stop landmark by the request. Other named stops are retained pending coordinate review. Fast skipped-row behavior is tested with fixtures; the current live two-reference route has no intermediate rows to collapse. No extra decorative motion or brand styling was added.
