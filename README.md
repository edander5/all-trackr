# All-in-One Tracker

A dark, responsive tracking workspace with private accounts and invitation-only registration. Start and resume workouts, log sets in pounds, and review completed sessions. The Exercise Library supports search and muscle-group filtering. During a workout, you can create an exercise in the library and add it to the session from the exercise picker. Workouts is the only module shown in the app. The connection indicator checks the FastAPI health endpoint independently of navigation.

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
python -m alembic upgrade 0005
python -m app.cli create-owner
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Terminal 2 · frontend

```sh
cd frontend
npm ci
npm run dev
```

- Application: <http://localhost:5173>
- API schema reference: <http://localhost:8000/docs>
- Health endpoint: <http://localhost:8000/api/health>

Vite proxies browser API requests to FastAPI. Both apps load the root `.env`, with shell variables taking precedence. Set `TRACKER_APP_ORIGIN` to the exact loopback Vite origin you open in your browser, and set `VITE_API_URL` if you change FastAPI's address. `TRACKER_ALLOW_HTTP_DEV=true` enables cookies over loopback HTTP. SQLite defaults to `backend/data/tracker.sqlite3`.

The two setup commands above initialize a fresh development database or provision an existing one at revision `0005`. To upgrade an existing development database, stop its writers, verify the target path, and create a verified SQLite snapshot first using the backup helper in the [deployment guide](docs/docker.md). For an initialized database, skip owner provisioning and run `python -m alembic upgrade head` for later revisions. Keep production and development backups and credentials separate.

Sign in at the Vite URL. From the activated backend environment, use `python -m app.cli invite` to generate an invitation and `python -m app.cli reset-password` to generate a recovery code. Both commands prompt for the recipient's email. Share the code privately and have the recipient select the matching action on the sign-in screen.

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
