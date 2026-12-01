from alembic import context

from app.db.session import engine, prepare_database_directory
from app.models.workout import WorkoutSession


def run_migrations() -> None:
    if context.is_offline_mode():
        context.configure(url=engine.url, target_metadata=WorkoutSession.metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
        return

    prepare_database_directory()
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=WorkoutSession.metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
