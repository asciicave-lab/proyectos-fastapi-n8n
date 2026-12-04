"""Conexión a la base de datos con SQLAlchemy 2.0."""
from collections.abc import Generator
from datetime import datetime, timezone

from sqlalchemy import MetaData, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

# Nombres fijos para índices y restricciones: Alembic los necesita para poder
# modificarlos en migraciones futuras (sobre todo con SQLite).
CONVENCION_NOMBRES = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=CONVENCION_NOMBRES)


def ahora_utc() -> datetime:
    """Fecha y hora actual en UTC (sin zona, así se guarda en la BD)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def crear_engine(url: str, **kwargs):
    es_sqlite = url.startswith("sqlite")
    engine = create_engine(
        url, connect_args={"check_same_thread": False} if es_sqlite else {}, **kwargs
    )
    if es_sqlite:
        @event.listens_for(engine, "connect")
        def _activar_claves_foraneas(dbapi_connection, _):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


engine = crear_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
