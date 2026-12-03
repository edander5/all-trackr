# Tracker — Codex Project Instructions

## Purpose and scope

This repository is a private, personal, mobile-first tracking web app. Prioritize reliable, low-friction everyday use over feature breadth. Implement one requested feature at a time, preserve existing behavior, and avoid speculative abstractions.

This file is standing guidance, **not** authorization to implement the roadmap. The user's current request defines the work to be done. If no implementation request has been made, do not start a planned module.

## Technology and repository discovery

- Backend: FastAPI, Pydantic, SQLAlchemy, SQLite, and Alembic. API routes live under `/api`. The `/api/health` endpoint reports API process availability.
- Frontend: React, React Router, TanStack Query, TypeScript, Vite, and Tailwind CSS. The repository includes shadcn/ui generator configuration and local UI components.
- Local development: Ubuntu WSL2 with VS Code. Vite serves port 5173 and FastAPI runs on port 8000. Both read settings from the repository-root `.env`. Use `VITE_API_URL` and `TRACKER_CORS_ORIGINS` when changing development origins.
- Deployment: the `all-in-one-tracker` Compose project serves the Vite build through Caddy, with an `index.html` fallback for browser routes and a same-origin `/api` proxy. Caddy binds to `127.0.0.1:8787` by default. FastAPI is reachable on the Compose network and has no published host port. See [the deployment guide](docs/docker.md) for Docker Desktop/WSL2, backups, and private access via Tailscale Serve.

Before making changes, inspect the relevant source, migrations, configuration, tests, README, and deployment docs.

## Development and validation commands

Use Python 3.12+ and Node.js 22.12+ for the local workflow. Follow [the README](README.md) for environment setup and startup. Create the Python environment at `backend/.venv`, install `backend/requirements.txt` from the repository root, and install frontend dependencies with `(cd frontend && npm ci)`.

Run these commands from the repository root.

| Task | Command |
| --- | --- |
| Backend tests | `(cd backend && .venv/bin/python -m pytest)` |
| Frontend rest-timer tests | `(cd frontend && npm test)` |
| Frontend lint and type checks | `(cd frontend && npm run lint)` |
| Frontend production build | `(cd frontend && npm run build)` |
| Compose configuration validation | `docker compose config --quiet` |
| Container image builds | `docker compose build` |

Frontend lint runs `tsc --noEmit`, and the production build type-checks and writes to `frontend/dist`. The backend has no standalone lint or build script. Pytest creates its schema in temporary SQLite files. Validate Alembic separately by running `(cd backend && .venv/bin/python -m alembic upgrade head && .venv/bin/python -m alembic current --check-heads)` with `TRACKER_DATABASE_URL` explicitly set to a disposable SQLite file.

## Product and UX principles

- Preserve the existing NFL-research-inspired dark navy/slate palette, blue accents, Inter-first typography, compact headers, bordered cards, and established responsive navigation. Do not change the NFL Research repository.
- Design mobile-first, especially for use during a workout or golf round. Favor fast, thumb-friendly actions, minimal scrolling, clear feedback, and accessible control labels.
- Minimize typing: prefer tappable rows, plus/minus controls, quick actions, sensible defaults, and carrying forward values when appropriate. Always allow users to correct defaults.
- Avoid extra confirmation steps for reversible actions; protect destructive or data-losing operations appropriately.
- Keep modules independent where practical, and avoid unnecessary dependencies, global state, services, or architectural layers.
- Do **not** add workout scheduling; it is intentionally out of scope.

## Current features

Workouts supports an exercise library with search and muscle-group filtering, one active session at a time, set logging, exercise finish and reopen, and read-only completed workout history. Nutrition, Drinks, and Betting have placeholder routes. Golf is on the roadmap.

Workout UX conventions worth preserving unless explicitly changed:
- Exercise picker rows are tappable; prevent duplicate submissions.
- The editable **Next Set** form uses weight/reps defaults from the latest completed set for that workout exercise, while allowing changes and bodyweight (0 lbs).
- **Add Set** records valid values as a completed set without a separate completion checkbox.
- Finished exercise cards are compact and read-only, with finished exercises below unfinished ones; newly added unfinished exercises appear first.
- Workout history emphasizes set number, weight, and reps rather than completion-status columns.
- A successful **Add Set** starts or replaces the nonblocking rest timer. Browser `localStorage` stores the workout deadline and the preferred duration (60, 90, or 120 seconds, defaulting to 90). The timer restores on refresh and clears on skip, dismissal, or workout completion.

