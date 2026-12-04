from fastapi import APIRouter, BackgroundTasks, Query, status

from .. import eventos, schemas
from ..dependencias import DB, UsuarioActual
from ..servicios import pedidos

router = APIRouter(prefix="/pedidos", tags=["Pedidos"])


@router.post("", response_model=schemas.PedidoLeer, status_code=status.HTTP_201_CREATED)
def crear(datos: schemas.PedidoCrear, usuario: UsuarioActual, db: DB, tareas: BackgroundTasks):
    """Convierte el carrito en un pedido y reserva el stock."""
    pedido = pedidos.crear_desde_carrito(db, usuario, datos.direccion_envio)
    tareas.add_task(eventos.enviar, "pedido.creado", eventos.datos_pedido(pedido))
    return pedido


@router.get("", response_model=schemas.Pagina[schemas.PedidoLeer])
def mis_pedidos(
    usuario: UsuarioActual,
    db: DB,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=10, ge=1, le=50),
):
    return pedidos.listar_de_usuario(db, usuario, pagina, por_pagina)


@router.get("/{pedido_id}", response_model=schemas.PedidoLeer)
def obtener(pedido_id: int, usuario: UsuarioActual, db: DB):
    return pedidos.obtener(db, usuario, pedido_id)


@router.post("/{pedido_id}/pagar", response_model=schemas.PedidoLeer)
def pagar(pedido_id: int, usuario: UsuarioActual, db: DB, tareas: BackgroundTasks):
    """Pago **simulado**: no se cobra nada real."""
    pedido = pedidos.pagar(db, usuario, pedido_id)
    tareas.add_task(eventos.enviar, "pedido.pagado", eventos.datos_pedido(pedido))
    return pedido


@router.post("/{pedido_id}/cancelar", response_model=schemas.PedidoLeer)
def cancelar(pedido_id: int, usuario: UsuarioActual, db: DB, tareas: BackgroundTasks):
    """Cancela un pedido pendiente y devuelve las unidades al stock."""
    pedido = pedidos.cancelar(db, usuario, pedido_id)
    tareas.add_task(eventos.enviar, "pedido.cancelado", eventos.datos_pedido(pedido))
    return pedido
