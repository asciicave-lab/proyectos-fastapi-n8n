"""Panel de administración: todas las rutas exigen rol de administrador."""
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status

from .. import eventos, schemas
from ..dependencias import DB, AdminActual, admin_actual
from ..models import EstadoPedido
from ..servicios import catalogo, estadisticas, pedidos

router = APIRouter(prefix="/admin", tags=["Administración"], dependencies=[Depends(admin_actual)])


# ---------- Estadísticas ----------
@router.get("/estadisticas", response_model=schemas.Estadisticas)
def ver_estadisticas(db: DB):
    return estadisticas.calcular(db)


# ---------- Categorías ----------
@router.post("/categorias", response_model=schemas.CategoriaLeer, status_code=status.HTTP_201_CREATED)
def crear_categoria(datos: schemas.CategoriaCrear, db: DB):
    return catalogo.crear_categoria(db, datos)


@router.patch("/categorias/{categoria_id}", response_model=schemas.CategoriaLeer)
def actualizar_categoria(categoria_id: int, datos: schemas.CategoriaActualizar, db: DB):
    return catalogo.actualizar_categoria(db, categoria_id, datos)


@router.delete("/categorias/{categoria_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_categoria(categoria_id: int, db: DB):
    catalogo.borrar_categoria(db, categoria_id)


# ---------- Productos ----------
@router.get("/productos", response_model=schemas.Pagina[schemas.ProductoLeer])
def listar_productos(
    db: DB,
    buscar: str | None = Query(default=None, max_length=100),
    categoria_id: int | None = None,
    orden: Literal["nombre", "precio", "-precio", "-creado_en", "stock", "-stock"] = "nombre",
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
):
    """Incluye también los productos desactivados."""
    return catalogo.listar_productos(
        db, buscar=buscar, categoria_id=categoria_id, incluir_inactivos=True,
        orden=orden, pagina=pagina, por_pagina=por_pagina,
    )


@router.post("/productos", response_model=schemas.ProductoLeer, status_code=status.HTTP_201_CREATED)
def crear_producto(datos: schemas.ProductoCrear, db: DB):
    return catalogo.crear_producto(db, datos)


@router.patch("/productos/{producto_id}", response_model=schemas.ProductoLeer)
def actualizar_producto(producto_id: int, datos: schemas.ProductoActualizar, db: DB):
    return catalogo.actualizar_producto(db, producto_id, datos)


@router.delete("/productos/{producto_id}", status_code=status.HTTP_204_NO_CONTENT)
def desactivar_producto(producto_id: int, db: DB):
    """Retira el producto de la venta (no se borra: los pedidos antiguos lo siguen citando)."""
    catalogo.desactivar_producto(db, producto_id)


# ---------- Pedidos ----------
@router.get("/pedidos", response_model=schemas.Pagina[schemas.PedidoAdminLeer])
def listar_pedidos(
    db: DB,
    estado: EstadoPedido | None = None,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
):
    return pedidos.listar_todos(db, estado, pagina, por_pagina)


@router.patch("/pedidos/{pedido_id}/estado", response_model=schemas.PedidoAdminLeer)
def cambiar_estado(
    pedido_id: int, datos: schemas.PedidoCambiarEstado, admin: AdminActual, db: DB, tareas: BackgroundTasks
):
    """Pendiente → pagado → enviado → entregado. Cancelar devuelve el stock."""
    pedido = pedidos.cambiar_estado_admin(db, admin, pedido_id, datos.estado)
    tareas.add_task(eventos.enviar, f"pedido.{pedido.estado.value}", eventos.datos_pedido(pedido))
    return pedido
