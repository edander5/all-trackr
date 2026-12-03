"""Preload the exercise library.

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.sqlite import insert

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

DEFAULT_EXERCISES = (
    ("Barbell Bench Press", "Chest", "Barbell"),
    ("Incline Barbell Bench Press", "Chest", "Barbell"),
    ("Dumbbell Bench Press", "Chest", "Dumbbell"),
    ("Incline Dumbbell Bench Press", "Chest", "Dumbbell"),
    ("Dumbbell Shoulder Press", "Shoulders", "Dumbbell"),
    ("Push-Ups", "Chest", "Bodyweight"),
    ("Pull-Ups", "Back", "Bodyweight"),
    ("Leg Press", "Legs", "Machine"),
    ("Dumbbell Curl", "Biceps", "Dumbbell"),
    ("Lat Pulldown", "Back", "Cable"),
    ("Seated Cable Row", "Back", "Cable"),
    ("Dumbbell Row", "Back", "Dumbbell"),
    ("Machine Row", "Back", "Machine"),
)


def upgrade() -> None:
    exercises = sa.table(
        "exercises",
        sa.column("name", sa.String),
        sa.column("name_key", sa.String),
        sa.column("muscle_group", sa.String),
        sa.column("equipment", sa.String),
    )
    rows = [
        {
            "name": op.inline_literal(name),
            "name_key": op.inline_literal(name.strip().casefold()),
            "muscle_group": op.inline_literal(muscle_group),
            "equipment": op.inline_literal(equipment),
        }
        for name, muscle_group, equipment in DEFAULT_EXERCISES
    ]
    op.execute(insert(exercises).values(rows).on_conflict_do_nothing(index_elements=["name_key"]))


def downgrade() -> None:
    # Preserve exercises that may have been edited or linked to workouts.
    pass
