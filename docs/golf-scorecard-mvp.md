# Golf Scorecard MVP

**Status — Phase 1 implemented and verified locally.** No deployment.

## How to work one phase at a time

> Read AGENTS.md and docs/golf-scorecard-mvp.md. Implement Phase 1 only. Run its checks, review the diff, update the checklist and progress log, then stop.

Replace the phase number as needed. Follow [project instructions](../AGENTS.md). Check prerequisites against the code before starting. If a prerequisite is missing, report the gap before expanding scope. Check off only verified work. Record outstanding checks and blockers. Leave subsequent phases untouched. Implementation does not authorize deployment, production data changes, commits or pushes.

| Phase | Prerequisites | Status |
| --- | --- | --- |
| 1. Feature structure and navigation | None | Verified locally |
| 2. Database and backend | 1 | Planned |
| 3. Course management | 2 | Planned |
| 4. Round lifecycle and scoring | 3 | Planned |
| 5. Offline recovery and synchronization | 4 | Planned |
| 6. Review and history | 5 | Planned |
| 7. Integration and regression validation | 1–6 | Planned |

## Product decisions

- Track one golfer's gross strokes, including penalties. Leave unplayed holes blank.
- Search and reuse manually entered courses. Select tees and play nine holes, the front or back nine, or all 18.
- Start online. Support scoring, refresh and reopening offline on the same device and browser once ready.
- Review and correct scores before finishing. Allow partial rounds labeled by progress, such as **12 of 18**. Keep finished scorecards read-only.
- Defer external lookup including OpenGolfAPI, multiplayer, separate putts and penalties, handicaps, GPS, trend statistics and offline starts. Reassess provider documentation, availability, licensing, attribution, limits and security before any future integration.

**Design defaults** — Allow one active Golf round independently of Workouts. Require a connection and successful synchronization to finish or abandon. Browser storage can be cleared or evicted. Unsynced changes exist only on the scoring device.

## Phase 1 — Feature structure and navigation

- [x] Keep one FastAPI application, SQLite database, React frontend and existing Compose deployment. Group Golf code under `backend/app/features/golf/` and `frontend/src/features/golf/`. Leave Workouts in place.
- [x] Reuse the database session, configuration, API client, TanStack Query, shared UI and mobile styling. Keep domain rules local to Golf. Add files as needed.
- [x] Distinguish placeholder modules from implemented modules in the registry. Add Golf after Workouts on the dashboard and in navigation. Generalize nested breadcrumbs and active links while preserving the workout session layout.
- [x] Lazy-load the Golf route at `/golf`. Add child pages as their phases land.

**Verify** — Open Golf from desktop and mobile navigation and by direct URL. Check Workouts detail, library, stats, placeholder pages and unknown routes. Run frontend checks.

## Phase 2 — Database and backend

- [ ] Separate HTTP routing, SQLAlchemy models, Pydantic contracts, transactional services and pure scoring functions. Register models for Alembic and test metadata. Mount the router under `/api/golf`.
- [ ] Add an additive Alembic revision after the verified head (currently `0004`). Create only the Golf tables below.

| Table | Data |
| --- | --- |
| `golf_courses` | Name, optional location, timestamps |
| `golf_tees` | Course, tee name, 9 or 18 holes |
| `golf_tee_holes` | Tee, hole number, par, optional yardage |
| `golf_rounds` | Course and tee references, snapshot names, format, status, timestamps |
| `golf_round_holes` | Round, original hole number, snapshot par and yardage, nullable strokes, revision |

- [ ] Enforce foreign keys, unique hole numbers per tee and round, valid layouts and positive integer recorded strokes. Use a partial unique index for one in-progress round.
- [ ] Snapshot the selected layout atomically at start. Preserve numbers 10–18 for the back nine. Course edits must leave active and historical snapshots intact.
- [ ] Compute strokes and score relative to par using scored holes only. Determine final status on the server. All holes scored means completed, some means partial, and zero cannot finish. Abandoned rounds leave active play and normal history. Reject changes after closure.
- [ ] Implement the following contract. Score writes set absolute strokes or clear to null. Check expected hole revision atomically. Return current state for equivalent retries and report conflicting stale edits with HTTP 409.

| Method | Path relative to `/api/golf` | Purpose |
| --- | --- | --- |
| GET, POST | `/courses` | Search saved courses or create with tees and holes |
| GET, PATCH | `/courses/{id}` | Read or correct a course and layouts |
| POST, GET | `/rounds` | Start a round or list completed and partial history |
| GET | `/rounds/active` | Resume the active round |
| GET | `/rounds/{id}` | Read a scorecard |
| PATCH | `/rounds/{id}/holes/{number}` | Set, correct or clear a score |
| POST | `/rounds/{id}/finish` | Finalize full or partial play |
| POST | `/rounds/{id}/abandon` | Abandon active play |

**Verify** — Test invalid inputs, concurrent starts, independent active workouts, snapshot integrity, skipped and cleared holes, retries, conflicts and terminal states. Run backend tests and the disposable migration checks in Phase 7 now.

