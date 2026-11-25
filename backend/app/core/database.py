from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    """Declarative base. Schema changes go through Alembic migrations only."""


# Engine creation is lazy: no connection is opened until the first query.
engine = create_engine(settings.database_url, pool_pre_ping=True, future=True) if settings.database_url else None
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)


def get_session() -> Session:
    if engine is None:
        raise RuntimeError("DATABASE_URL is not set in backend/.env")
    return SessionLocal()


def get_db() -> Generator[Session, None, None]:
    session = get_session()
    try:
        yield session
    finally:
        session.close()
