"""As migrações rodam com o papel dono, por MIGRATION_DATABASE_URL."""

import os

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from app.core.db import sqlalchemy_url

url = sqlalchemy_url(os.environ["MIGRATION_DATABASE_URL"])
engine = create_engine(url, poolclass=NullPool, hide_parameters=True)

with engine.connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
