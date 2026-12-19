import argparse
import getpass
import sys
from pathlib import Path
from time import time

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.auth import digest, hash_password, new_token, normalize_email
from app.db.session import engine
from app.models.account import AccountCode, Initialization, User


def create_owner(email: str, encoded_password: str, database=engine) -> None:
    config = Config(Path(__file__).resolve().parents[1] / "alembic.ini")
    config.set_main_option("script_location", str(Path(config.config_file_name).parent / "alembic"))
    with database.connect() as connection:
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        connection.commit()
        try:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            try:
                if MigrationContext.configure(connection).get_current_heads() != ("0005",):
                    raise ValueError("Owner provisioning requires revision 0005 and can only succeed once.")
                config.attributes.update(connection=connection, legacy_owner=(email, encoded_password))
                command.upgrade(config, "0006")
                connection.commit()
            except BaseException:
                connection.rollback()
                raise
        finally:
            connection.exec_driver_sql("PRAGMA foreign_keys=ON")
            connection.commit()


def issue_code(kind: str, email: str, database=engine) -> str:
    token = new_token()
    with Session(database) as db:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        if db.get(Initialization, 1) is None:
            raise ValueError("Account setup is incomplete.")
        user = db.scalar(select(User).where(User.email == email))
        if kind == "invite" and user is not None:
            raise ValueError("This email already has an account.")
        if kind == "reset" and user is None:
            raise ValueError("No account has this email.")
        now = int(time())
        db.execute(delete(AccountCode).where(
            (AccountCode.expires_at <= now) | ((AccountCode.kind == kind) & (AccountCode.email == email)),
        ))
        db.add(AccountCode(
            digest=digest(token), kind=kind, email=email, user_id=user.id if user else None,
            expires_at=now + (7 * 86400 if kind == "invite" else 3600),
        ))
        db.commit()
    return token


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage Tracker accounts from the host.")
    parser.add_argument("action", choices=["create-owner", "invite", "reset-password"])
    args = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        parser.exit(1, "Account commands require an interactive terminal.\n")
    try:
        email = normalize_email(input("Email: "))
        if args.action == "create-owner":
            password = getpass.getpass("Password: ")
            if password != getpass.getpass("Confirm password: "):
                raise ValueError("Passwords do not match.")
            create_owner(email, hash_password(password))
            print("Owner account and legacy records verified.")
        else:
            if args.action == "invite":
                print("Invitation code (expires in 7 days):", issue_code("invite", email))
            else:
                print("Reset code (expires in 1 hour):", issue_code("reset", email))
    except (ValueError, RuntimeError) as error:
        parser.exit(1, f"{error}\n")
    except Exception as error:
        parser.exit(1, f"Account command failed ({type(error).__name__}). Check the database revision before retrying.\n")


if __name__ == "__main__":
    main()
