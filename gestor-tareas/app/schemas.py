"""Esquemas Pydantic: validan la entrada y dan forma a la salida de la API."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from .models import Prioridad


# ---------- Categorías ----------
class CategoriaBase(BaseModel):
    nombre: str = Field(min_length=1, max_length=50, examples=["Trabajo"])
    color: str = Field(default="#808080", pattern=r"^#[0-9A-Fa-f]{6}$", examples=["#3366FF"])


class CategoriaCrear(CategoriaBase):
    pass


class CategoriaLeer(CategoriaBase):
    model_config = ConfigDict(from_attributes=True)
    id: int


# ---------- Tareas ----------
class TareaBase(BaseModel):
    titulo: str = Field(min_length=1, max_length=120, examples=["Preparar informe"])
    descripcion: str | None = Field(default=None, max_length=2000)
    prioridad: Prioridad = Prioridad.media
    fecha_limite: date | None = None
    categoria_id: int | None = None


class TareaCrear(TareaBase):
    pass


class TareaActualizar(BaseModel):
    """Todos los campos son opcionales: solo se cambia lo que se envía (PATCH)."""
    titulo: str | None = Field(default=None, min_length=1, max_length=120)
    descripcion: str | None = Field(default=None, max_length=2000)
    prioridad: Prioridad | None = None
    completada: bool | None = None
    fecha_limite: date | None = None
    categoria_id: int | None = None


class TareaLeer(TareaBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    completada: bool
    creada_en: datetime
    actualizada_en: datetime
    categoria: CategoriaLeer | None = None


class PaginaTareas(BaseModel):
    total: int
    pagina: int
    por_pagina: int
    items: list[TareaLeer]


class Estadisticas(BaseModel):
    total: int
    completadas: int
    pendientes: int
    vencidas: int
    por_prioridad: dict[Prioridad, int]
    porcentaje_completado: float
