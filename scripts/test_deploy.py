"""Exercise deployment sequencing with local Git, SQLite, and stubbed Docker/HTTP."""

from contextlib import closing
import errno
import fcntl
import os
import pty
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile
import unittest


DOCKER_STUB = """#!/usr/bin/env python3
import json
import os
from pathlib import Path
import sys

args = sys.argv[1:]
if args[0] == "inspect":
    if ".Mounts" in args[2]:
        print(json.dumps([{"Type": "bind", "Source": os.environ["DATA"],
                           "Destination": "/data", "RW": True}]))
    else:
        print("all-in-one-tracker")
    sys.exit()
action = args[1]
with open(os.environ["TRACE"], "a") as trace:
    print(" ".join(args[1:]), file=trace)
if action == os.environ.get("FAIL") or (action == "run" and os.environ.get("FAIL") in args):
    sys.exit(1)
if action == "ps":
    print("backend-id")
elif action == "config":
    volume = {"type": "bind", "target": "/data",
              "source": os.environ.get("NEW_DATA", os.environ["DATA"])}
    print(json.dumps({"name": "all-in-one-tracker", "services": {"backend": {
        "volumes": [volume], "environment": {
        "TRACKER_APP_ORIGIN": "https://tracker.example.test:8443",
        "TRACKER_DATABASE_URL": "sqlite:///file:/data/tracker.sqlite3?mode=rw&uri=true"
        }
    }}}))
elif action == "port":
    print("127.0.0.1:9876")
"""
CURL_STUB = """#!/usr/bin/env bash
printf '%s\n' "${@: -1}" >> "$TRACE"
if [[ "${@: -1}" == */api/exercises ]]; then printf 401; fi
[[ "$FAIL" != health || "${@: -1}" != */api/health ]]
"""


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.repo = root / "checkout"
        self.repo.mkdir()
        self.home = root / "home"
        self.home.mkdir()
        self.data = root / "mounted data"
        self.data.mkdir()
        self.trace = root / "trace"
        bin_dir = root / "bin"
        bin_dir.mkdir()
        for name, contents in (("docker", DOCKER_STUB), ("curl", CURL_STUB)):
            executable = bin_dir / name
            executable.write_text(contents)
            executable.chmod(0o755)
        self.env = {
            **os.environ,
            "HOME": str(self.home),
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "DATA": str(self.data),
            "TRACE": str(self.trace),
            "FAIL": "",
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": "/dev/null",
        }
        self.database = self.data / "tracker.sqlite3"
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TABLE workouts (name TEXT)")
            db.execute("INSERT INTO workouts VALUES ('Leg day')")
        scripts = self.repo / "scripts"
        scripts.mkdir()
        for name in ("deploy.sh", "backup_sqlite.py"):
            shutil.copy2(Path(__file__).resolve().with_name(name), scripts)
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Deployment Test")
        self.git("config", "user.email", "deployment@example.test")
        self.git("add", ".")
        self.git("commit", "-m", "Initial deployment")
        self.previous = self.git("rev-parse", "HEAD").strip()
        remote = root / "remote"
        self.git("clone", "--quiet", ".", str(remote))
        self.git("remote", "add", "origin", str(remote))
        self.git("-C", str(remote), "config", "user.name", "Deployment Test")
        self.git("-C", str(remote), "config", "user.email", "deployment@example.test")
        (remote / "release.txt").write_text("Updated code")
        self.git("-C", str(remote), "add", ".")
        self.git("-C", str(remote), "commit", "-m", "Update from origin")
        self.updated = self.git("-C", str(remote), "rev-parse", "HEAD").strip()

    def git(self, *args):
        return subprocess.run(
            ["git", *args], cwd=self.repo, env=self.env, check=True, capture_output=True, text=True
        ).stdout

    def deploy(self, **overrides):
        result = subprocess.run(
            ["./scripts/deploy.sh"], cwd=self.repo, env={**self.env, **overrides},
            capture_output=True, text=True, timeout=20,
        )
        trace = self.trace.read_text().splitlines() if self.trace.exists() else []
        return result, trace

    def test_success_and_repeat_at_same_commit(self):
        result, trace = self.deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(self.previous, result.stdout)
        self.assertIn(self.updated, result.stdout)
        expected = [
            "ps --all --quiet backend", "config --format json", "build", "stop",
            "run --rm --no-deps backend alembic upgrade head",
            "run --rm --no-deps backend alembic current --check-heads",
            "up -d --no-build --wait --wait-timeout 120", "port frontend 80",
            "http://127.0.0.1:9876/", "http://127.0.0.1:9876/api/health", "http://127.0.0.1:9876/api/exercises",
        ]
        self.assertEqual(trace, expected)
        backup, = (self.home / "tracker-backups").glob("deploy-*/tracker.sqlite3")
        self.assertIn(str(backup), result.stdout)
        with closing(sqlite3.connect(backup.as_uri() + "?mode=ro", uri=True)) as db:
            self.assertEqual(db.execute("SELECT name FROM workouts").fetchall(), [("Leg day",)])
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchall(), [("ok",)])
        result, trace = self.deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(trace, expected * 2)
        self.assertEqual(len(list(backup.parent.parent.glob("deploy-*/tracker.sqlite3"))), 2)

    def deploy_owner(self, **overrides):
        terminal, child = pty.openpty()
        try:
            result = subprocess.run(
                ["./scripts/deploy.sh", "--initialize-owner"], cwd=self.repo,
                env={**self.env, **overrides}, stdin=child, stdout=child, stderr=subprocess.STDOUT, timeout=20,
            )
        finally:
            os.close(child)
        output = bytearray()
        try:
            while data := os.read(terminal, 4096):
                output.extend(data)
        except OSError as error:
            if error.errno != errno.EIO:
                raise
        finally:
            os.close(terminal)
        return result.returncode, output.decode(), self.trace.read_text().splitlines()

    def test_owner_provisioning_runs_after_verified_backup_and_before_startup(self):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TABLE alembic_version (version_num TEXT)")
            db.execute("INSERT INTO alembic_version VALUES ('0005')")
        status, output, trace = self.deploy_owner()
        self.assertEqual(status, 0, output)
        self.assertIn("Verified backup:", output)
        owner = trace.index("run --rm --no-deps backend python -m app.cli create-owner")
        self.assertLess(trace.index("stop"), owner)
        self.assertLess(owner, trace.index("run --rm --no-deps backend alembic current --check-heads"))
        self.assertLess(owner, trace.index("up -d --no-build --wait --wait-timeout 120"))

    def test_owner_provisioning_failure_keeps_services_stopped(self):
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TABLE alembic_version (version_num TEXT)")
            db.execute("INSERT INTO alembic_version VALUES ('0005')")
        status, output, trace = self.deploy_owner(FAIL="create-owner")
        self.assertNotEqual(status, 0, output)
        self.assertIn("provision the owner and migrate the legacy database", output)
        self.assertFalse(any(step.startswith("up ") for step in trace))
        self.assertEqual(len(list(self.home.glob("tracker-backups/deploy-*/tracker.sqlite3"))), 1)

    def test_dirty_checkout_and_wrong_branch(self):
        dirty = self.repo / "untracked.txt"
        dirty.touch()
        result, trace = self.deploy()
        self.assertIn("checkout must be clean", result.stderr)
        self.assertEqual(trace, [])
        dirty.unlink()
        self.git("switch", "-c", "other")
        result, trace = self.deploy()
        self.assertIn("Deploy from the main branch", result.stderr)
        self.assertEqual(trace, [])

    def test_divergent_checkout(self):
        self.git("commit", "--allow-empty", "-m", "Local-only commit")
        result, trace = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(trace, ["ps --all --quiet backend"])

    def test_mount_change(self):
        result, trace = self.deploy(NEW_DATA=str(self.data / "elsewhere"))
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(trace[-1], "config --format json")

    def test_build_failure_leaves_services_running(self):
        result, trace = self.deploy(FAIL="build")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(trace[-1], "build")

    def test_stop_failure_blocks_backup_and_migration(self):
        result, trace = self.deploy(FAIL="stop")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(trace[-1], "stop")
        self.assertFalse(list(self.home.glob("tracker-backups/deploy-*")))

    def test_corrupt_source_blocks_migration(self):
        self.database.write_bytes(b"Invalid SQLite database" * 100)
        result, trace = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Backup failed", result.stderr)
        self.assertEqual(trace[-1], "stop")
        self.assertFalse(list(self.home.glob("tracker-backups/deploy-*/tracker.sqlite3")))

    def test_migration_and_revision_failures_block_startup(self):
        for failure, final_command in (
            ("upgrade", "alembic upgrade head"),
            ("current", "alembic current --check-heads"),
        ):
            with self.subTest(failure=failure):
                result, trace = self.deploy(FAIL=failure)
                self.assertNotEqual(result.returncode, 0)
                self.assertTrue(trace[-1].endswith(final_command))
                self.assertFalse(any(command.startswith("up ") for command in trace))
                self.assertIn("tracker.sqlite3", result.stdout)

    def test_unhealthy_startup_stops_services(self):
        for failure in ("up", "health"):
            with self.subTest(failure=failure):
                result, trace = self.deploy(FAIL=failure)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(trace[-1], "stop")
                self.assertIn("Startup or health verification failed", result.stderr)

    def test_concurrent_deploy_is_rejected(self):
        backup_root = self.home / "tracker-backups"
        backup_root.mkdir()
        with (backup_root / ".deploy.lock").open("w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result, trace = self.deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Another Tracker deployment", result.stderr)
        self.assertEqual(trace, [])


if __name__ == "__main__":
    unittest.main()
