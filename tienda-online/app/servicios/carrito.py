from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from ..errores import NoEncontrado, OperacionNoValida, StockInsuficiente
from ..models import CarritoItem, Producto, Usuario
from .catalogo import obtener_producto

MAX_POR_PRODUCTO = 99


def items_del_carrito(db: Session, usuario_id: int) -> list[CarritoItem]:
    consulta = (
        select(CarritoItem)
        .where(CarritoItem.usuario_id == usuario_id)
        .options(selectinload(CarritoItem.producto).selectinload(Producto.categoria))
        .order_by(CarritoItem.agregado_en, CarritoItem.id)
    )
    return list(db.scalars(consulta))


def problema_de_linea(producto: Producto, cantidad: int) -> str | None:
    if not producto.activo:
        return "Este producto ya no está a la venta"
    if producto.stock == 0:
        return "Agotado"
    if cantidad > producto.stock:
        return f"Solo quedan {producto.stock} unidades"
    return None


def ver_carrito(db: Session, usuario: Usuario) -> dict:
    lineas = []
    for item in items_del_carrito(db, usuario.id):
        p = item.producto
        lineas.append({
            "producto": p,
            "cantidad": item.cantidad,
            "subtotal_centimos": p.precio_centimos * item.cantidad,
            "problema": problema_de_linea(p, item.cantidad),
        })
    return {
        "lineas": lineas,
        "num_articulos": sum(l["cantidad"] for l in lineas),
        "total_centimos": sum(l["subtotal_centimos"] for l in lineas),
        "se_puede_comprar": bool(lineas) and all(l["problema"] is None for l in lineas),
    }


def _buscar_item(db: Session, usuario_id: int, producto_id: int) -> CarritoItem | None:
    return db.scalar(
        select(CarritoItem).where(
            CarritoItem.usuario_id == usuario_id, CarritoItem.producto_id == producto_id
        )
    )


def _comprobar_cantidad(producto: Producto, cantidad: int) -> None:
    if cantidad > MAX_POR_PRODUCTO:
        raise OperacionNoValida(f"Máximo {MAX_POR_PRODUCTO} unidades por producto")
    if cantidad > producto.stock:
        raise StockInsuficiente(
            f"Solo hay {producto.stock} unidades de '{producto.nombre}'"
            if producto.stock else f"'{producto.nombre}' está agotado"
        )


def agregar(db: Session, usuario: Usuario, producto_id: int, cantidad: int) -> None:
    producto = obtener_producto(db, producto_id)
    item = _buscar_item(db, usuario.id, producto_id)
    nueva_cantidad = (item.cantidad if item else 0) + cantidad
    _comprobar_cantidad(producto, nueva_cantidad)
    if item:
        item.cantidad = nueva_cantidad
    else:
        db.add(CarritoItem(usuario_id=usuario.id, producto_id=producto_id, cantidad=cantidad))
    db.commit()


def cambiar_cantidad(db: Session, usuario: Usuario, producto_id: int, cantidad: int) -> None:
    item = _buscar_item(db, usuario.id, producto_id)
    if item is None:
        raise NoEncontrado("Ese producto no está en tu carrito")
    if cantidad == 0:
        db.delete(item)
    else:
        _comprobar_cantidad(obtener_producto(db, producto_id), cantidad)
        item.cantidad = cantidad
    db.commit()


def quitar(db: Session, usuario: Usuario, producto_id: int) -> None:
    cambiar_cantidad(db, usuario, producto_id, 0)


def vaciar(db: Session, usuario: Usuario) -> None:
    db.execute(delete(CarritoItem).where(CarritoItem.usuario_id == usuario.id))
    db.commit()
