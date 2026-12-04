"""Modelos ORM (tablas de la base de datos)."""
import enum
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


class Prioridad(str, enum.Enum):
    baja = "baja"
    media = "media"
    alta = "alta"


class Categoria(Base):
    __tablename__ = "categorias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    color: Mapped[str] = mapped_column(String(7), default="#808080")

    tareas: Mapped[list["Tarea"]] = relationship(back_populates="categoria")


class Tarea(Base):
    __tablename__ = "tareas"

    id: Mapped[int] = mapped_column(primary_key=True)
    titulo: Mapped[str] = mapped_column(String(120), index=True)
    descripcion: Mapped[str | None] = mapped_column(Text, default=None)
    prioridad: Mapped[Prioridad] = mapped_column(Enum(Prioridad), default=Prioridad.media)
    completada: Mapped[bool] = mapped_column(Boolean, default=False)
    fecha_limite: Mapped[date | None] = mapped_column(Date, default=None)
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_ahora)
    actualizada_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_ahora, onupdate=_ahora
    )

    categoria_id: Mapped[int | None] = mapped_column(
        ForeignKey("categorias.id", ondelete="SET NULL"), default=None
    )
    categoria: Mapped[Categoria | None] = relationship(back_populates="tareas")
