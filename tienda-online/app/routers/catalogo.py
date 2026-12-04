"""Catálogo público: cualquiera puede verlo sin iniciar sesión."""
from typing import Literal

from fastapi import APIRouter, Query

from .. import schemas
from ..dependencias import DB
from ..servicios import catalogo

router = APIRouter(tags=["Catálogo"])

Orden = Literal["nombre", "precio", "-precio", "-creado_en"]


@router.get("/categorias", response_model=list[schemas.CategoriaLeer])
def listar_categorias(db: DB):
    return catalogo.listar_categorias(db)


@router.get("/productos", response_model=schemas.Pagina[schemas.ProductoLeer])
def listar_productos(
    db: DB,
    buscar: str | None = Query(default=None, max_length=100),
    categoria_id: int | None = None,
    precio_min: int | None = Query(default=None, ge=0, description="En céntimos"),
    precio_max: int | None = Query(default=None, ge=0, description="En céntimos"),
    solo_disponibles: bool = False,
    orden: Orden = "nombre",
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=12, ge=1, le=60),
):
    return catalogo.listar_productos(
        db, buscar=buscar, categoria_id=categoria_id, precio_min=precio_min,
        precio_max=precio_max, solo_disponibles=solo_disponibles, orden=orden,
        pagina=pagina, por_pagina=por_pagina,
    )


@router.get("/productos/{producto_id}", response_model=schemas.ProductoLeer)
def obtener_producto(producto_id: int, db: DB):
    return catalogo.obtener_producto(db, producto_id)
