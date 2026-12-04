from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from .. import crud, schemas
from ..database import get_db
from ..models import Prioridad

router = APIRouter(prefix="/tareas", tags=["Tareas"])

CampoOrden = Literal[
    "creada_en", "-creada_en", "fecha_limite", "-fecha_limite", "titulo", "-titulo",
    "prioridad", "-prioridad",
]


@router.get("", response_model=schemas.PaginaTareas)
def listar(
    completada: bool | None = None,
    prioridad: Prioridad | None = None,
    categoria_id: int | None = None,
    buscar: str | None = Query(default=None, description="Texto en título o descripción"),
    vencidas: bool = Query(default=False, description="Solo pendientes con fecha límite pasada"),
    orden: CampoOrden = "-creada_en",
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    total, items = crud.listar_tareas(
        db,
        completada=completada,
        prioridad=prioridad,
        categoria_id=categoria_id,
        buscar=buscar,
        vencidas=vencidas,
        orden=orden,
        pagina=pagina,
        por_pagina=por_pagina,
    )
    return {"total": total, "pagina": pagina, "por_pagina": por_pagina, "items": items}


@router.get("/estadisticas", response_model=schemas.Estadisticas)
def estadisticas(db: Session = Depends(get_db)):
    return crud.estadisticas(db)


@router.post("", response_model=schemas.TareaLeer, status_code=status.HTTP_201_CREATED)
def crear(datos: schemas.TareaCrear, db: Session = Depends(get_db)):
    return crud.crear_tarea(db, datos)


@router.get("/{tarea_id}", response_model=schemas.TareaLeer)
def obtener(tarea_id: int, db: Session = Depends(get_db)):
    return crud.obtener_tarea(db, tarea_id)


@router.patch("/{tarea_id}", response_model=schemas.TareaLeer)
def actualizar(tarea_id: int, datos: schemas.TareaActualizar, db: Session = Depends(get_db)):
    return crud.actualizar_tarea(db, tarea_id, datos)


@router.post("/{tarea_id}/completar", response_model=schemas.TareaLeer)
def completar(tarea_id: int, db: Session = Depends(get_db)):
    return crud.actualizar_tarea(db, tarea_id, schemas.TareaActualizar(completada=True))


@router.delete("/{tarea_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar(tarea_id: int, db: Session = Depends(get_db)):
    crud.borrar_tarea(db, tarea_id)
