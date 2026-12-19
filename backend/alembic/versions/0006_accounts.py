"""Provision the legacy owner and enforce account ownership."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"

legacy_tables = ("exercises", "workout_sessions", "workout_exercises", "workout_sets", "workout_intervals")
naming = {"fk": "fk_%(table_name)s_%(column_0_name)s", "uq": "uq_%(table_name)s_%(column_0_N_name)s"}


def upgrade():
    owner = op.get_context().config.attributes.get("legacy_owner")
    connection = op.get_bind()
    if owner is None or op.get_context().as_sql:
        raise RuntimeError("Run python -m app.cli create-owner to apply revision 0006.")
    if connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() != 0:
        raise RuntimeError("Owner provisioning requires a dedicated SQLite migration connection.")
    if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("The legacy database has invalid foreign keys.")

    columns = {}
    for table in legacy_tables:
        columns[table] = ", ".join(column["name"] for column in sa.inspect(connection).get_columns(table))
        connection.exec_driver_sql(f"CREATE TEMP TABLE legacy_{table} AS SELECT * FROM {table}")

    users = op.create_table(
        "users",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("email", sa.String(254), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
    )
    op.create_table(
        "account_initialization",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("owner_id", sa.Integer, sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_account_initialization_singleton"),
    )
    op.create_table(
        "login_sessions",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("context", sa.String(32), nullable=False, unique=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("expires_at", sa.Integer, nullable=False),
    )
    op.create_index("ix_login_sessions_user_id", "login_sessions", ["user_id"])
    op.create_index("ix_login_sessions_expires_at", "login_sessions", ["expires_at"])
    op.create_table(
        "account_codes",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("expires_at", sa.Integer, nullable=False),
        sa.UniqueConstraint("kind", "email"),
    )
    op.create_index("ix_account_codes_expires_at", "account_codes", ["expires_at"])
    owner_id = connection.execute(users.insert().values(email=owner[0], password_hash=owner[1])).inserted_primary_key[0]

    owned = tuple(table for table in legacy_tables if table != "workout_sets")
    for table in owned:
        op.add_column(table, sa.Column("owner_id", sa.Integer(), nullable=True))
        connection.execute(sa.text(f"UPDATE {table} SET owner_id = :owner_id"), {"owner_id": owner_id})

    with op.batch_alter_table("exercises", naming_convention=naming) as batch:
        batch.alter_column("owner_id", nullable=False)
        batch.drop_constraint("uq_exercises_name_key", type_="unique")
        batch.create_unique_constraint("uq_exercises_owner_name", ["owner_id", "name_key"])
        batch.create_unique_constraint("uq_exercises_id_owner", ["id", "owner_id"])
        batch.create_foreign_key("fk_exercises_owner", "users", ["owner_id"], ["id"], ondelete="RESTRICT")
    with op.batch_alter_table("workout_sessions", naming_convention=naming) as batch:
        batch.alter_column("owner_id", nullable=False)
        batch.create_unique_constraint("uq_workout_sessions_id_owner", ["id", "owner_id"])
        batch.create_foreign_key("fk_workout_sessions_owner", "users", ["owner_id"], ["id"], ondelete="RESTRICT")
        batch.drop_index("uq_workout_sessions_in_progress")
        batch.create_index("ix_workout_sessions_owner_id", ["owner_id"])
        batch.create_index(
            "uq_workout_sessions_in_progress", ["owner_id"], unique=True,
            sqlite_where=sa.text("status = 'in_progress'"),
        )
    with op.batch_alter_table("workout_exercises", naming_convention=naming) as batch:
        batch.alter_column("owner_id", nullable=False)
        batch.create_unique_constraint("uq_workout_exercises_id_owner", ["id", "owner_id"])
        batch.drop_constraint("fk_workout_exercises_workout_session_id", type_="foreignkey")
        batch.drop_constraint("fk_workout_exercises_exercise_id", type_="foreignkey")
        batch.create_foreign_key(
            "fk_workout_exercises_workout_owner", "workout_sessions",
            ["workout_session_id", "owner_id"], ["id", "owner_id"], ondelete="CASCADE",
        )
        batch.create_foreign_key(
            "fk_workout_exercises_exercise_owner", "exercises",
            ["exercise_id", "owner_id"], ["id", "owner_id"], ondelete="RESTRICT",
        )
    with op.batch_alter_table("workout_intervals", naming_convention=naming) as batch:
        batch.alter_column("owner_id", nullable=False)
        batch.drop_constraint("uq_workout_intervals_client_run_id", type_="unique")
        batch.create_unique_constraint("uq_workout_intervals_owner_run", ["owner_id", "client_run_id"])
        batch.drop_constraint("fk_workout_intervals_workout_exercise_id", type_="foreignkey")
        batch.create_foreign_key(
            "fk_workout_intervals_entry_owner", "workout_exercises",
            ["workout_exercise_id", "owner_id"], ["id", "owner_id"], ondelete="CASCADE",
        )

    for table, fields in columns.items():
        original = f"SELECT {fields} FROM legacy_{table}"
        migrated = f"SELECT {fields} FROM {table}"
        if (
            connection.exec_driver_sql(f"{original} EXCEPT {migrated}").first() is not None
            or connection.exec_driver_sql(f"{migrated} EXCEPT {original}").first() is not None
        ):
            raise RuntimeError(f"Legacy records in {table} changed during owner provisioning.")
        connection.exec_driver_sql(f"DROP TABLE legacy_{table}")
    for table in owned:
        if connection.execute(
            sa.text(f"SELECT 1 FROM {table} WHERE owner_id IS NOT :owner_id"), {"owner_id": owner_id},
        ).first() is not None:
            raise RuntimeError(f"Legacy ownership verification failed for {table}.")
    if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("Foreign key verification failed after account migration.")
    connection.execute(sa.text("INSERT INTO account_initialization VALUES (1, :owner_id)"), {"owner_id": owner_id})


def downgrade():
    raise RuntimeError("Account ownership cannot be downgraded. Follow the documented backup recovery procedure.")
