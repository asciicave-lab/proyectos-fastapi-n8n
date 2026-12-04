"""Lógica de acceso a datos. Los routers llaman a estas funciones."""
from datetime import date

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from . import models, schemas


class NoEncontrado(Exception):
    """El recurso solicitado no existe."""


class Conflicto(Exception):
    """La operación viola una restricción (p. ej. nombre duplicado)."""


# ---------- Categorías ----------
def listar_categorias(db: Session) -> list[models.Categoria]:
    return list(db.scalars(select(models.Categoria).order_by(models.Categoria.nombre)))


def obtener_categoria(db: Session, categoria_id: int) -> models.Categoria:
    categoria = db.get(models.Categoria, categoria_id)
    if categoria is None:
        raise NoEncontrado(f"Categoría {categoria_id} no encontrada")
    return categoria


def crear_categoria(db: Session, datos: schemas.CategoriaCrear) -> models.Categoria:
    existe = db.scalar(
        select(models.Categoria).where(func.lower(models.Categoria.nombre) == datos.nombre.lower())
    )
    if existe:
        raise Conflicto(f"Ya existe la categoría '{datos.nombre}'")
    categoria = models.Categoria(**datos.model_dump())
    db.add(categoria)
    db.commit()
    db.refresh(categoria)
    return categoria


def borrar_categoria(db: Session, categoria_id: int) -> None:
    categoria = obtener_categoria(db, categoria_id)
    db.delete(categoria)  # las tareas quedan sin categoría (ON DELETE SET NULL)
    db.commit()


# ---------- Tareas ----------
def _validar_categoria(db: Session, categoria_id: int | None) -> None:
    if categoria_id is not None:
        obtener_categoria(db, categoria_id)


def listar_tareas(
    db: Session,
    *,
    completada: bool | None = None,
    prioridad: models.Prioridad | None = None,
    categoria_id: int | None = None,
    buscar: str | None = None,
    vencidas: bool = False,
    orden: str = "-creada_en",
    pagina: int = 1,
    por_pagina: int = 20,
) -> tuple[int, list[models.Tarea]]:
    consulta = select(models.Tarea)

    if completada is not None:
        consulta = consulta.where(models.Tarea.completada == completada)
    if prioridad is not None:
        consulta = consulta.where(models.Tarea.prioridad == prioridad)
    if categoria_id is not None:
        consulta = consulta.where(models.Tarea.categoria_id == categoria_id)
    if buscar:
        patron = f"%{buscar}%"
        consulta = consulta.where(
            or_(models.Tarea.titulo.ilike(patron), models.Tarea.descripcion.ilike(patron))
        )
    if vencidas:
        consulta = consulta.where(
            models.Tarea.completada.is_(False), models.Tarea.fecha_limite < date.today()
        )

    total = db.scalar(select(func.count()).select_from(consulta.subquery())) or 0

    # Orden: nombre del campo, con "-" delante para descendente
    nombre = orden.lstrip("-")
    if nombre == "prioridad":
        # Orden lógico (baja < media < alta), no alfabético
        campo = case(
            {p: i for i, p in enumerate(models.Prioridad)}, value=models.Tarea.prioridad
        )
    else:
        campo = getattr(models.Tarea, nombre)
    consulta = consulta.order_by(campo.desc() if orden.startswith("-") else campo.asc())

    consulta = (
        consulta.options(selectinload(models.Tarea.categoria))
        .offset((pagina - 1) * por_pagina)
        .limit(por_pagina)
    )
    return total, list(db.scalars(consulta))


def obtener_tarea(db: Session, tarea_id: int) -> models.Tarea:
    tarea = db.get(models.Tarea, tarea_id)
    if tarea is None:
        raise NoEncontrado(f"Tarea {tarea_id} no encontrada")
    return tarea


def crear_tarea(db: Session, datos: schemas.TareaCrear) -> models.Tarea:
    _validar_categoria(db, datos.categoria_id)
    tarea = models.Tarea(**datos.model_dump())
    db.add(tarea)
    db.commit()
    db.refresh(tarea)
    return tarea


def actualizar_tarea(db: Session, tarea_id: int, datos: schemas.TareaActualizar) -> models.Tarea:
    tarea = obtener_tarea(db, tarea_id)
    cambios = datos.model_dump(exclude_unset=True)
    if "categoria_id" in cambios:
        _validar_categoria(db, cambios["categoria_id"])
    for campo, valor in cambios.items():
        setattr(tarea, campo, valor)
    db.commit()
    db.refresh(tarea)
    return tarea


def borrar_tarea(db: Session, tarea_id: int) -> None:
    tarea = obtener_tarea(db, tarea_id)
    db.delete(tarea)
    db.commit()


def estadisticas(db: Session) -> schemas.Estadisticas:
    total = db.scalar(select(func.count(models.Tarea.id))) or 0
    completadas = (
        db.scalar(select(func.count(models.Tarea.id)).where(models.Tarea.completada.is_(True))) or 0
    )
    vencidas = (
        db.scalar(
            select(func.count(models.Tarea.id)).where(
                models.Tarea.completada.is_(False), models.Tarea.fecha_limite < date.today()
            )
        )
        or 0
    )
    filas = db.execute(
        select(models.Tarea.prioridad, func.count(models.Tarea.id)).group_by(models.Tarea.prioridad)
    ).all()
    por_prioridad = {p: 0 for p in models.Prioridad}
    por_prioridad.update({prioridad: n for prioridad, n in filas})

    return schemas.Estadisticas(
        total=total,
        completadas=completadas,
        pendientes=total - completadas,
        vencidas=vencidas,
        por_prioridad=por_prioridad,
        porcentaje_completado=round(completadas / total * 100, 1) if total else 0.0,
    )