## Phase 3 — Course management

- [ ] Build saved course search, selection, manual creation and editing with clear loading, empty and error states.
- [ ] Support named tees, optional location and yardage, 9/18-hole layouts, quick par selectors defaulting to 4, and copying a layout to another tee.
- [ ] Show applicable front, back and overall par totals. Prevent duplicate submissions and refresh saved course queries after edits.

**Verify** — Create both layout sizes, copy and edit tees independently, reload and find a saved course. Check validation, totals and recovery from failed saves on mobile.

## Phase 4 — Round lifecycle and mobile scoring

- [ ] Add dashboard actions for start or resume and course management. Select course, tee and applicable format. Start online and fetch the complete snapshot.
- [ ] Show a compact single-hole view with course, tee, hole, par, optional yardage, large accessible plus/minus buttons and a record-and-advance action. Suggested par stays unrecorded until accepted.
- [ ] Support previous hole, full scorecard navigation, correction, clearing and resume at the last viewed hole. Show scoring labels, holes scored, total strokes and score to par.
- [ ] Confirm abandonment. Prevent duplicate starts and misleading save feedback. Keep failed edits available for retry.

**Verify** — Exercise all formats, par suggestions, score labels, jumps, skipped holes, corrections, reload and abandonment. Compare frontend and backend totals. Extend the frontend test command to include Golf while retaining timer tests.

## Phase 5 — Offline recovery and synchronization

- [ ] Persist the snapshot, last viewed hole, scores, revisions and pending changes in IndexedDB. Write edits and pending state together before reporting local success.
- [ ] Use a service worker to cache the production app shell and required Golf assets, including lazy chunks. Limit navigation fallback to Golf. Never cache API responses. Restore active scoring without waiting for the backend.
- [ ] Verify storage and cached resources before showing offline readiness. Warn and offer online-only use if preparation fails. Preserve pending data across updates and defer incompatible activation during play.
- [ ] Serialize writes, coalesce unsent edits per hole and retain newer edits when earlier acknowledgments arrive. Retry on startup, reconnection, foreground return and manual retry. Clear only acknowledged changes.
- [ ] Present conflicting local and server values for explicit resolution. Preserve unsynced edits if the server round has closed. Block finalization and abandonment while unsynced.
- [ ] Show Saved, Saved on device, Syncing and Sync failed states. Use the existing secure origin without changing hosting settings.

**Verify** — In a production build on a secure test origin, disconnect, score, refresh, close and reopen the active URL offline. Correct scores repeatedly and reconnect. Test lost responses, stale writes, storage failures, updates and backend outages. Confirm exact server scores after sync and unaffected non-Golf routes.

## Phase 6 — Review and history

- [ ] Offer offline review with full scorecard, missing holes, subtotals, totals and links to correct entries.
- [ ] Require explicit confirmation online after synchronization. Offer continued play or partial completion for incomplete cards. Prevent finishing an empty card.
- [ ] Add recent rounds and history to the dashboard. List newest first with course, date, holes played, strokes and score to par. Show immutable details with historical tee, hole results and applicable subtotals.

**Verify** — Finish nine, eighteen and 12-of-18 rounds. Confirm partial totals exclude unplayed holes. Check empty history, failed finish recovery, read-only enforcement and historical accuracy after course edits.

## Phase 7 — Integration and regression validation

- [ ] Run the full backend suite and frontend tests, lint and production build using AGENTS.md. Validate Compose configuration. Review the diff for unrelated changes, secrets and database artifacts.
- [ ] Explicitly set `TRACKER_DATABASE_URL` to a new disposable SQLite file for each migration scenario. Test a fresh upgrade and an upgrade from the pre-Golf revision with synthetic workout records. Run Alembic upgrade to head and current --check-heads. Compare workout records before and after.
- [ ] Exercise start through offline recovery, synchronization, review and history on a phone. Check narrow layouts, accessible labels, one-handed use and direct navigation.
- [ ] Regression-test Workouts, rest timer restoration, dashboard, sidebar and placeholder routes. Record any unverified device checks.
- [ ] Document migration requirements separately from deployment. Follow the [deployment guide](docker.md) only when explicitly authorized, after verifying target, backup and rollback plan. Never use existing personal databases for validation.

## Progress log

Append a row after each work session. Distinguish implementation, verification and deployment. Record deviations and remaining work before stopping.

| Date | Phase | Work completed | Checks and results | Remaining work or blockers |
| --- | --- | --- | --- | --- |
| 2026-12-12 | 1 | Added Golf feature directories, dashboard and navigation entry, registry flags and lazy landing page. Reused shared UI. No data access needed yet. | Frontend tests (7), lint and build passed. Headless Chrome at 1280 and 375 px verified navigation, direct Golf URL, Workouts detail layout, library, stats, placeholders and unknown routes with mocked API errors. | No Phase 1 blockers. Live data and physical devices untested. No deployment. |
