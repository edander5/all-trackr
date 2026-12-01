# All-in-One Tracker

A dark, responsive personal tracking workspace. Start and resume workouts, log sets in pounds, and review completed sessions. The Exercise Library is linked from Workouts and supports search and muscle-group filtering. Nutrition, Drinks, and Betting have placeholder pages. The connection indicator checks the FastAPI health endpoint independently of navigation.

## Local setup on Ubuntu WSL2

Use Python 3.12 or newer and Node.js 22.12 or newer, with npm available inside WSL. On Ubuntu 24.04, you can install the system Python and virtual environment support with `sudo apt install python3 python3-venv`. If your Ubuntu release ships an older Python, use an installed Python 3.12+ in the virtual environment command below.

From the repository root, make a local configuration file once:

```sh
cp .env.example .env
```

### Terminal 1 · backend

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Terminal 2 · frontend

```sh
cd frontend
npm ci
npm run dev
```

- Application: <http://localhost:5173>
- Interactive API documentation: <http://localhost:8000/docs>
- Health endpoint: <http://localhost:8000/api/health>

Both apps load environment settings from the repository root. Shell environment variables take precedence over the file. Set `TRACKER_CORS_ORIGINS` and `VITE_API_URL` if you change either development origin, then restart the relevant servers. SQLite defaults to `backend/data/tracker.sqlite3`. Alembic uses the same database configuration as the application. Run `python -m alembic upgrade head` from the activated backend environment after pulling a new revision. The health endpoint reports API process availability.

## Validate

From the repository root:

```sh
(cd backend && .venv/bin/python -m pytest)
(cd frontend && npm test && npm run lint && npm run build)
curl --fail http://localhost:8000/api/health
```

The frontend lint command uses TypeScript's strict type, unused code, and switch fallthrough checks. When serving the production build, configure the static host to serve `index.html` for application routes so direct links work.

## Docker Desktop deployment

The [deployment guide](docs/docker.md) covers copying the existing SQLite data, starting the production stack in WSL2, applying migrations, backups, and private phone access with Tailscale Serve. The local development workflow above remains available.
