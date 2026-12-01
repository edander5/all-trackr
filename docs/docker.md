# Run All-in-One Tracker with Docker Desktop

Run the shell commands in Ubuntu WSL2 from the Tracker repository root. The Compose project uses its own images, bridge network and SQLite directory. Caddy publishes HTTP to Windows loopback on port 8787. FastAPI accepts connections on the Compose network through Caddy's `/api` proxy.

## Windows setup

1. Install or update Docker Desktop. Use Linux containers and enable **Settings → General → Use the WSL 2 based engine** and **Settings → Resources → WSL Integration → Ubuntu**. In Ubuntu, check `docker compose version` and `docker version`. Keep the checkout and SQLite directory on the Ubuntu filesystem, for example under `~/projects`. [Docker Desktop WSL documentation](https://docs.docker.com/desktop/features/wsl/)
2. Enable **Start Docker Desktop when you sign in to your computer**. Keep Windows awake while plugged in. After a reboot, sign in and wait for Docker Desktop to start. Once the containers have been created, `unless-stopped` restarts them when Docker starts, provided they were running before shutdown. After a deliberate stop or down, start them with `docker compose up -d --wait`. [Docker Desktop startup settings](https://docs.docker.com/desktop/settings-and-maintenance/settings/)

## First deployment with your existing records

The database verified on the development desktop is `/home/edander5/projects/all-in-one-tracker/backend/data/tracker.sqlite3`. The default Docker database is `deploy-data/tracker.sqlite3`, mounted at `/data/tracker.sqlite3` inside FastAPI. From the repository root, run:

```sh
mkdir -m 700 -p deploy-data &&
  python3 scripts/backup_sqlite.py backend/data/tracker.sqlite3 deploy-data/tracker.sqlite3 &&
  docker compose build &&
  docker compose run --rm --no-deps backend alembic upgrade head &&
  docker compose up -d --wait &&
  docker compose ps
```

The copy uses SQLite's online backup API to capture committed data, including changes in any WAL, and refuses to overwrite an existing file. Stop the development backend before copying if you want a clear cutoff for which changes go into deployment. You can use both environments afterward with their separate files. Changes made after the copy stay in the environment where you made them. If setup fails after the snapshot succeeds, fix the error and resume from the first failed command.

Compose requires the mount directory to exist. The backend opens SQLite in read/write mode without file creation and checks that its Alembic revision is current before serving requests. The same file mode applies to the migration command. For a custom deployment path, set `TRACKER_DATA_DIR` in the root `.env` and use that path in the snapshot commands. Use a directory distinct from `backend/data`. If your Ubuntu account differs from UID/GID 1000, set `TRACKER_UID` and `TRACKER_GID` to the results of `id -u` and `id -g` so migrations and FastAPI can write there. If 8787 is occupied, set `TRACKER_HTTP_PORT` and update the access commands accordingly.

From Windows PowerShell, verify the frontend and proxied API:

```powershell
curl.exe --fail http://127.0.0.1:8787/
curl.exe --fail http://127.0.0.1:8787/api/health
```

## Daily operation and updates

| Action | Command |
| --- | --- |
| Build images | `docker compose build` |
| Start or resume | `docker compose up -d --wait` |
| Stop | `docker compose stop` |
| Remove containers and network | `docker compose down` |
| Follow logs | `docker compose logs --tail=100 -f` |
| Rebuild and start after code changes with no new migration | `docker compose up -d --build --wait` |

The SQLite directory stays on disk when you stop or remove the containers. To apply a new migration, stop the stack, take a backup, build the new image, run Alembic explicitly, and start the stack after Alembic succeeds:

```sh
docker compose stop &&
  mkdir -m 700 -p "$HOME/tracker-backups" &&
  python3 scripts/backup_sqlite.py deploy-data/tracker.sqlite3 "$HOME/tracker-backups/tracker-$(date +%Y%m%d-%H%M%S).sqlite3" &&
  docker compose build &&
  docker compose run --rm --no-deps backend alembic upgrade head &&
  docker compose up -d --wait
```

Use the same snapshot command for routine backups. It also works while the containers are running. Keep copies on a separate drive or machine. To restore, create a new directory and snapshot the chosen backup into it as `tracker.sqlite3`, stop Compose, update `TRACKER_DATA_DIR` to the new directory, and run the migration and startup commands. Keep the previous directory for recovery.

To move to the laptop, stop the source deployment before taking a final snapshot. Transfer the snapshot privately along with a checkout of this repository. Use the transferred snapshot as the source in the first-deployment copy command on the laptop, then apply migrations and start. Use the laptop's own Tailscale URL. Keep the original snapshot as a backup.

## Private phone access with Tailscale Serve

1. Install Tailscale on the Windows host and on your phone. Sign both devices into the same tailnet, accept the phone's VPN prompt, and turn on the Tailscale connection. [Windows setup](https://tailscale.com/docs/install/windows) · [iOS setup](https://tailscale.com/docs/install/ios) · [Android setup](https://tailscale.com/docs/install/android)
2. In an **Administrator PowerShell** on Windows, run the commands below. Follow the CLI prompt to enable MagicDNS and HTTPS if required. The example uses an explicit HTTPS port to leave the default Serve port available for another application. If your tailnet has multiple users, restrict access to this host and port through its access policy. The tracker relies on tailnet access controls. [Tailscale Serve CLI](https://tailscale.com/docs/reference/tailscale-cli/serve)
3. Open the exact HTTPS URL printed by Serve in your phone browser. Turn off Wi-Fi and try it over cellular with Tailscale connected. To keep the Windows Tailscale client connected after sign-out, enable **Preferences → Run unattended** from its tray menu. Docker Desktop still needs to be running. [Tailscale unattended mode](https://tailscale.com/docs/how-to/run-unattended)

```powershell
tailscale serve --bg --https=8443 http://127.0.0.1:8787
tailscale serve status
```

To remove only the Tracker's Serve listener, run `tailscale serve --https=8443 off`.

## Deployment checks

- Run `docker compose ps`. Both services should report healthy. The only published port should be `127.0.0.1:8787->80/tcp` on the frontend.
- Open and refresh `/`, `/workouts`, `/workouts/library`, an existing workout detail URL, `/nutrition`, `/drinks`, and `/betting`. The API indicator should show connected.
- Confirm your exercises and workout history, then run `docker compose restart` followed by `docker compose up -d --wait` and confirm the same records are visible.
- In an active workout on a test copy, log a set and check that the rest timer starts and counts down.
