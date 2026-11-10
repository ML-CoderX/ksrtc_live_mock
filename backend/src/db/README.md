Stage 2 database modules use `pg` and raw SQL, with no ORM.

- `pool.js`: lazy configured connection pool, bounded connection timeouts.
- `migrate.js`, `migrations/001_initial.sql`: transactional, checksum-verified migrations with an advisory lock.
- `seed-data.js`: 22 assumed KSRTC demo bus records shared with the runtime fleet, plus strict source/order/route validation. No real fleet count or timetable is implied.
- `seed.js`: transactional upserts and reconciliation scoped to the reserved demo route and buses. Running twice preserves every row, including existing PIN hashes. Reseeding resets those demo buses/trips, not other route fleets.
- `pin.js`: salted scrypt hashes and constant-time verification, ready for the later driver-login stage.
- `status.js`: counts, schedule and ordered stops without exposing PIN hashes.

Commands from the repository root: `npm run migrate`, `npm run seed`, `npm run db:status`.
`npm run test:db` uses a random temporary schema, then removes only that schema.

The production seed refuses unresolved stop coordinates and an outdated route. See `data/STOP_REVIEW.md`.
