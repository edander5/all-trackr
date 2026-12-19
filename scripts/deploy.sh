#!/usr/bin/env bash
set -Eeuo pipefail

stage='locate the repository'
previous_commit='unavailable'
new_commit='unavailable'
backup='none created'

report() {
  local status=$?
  if (( status == 0 )); then
    printf 'Deployment succeeded.\n'
  else
    printf 'Deployment failed while attempting to %s (exit %s).\n' "$stage" "$status"
  fi
  printf 'Previous checkout commit: %s\nNew checkout commit: %s\nVerified backup: %s\n' \
    "$previous_commit" "$new_commit" "$backup"
}

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

trap report EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

initialize_owner=false
if [[ ${1:-} == --initialize-owner ]]; then
  initialize_owner=true
  shift
fi
(( $# == 0 )) || fail 'Usage: ./scripts/deploy.sh [--initialize-owner]'
if $initialize_owner; then
  [[ -t 0 && -t 1 ]] || fail 'Owner provisioning requires an interactive terminal.'
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
repo=$(pwd -P)

stage='acquire the deployment lock'
backup_root=$(realpath -m -- "$HOME/tracker-backups")
case "$backup_root/" in
  "$repo/"*) fail 'The backup directory must be outside the repository.' ;;
esac
mkdir -m 700 -p -- "$backup_root"
exec 9>>"$backup_root/.deploy.lock"
flock -n 9 || fail 'Another Tracker deployment holds the lock.'

stage='verify the checkout'
previous_commit=$(git rev-parse HEAD)
new_commit=$previous_commit
branch=$(git branch --show-current)
[[ $branch == main ]] || fail 'Deploy from the main branch.'
changes=$(git status --porcelain --untracked-files=all)
[[ -z $changes ]] || fail 'The checkout must be clean, including untracked files.'

stage='identify the existing backend database'
backend=$(docker compose ps --all --quiet backend)
[[ -n $backend && $backend != *$'\n'* ]] ||
  fail 'Expected one existing backend container. Use the first deployment procedure for a new installation.'
mounts=$(docker inspect --format '{{json .Mounts}}' "$backend")
data_dir=$(python3 -c '
import json
import os
import sys

mounts = json.load(sys.stdin)
data = [mount for mount in mounts if mount["Destination"] == "/data"]
if (len(data) != 1 or data[0]["Type"] != "bind" or not data[0]["RW"]
        or any(mount["Destination"].startswith("/data/") for mount in mounts)):
    sys.exit("Expected one writable /data bind mount with no nested mounts.")
print(os.path.realpath(data[0]["Source"], strict=True))
' <<< "$mounts")
project=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$backend")
database="$data_dir/tracker.sqlite3"
[[ -d $data_dir && -f $database && ! -L $database && -r $database ]] ||
  fail 'Expected a readable, regular tracker.sqlite3 file in the existing bind mount.'

stage='pull origin/main with fast-forward only'
git pull --ff-only origin main
new_commit=$(git rev-parse HEAD)
fetched_commit=$(git rev-parse FETCH_HEAD)
[[ $new_commit == "$fetched_commit" ]] ||
  fail 'Local main must match the fetched GitHub revision.'

stage='verify the updated Compose database configuration'
config=$(docker compose config --format json)
python3 -c '
import json
import os
import sys
from urllib.parse import urlsplit

config = json.load(sys.stdin)
backend = config["services"]["backend"]
volumes = backend.get("volumes", [])
data = [volume for volume in volumes if volume["target"] == "/data"]
if (config["name"] != sys.argv[1] or len(data) != 1 or data[0]["type"] != "bind"
        or data[0].get("read_only") or os.path.realpath(data[0]["source"]) != sys.argv[2]
        or any(volume["target"].startswith("/data/") for volume in volumes)
        or backend.get("environment", {}).get("TRACKER_DATABASE_URL")
        != "sqlite:///file:/data/tracker.sqlite3?mode=rw&uri=true"):
    sys.exit("Updated Compose configuration must use the existing project and database bind mount.")
origin = urlsplit(backend["environment"].get("TRACKER_APP_ORIGIN", ""))
if (origin.scheme != "https" or not origin.hostname or origin.username is not None
        or origin.password is not None or origin.path or origin.query or origin.fragment):
    sys.exit("Set TRACKER_APP_ORIGIN to the exact Tailscale HTTPS app origin with no trailing slash.")
' "$project" "$data_dir" <<< "$config"

stage='build the updated images'
docker compose build

stage='stop the existing application'
docker compose stop

stage='create and verify the database backup'
backup_dir=$(mktemp -d "$backup_root/deploy-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
python3 scripts/backup_sqlite.py "$database" "$backup_dir/tracker.sqlite3"
backup="$backup_dir/tracker.sqlite3"

if $initialize_owner; then
  stage='verify the legacy backup can be restored'
  python3 - "$backup" <<'PYTHON'
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "scripts"))
from backup_sqlite import backup as snapshot_db

source = Path(sys.argv[1])
with tempfile.TemporaryDirectory(dir=source.parent) as directory:
    restored = Path(directory) / "tracker.sqlite3"
    snapshot_db(source, restored)
    with closing(sqlite3.connect(restored.as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("SELECT version_num FROM alembic_version").fetchall() != [("0005",)]:
            sys.exit("Owner provisioning requires a verified revision 0005 snapshot.")
        if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
            sys.exit("The restored snapshot has invalid foreign keys.")
PYTHON
  stage='provision the owner and migrate the legacy database'
  docker compose run --rm --no-deps backend python -m app.cli create-owner
fi

stage='apply outstanding Alembic migrations'
docker compose run --rm --no-deps backend alembic upgrade head

stage='verify the Alembic revision'
docker compose run --rm --no-deps backend alembic current --check-heads

verify_health() {
  local address unauthorized
  docker compose up -d --no-build --wait --wait-timeout 120 || return
  address=$(docker compose port frontend 80) || return
  [[ $address =~ ^127\.0\.0\.1:[0-9]+$ ]] || {
    printf 'Expected a loopback frontend port, got %s\n' "$address" >&2
    return 1
  }
  curl --fail --silent --show-error --max-time 10 --output /dev/null "http://$address/" || return
  curl --fail --silent --show-error --max-time 10 --output /dev/null "http://$address/api/health" || return
  unauthorized=$(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}'     "http://$address/api/exercises") || return
  [[ $unauthorized == 401 ]] || { printf 'Expected unauthenticated exercise access to return 401.\n' >&2; return 1; }
}

stage='start and verify the updated application'
if ! verify_health; then
  docker compose stop || printf 'Could not stop the stack after failed startup or health checks.\n' >&2
  fail 'Startup or health verification failed. Inspect docker compose logs before resuming.'
fi
