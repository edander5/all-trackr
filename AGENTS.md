# Tracker — Codex Project Instructions

## Purpose and scope

This repository is a private, personal, mobile-first tracking web app. Prioritize reliable, low-friction everyday use over feature breadth. Implement one requested feature at a time, preserve existing behavior, and avoid speculative abstractions.

This file is standing guidance, **not** authorization to implement the roadmap. The user's current request defines the work to be done. If no implementation request has been made, do not start a planned module.

## Technology and repository discovery

Expected stack (verify in code before relying on it):
- Backend: Python, FastAPI, Pydantic, SQLAlchemy, Alembic, SQLite, pytest.
- Frontend: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query.
- Deployment: separate Docker Compose project with a Caddy-served React build, Caddy `/api` reverse proxy, and a non-public FastAPI service.
- Development: Ubuntu WSL2 in VS Code on the desktop. The app is also deployed on a Windows laptop using Docker Desktop/WSL2 and privately accessed through Tailscale.

Before making changes, inspect the relevant source, migrations, configuration, tests, README, and deployment docs. Discover and use the repository's actual commands and conventions rather than assuming paths or scripts.

## Product and UX principles

- Preserve the existing NFL-research-inspired dark navy/slate palette, blue accents, Inter-first typography, compact headers, bordered cards, and established responsive navigation. Do not change the NFL Research repository.
- Design mobile-first, especially for use during a workout or golf round. Favor fast, thumb-friendly actions, minimal scrolling, clear feedback, and accessible control labels.
- Minimize typing: prefer tappable rows, plus/minus controls, quick actions, sensible defaults, and carrying forward values when appropriate. Always allow users to correct defaults.
- Avoid extra confirmation steps for reversible actions; protect destructive or data-losing operations appropriately.
- Keep modules independent where practical, and avoid unnecessary dependencies, global state, services, or architectural layers.
- Do **not** add workout scheduling; it is intentionally out of scope.

## Current functional context — verify in code

Existing work has included the exercise library; workout sessions, set logging, drop sets, and history; finishing/reopening individual exercises; and an automatic between-set rest timer. Do not assume details remain unchanged without inspecting the current implementation.

Workout UX conventions worth preserving unless explicitly changed:
- Exercise picker rows are tappable; prevent duplicate submissions.
- The editable **Next Set** form uses weight/reps defaults from the latest completed set of the same exercise in the current workout, while allowing changes and bodyweight (0 lbs).
- **Add Completed Set** records valid values as a completed set without a separate completion checkbox.
- Finished exercise cards are compact and read-only, with finished exercises below unfinished ones; newly added unfinished exercises appear first.
- Workout history emphasizes set number, weight, and reps rather than completion-status columns.
- The rest timer starts after a successful completed-set save and is nonblocking; inspect its actual persistence and lifecycle behavior before altering it.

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
- The project has used `backend/data/tracker.sqlite3` for development and `deploy-data/tracker.sqlite3` for Docker. Confirm actual paths, Compose mounts, configured URLs, and target environment every time; do not rely on these as permanent invariants.
- Never delete, reset, replace, or copy over an existing database; run a destructive/backfill migration; or modify production data without explicit approval and a verified backup/rollback plan.
- Before changes that could alter deployed data, explain the exact target environment and impact. Do not run production migrations or deployments as part of ordinary feature work unless explicitly requested.
- Preserve the project's existing database-file checks and migration protections. Review Alembic revisions and migration ordering carefully.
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