"""Pedidos: se crean desde el carrito y pasan por una máquina de estados."""
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from ..database import ahora_utc
from ..errores import Conflicto, NoEncontrado, OperacionNoValida, StockInsuficiente
from ..models import EstadoPedido, Pedido, PedidoLinea, Producto, Rol, Usuario
from .carrito import items_del_carrito
from .paginacion import paginar

E = EstadoPedido

# A qué estados se puede pasar desde cada estado
TRANSICIONES: dict[EstadoPedido, set[EstadoPedido]] = {
    E.pendiente: {E.pagado, E.cancelado},
    E.pagado: {E.enviado, E.cancelado},
    E.enviado: {E.entregado},
    E.entregado: set(),
    E.cancelado: set(),
}


def _consulta_pedidos():
    return select(Pedido).options(selectinload(Pedido.lineas), selectinload(Pedido.usuario))


def crear_desde_carrito(db: Session, usuario: Usuario, direccion_envio: str) -> Pedido:
    """Convierte el carrito en un pedido. O se hace todo, o no se hace nada."""
    items = items_del_carrito(db, usuario.id)
    if not items:
        raise OperacionNoValida("Tu carrito está vacío")

    try:
        pedido = Pedido(usuario_id=usuario.id, direccion_envio=direccion_envio.strip(), total_centimos=0)
        for item in items:
            producto = item.producto
            if not producto.activo:
                raise OperacionNoValida(f"'{producto.nombre}' ya no está a la venta")

            # Descuento de stock atómico: el WHERE garantiza que nunca baja de 0,
            # aunque dos clientes compren el último artículo a la vez.
            resultado = db.execute(
                update(Producto)
                .where(Producto.id == producto.id, Producto.stock >= item.cantidad)
                .values(stock=Producto.stock - item.cantidad)
                .execution_options(synchronize_session=False)
            )
            if resultado.rowcount != 1:
                raise StockInsuficiente(f"No queda stock suficiente de '{producto.nombre}'")

            pedido.lineas.append(PedidoLinea(
                producto_id=producto.id,
                nombre_producto=producto.nombre,
                precio_unitario_centimos=producto.precio_centimos,
                cantidad=item.cantidad,
            ))
            pedido.total_centimos += producto.precio_centimos * item.cantidad
            db.delete(item)

        db.add(pedido)
        db.commit()
    except Exception:
        db.rollback()  # se deshace el stock descontado y el carrito queda igual
        raise

    return obtener(db, usuario, pedido.id)


def obtener(db: Session, usuario: Usuario, pedido_id: int) -> Pedido:
    pedido = db.scalar(_consulta_pedidos().where(Pedido.id == pedido_id).execution_options(populate_existing=True))
    # Un cliente solo ve sus pedidos; respondemos 404 para no revelar que existe
    if pedido is None or (pedido.usuario_id != usuario.id and usuario.rol != Rol.admin):
        raise NoEncontrado(f"El pedido {pedido_id} no existe")
    return pedido


def listar_de_usuario(db: Session, usuario: Usuario, pagina: int, por_pagina: int) -> dict:
    consulta = (
        _consulta_pedidos()
        .where(Pedido.usuario_id == usuario.id)
        .order_by(Pedido.creado_en.desc(), Pedido.id.desc())
    )
    return paginar(db, consulta, pagina, por_pagina)


def listar_todos(db: Session, estado: EstadoPedido | None, pagina: int, por_pagina: int) -> dict:
    consulta = _consulta_pedidos().order_by(Pedido.creado_en.desc(), Pedido.id.desc())
    if estado is not None:
        consulta = consulta.where(Pedido.estado == estado)
    return paginar(db, consulta, pagina, por_pagina)


def _cambiar_estado(db: Session, pedido: Pedido, nuevo: EstadoPedido) -> None:
    if nuevo not in TRANSICIONES[pedido.estado]:
        raise Conflicto(f"Un pedido '{pedido.estado.value}' no puede pasar a '{nuevo.value}'")

    if nuevo == E.cancelado:
        # Se devuelven las unidades al stock
        for linea in pedido.lineas:
            if linea.producto_id is not None:
                db.execute(
                    update(Producto)
                    .where(Producto.id == linea.producto_id)
                    .values(stock=Producto.stock + linea.cantidad)
                    .execution_options(synchronize_session=False)
                )
    if nuevo == E.pagado:
        pedido.pagado_en = ahora_utc()

    pedido.estado = nuevo
    db.commit()


def pagar(db: Session, usuario: Usuario, pedido_id: int) -> Pedido:
    """Pago simulado: no se cobra nada, solo se marca como pagado."""
    pedido = obtener(db, usuario, pedido_id)
    if pedido.estado != E.pendiente:
        raise Conflicto("Este pedido no está pendiente de pago")
    _cambiar_estado(db, pedido, E.pagado)
    return obtener(db, usuario, pedido_id)


def cancelar(db: Session, usuario: Usuario, pedido_id: int) -> Pedido:
    pedido = obtener(db, usuario, pedido_id)
    if pedido.estado != E.pendiente:
        raise Conflicto("Solo puedes cancelar pedidos pendientes de pago; contacta con la tienda")
    _cambiar_estado(db, pedido, E.cancelado)
    return obtener(db, usuario, pedido_id)


def cambiar_estado_admin(db: Session, admin: Usuario, pedido_id: int, nuevo: EstadoPedido) -> Pedido:
    pedido = obtener(db, admin, pedido_id)
    _cambiar_estado(db, pedido, nuevo)
    return obtener(db, admin, pedido_id)
