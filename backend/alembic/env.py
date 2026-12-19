from alembic import context

from app.db.session import engine, prepare_database_directory
from app.db.base import Base
from app.models import account, workout  # Register model metadata.


def run_migrations() -> None:
    if context.is_offline_mode():
        context.configure(url=engine.url, target_metadata=Base.metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
        return

    def migrate(connection):
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()

    supplied = context.config.attributes.get("connection")
    if supplied is not None:
        migrate(supplied)
    else:
        prepare_database_directory()
        with engine.connect() as connection:
            migrate(connection)


run_migrations()