Planned, **not automatically approved**:
- Golf Scorecard MVP: course lookup (potentially OpenGolfAPI) with manual fallback, tee selection, 9/18-hole rounds, per-hole stroke entry, score-to-par, and history.
- Golf statistics: averages, best rounds, birdies/pars/bogeys, course comparisons, and trends.
- Nutrition: calories and protein/carbohydrate/fat tracking.
- Drinks: drink type, quantity, calories, and history.
- Betting: stakes, odds, results, profit/loss, and trends.

External APIs or MCP servers (including OpenGolfAPI) require inspecting current documentation, availability, licensing/attribution, rate limits, and security before integration; confirm product scope before adding an integration.

## Standard working process

1. Read these instructions and inspect the affected code, API contracts, tests, migrations, and docs.
2. For a clear, low-risk request, briefly state the approach and implement it. For a major module, significant schema/data migration, unclear product decision, or production-impacting change, present a focused plan and get approval before acting.
3. Make the smallest coherent change; do not silently implement adjacent roadmap items or rewrite unrelated code.
4. Add or update targeted tests. Run appropriate backend tests, frontend checks/builds, and migration validation using verified repository commands.
5. Inspect the diff for unintended changes, accidental secrets, regressions, and unsafe database operations.
6. Report: what changed, relevant files, tests actually run and results, migrations/deployment instructions, known limitations, and any manual verification needed.
7. Update existing roadmap/task docs only when appropriate and supported by verified status. Distinguish implemented, tested, and deployed.

## Data and deployment safety — critical

- Treat the laptop's deployed SQLite data as **production** and irreplaceable personal data. The desktop development database, desktop Docker database, and laptop production database are **separate**; do not assume they are synchronized.
- SQLite defaults to `backend/data/tracker.sqlite3` in local development. Docker bind-mounts `./deploy-data` (overridable with `TRACKER_DATA_DIR`) at `/data` and uses `/data/tracker.sqlite3`. Confirm the actual paths, mounts, configured URLs, and target environment before database work.
- Never delete, reset, replace, or copy over an existing database; run a destructive/backfill migration; or modify production data without explicit approval and a verified backup/rollback plan.
- Before changes that could alter deployed data, explain the exact target environment and impact. Do not run production migrations or deployments as part of ordinary feature work unless explicitly requested.
- Docker expects an existing SQLite file and opens it in read/write mode with file creation disabled. The backend container runs `alembic current --check-heads` before starting FastAPI. Apply Docker migrations explicitly with `docker compose run --rm --no-deps backend alembic upgrade head` using the backup and update procedure in the deployment guide.
- Never execute `docker compose down -v`, broad Docker prune/volume-delete commands, or equivalent destructive cleanup against live data without explicit permission.
- Do not modify the NFL Research app, its containers, volumes, ports, or database.
- Do not alter laptop hosting settings, Tailscale Serve, credentials, production volumes, or exposed ports without explicit approval. Keep the backend unexposed and the app private by default.
- Keep `.env`, credentials, `.sqlite`/`.db` files, `deploy-data/`, and backups out of Git. `.gitignore` does not untrack previously committed files; review staged changes before commits.
- Do not commit or push, open a PR, publish, or deploy unless the user requests it. Provide the exact commands needed when a manual step is appropriate.

## Code quality and communication

- Follow existing repository conventions for types, names, routes, component structure, schema validation, TanStack Query, and UI styling.
- Keep API behavior and persisted records backward-compatible unless a breaking change is explicitly approved.
- Make error/loading/empty states useful, especially on mobile. Use clear, accessible labels for icon-only controls.
- Ask one focused question only when an unresolved product choice materially affects correctness or safety. Otherwise choose a straightforward default and state it.
- Never claim a test, browser check, device check, migration, or deployment succeeded unless it actually ran and succeeded. Explicitly identify sandbox limitations.
- Keep final reports concise and practical for a solo developer.

## Feature Development Behavior

When I describe a new feature:

1. Inspect relevant existing code.
2. Determine requirements and dependencies.
3. Create an internal implementation plan.
4. Implement the feature unless I explicitly request
   planning only, or a major decision needs approval.
5. Run relevant tests and build checks.
6. Fix issues introduced by the changes.
7. Review the diff.
8. Summarize the results and remaining issues.

For major modules, destructive operations, or
significant architectural changes, present a plan
for approval before implementation.

Avoid unnecessary questions when existing project
conventions provide a clear answer.
