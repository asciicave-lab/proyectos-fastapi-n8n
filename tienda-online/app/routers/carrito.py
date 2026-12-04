from fastapi import APIRouter

from .. import schemas
from ..dependencias import DB, UsuarioActual
from ..servicios import carrito

router = APIRouter(prefix="/carrito", tags=["Carrito"])


@router.get("", response_model=schemas.CarritoLeer)
def ver(usuario: UsuarioActual, db: DB):
    return carrito.ver_carrito(db, usuario)


@router.post("/items", response_model=schemas.CarritoLeer)
def agregar(datos: schemas.CarritoAgregar, usuario: UsuarioActual, db: DB):
    """Añade unidades de un producto (si ya estaba, se suman)."""
    carrito.agregar(db, usuario, datos.producto_id, datos.cantidad)
    return carrito.ver_carrito(db, usuario)


@router.put("/items/{producto_id}", response_model=schemas.CarritoLeer)
def cambiar(producto_id: int, datos: schemas.CarritoCambiar, usuario: UsuarioActual, db: DB):
    """Fija la cantidad de un producto. Con 0 se quita del carrito."""
    carrito.cambiar_cantidad(db, usuario, producto_id, datos.cantidad)
    return carrito.ver_carrito(db, usuario)


@router.delete("/items/{producto_id}", response_model=schemas.CarritoLeer)
def quitar(producto_id: int, usuario: UsuarioActual, db: DB):
    carrito.quitar(db, usuario, producto_id)
    return carrito.ver_carrito(db, usuario)


@router.delete("", response_model=schemas.CarritoLeer)
def vaciar(usuario: UsuarioActual, db: DB):
    carrito.vaciar(db, usuario)
    return carrito.ver_carrito(db, usuario)
