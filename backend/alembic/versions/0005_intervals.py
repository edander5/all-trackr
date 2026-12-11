import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade():
    op.create_table(
        "workout_intervals",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("workout_exercise_id", sa.Integer, sa.ForeignKey("workout_exercises.id", ondelete="CASCADE"), nullable=False),
        sa.Column("client_run_id", sa.String(64), unique=True, nullable=False),
        *(sa.Column(name, sa.Integer, nullable=False) for name in
          ("work_seconds", "rest_seconds", "planned_rounds", "completed_rounds", "elapsed_seconds")),
        sa.Column("weight", sa.Numeric(9, 2)),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_workout_intervals_workout_exercise_id", "workout_intervals", ["workout_exercise_id"])


def downgrade():
    op.drop_table("workout_intervals")
