from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..errores import Conflicto, NoEncontrado
from ..models import Categoria, Producto
from ..schemas import CategoriaActualizar, CategoriaCrear, ProductoActualizar, ProductoCrear
from .paginacion import paginar

ORDENES = {
    "nombre": Producto.nombre.asc(),
    "precio": Producto.precio_centimos.asc(),
    "-precio": Producto.precio_centimos.desc(),
    "-creado_en": Producto.creado_en.desc(),
    "-stock": Producto.stock.desc(),
    "stock": Producto.stock.asc(),
}


# ---------- Categorías ----------
def listar_categorias(db: Session) -> list[Categoria]:
    return list(db.scalars(select(Categoria).order_by(Categoria.nombre)))


def obtener_categoria(db: Session, categoria_id: int) -> Categoria:
    categoria = db.get(Categoria, categoria_id)
    if categoria is None:
        raise NoEncontrado(f"La categoría {categoria_id} no existe")
    return categoria


def _comprobar_nombre_libre(db: Session, nombre: str, excepto_id: int | None = None) -> None:
    consulta = select(Categoria).where(func.lower(Categoria.nombre) == nombre.strip().lower())
    otra = db.scalar(consulta)
    if otra and otra.id != excepto_id:
        raise Conflicto(f"Ya existe la categoría '{nombre}'")


def crear_categoria(db: Session, datos: CategoriaCrear) -> Categoria:
    _comprobar_nombre_libre(db, datos.nombre)
    categoria = Categoria(nombre=datos.nombre.strip(), descripcion=datos.descripcion)
    db.add(categoria)
    db.commit()
    return categoria


def actualizar_categoria(db: Session, categoria_id: int, datos: CategoriaActualizar) -> Categoria:
    categoria = obtener_categoria(db, categoria_id)
    cambios = datos.model_dump(exclude_unset=True, exclude_none=True)
    if "nombre" in cambios:
        _comprobar_nombre_libre(db, cambios["nombre"], excepto_id=categoria_id)
        cambios["nombre"] = cambios["nombre"].strip()
    for campo, valor in cambios.items():
        setattr(categoria, campo, valor)
    db.commit()
    return categoria


def borrar_categoria(db: Session, categoria_id: int) -> None:
    db.delete(obtener_categoria(db, categoria_id))  # sus productos quedan sin categoría
    db.commit()


# ---------- Productos ----------
def listar_productos(
    db: Session,
    *,
    buscar: str | None = None,
    categoria_id: int | None = None,
    precio_min: int | None = None,
    precio_max: int | None = None,
    solo_disponibles: bool = False,
    incluir_inactivos: bool = False,
    orden: str = "nombre",
    pagina: int = 1,
    por_pagina: int = 12,
) -> dict:
    consulta = select(Producto).options(selectinload(Producto.categoria))
    if not incluir_inactivos:
        consulta = consulta.where(Producto.activo.is_(True))
    if buscar:
        patron = f"%{buscar.strip()}%"
        consulta = consulta.where(or_(Producto.nombre.ilike(patron), Producto.descripcion.ilike(patron)))
    if categoria_id is not None:
        consulta = consulta.where(Producto.categoria_id == categoria_id)
    if precio_min is not None:
        consulta = consulta.where(Producto.precio_centimos >= precio_min)
    if precio_max is not None:
        consulta = consulta.where(Producto.precio_centimos <= precio_max)
    if solo_disponibles:
        consulta = consulta.where(Producto.stock > 0)

    consulta = consulta.order_by(ORDENES[orden], Producto.id)
    return paginar(db, consulta, pagina, por_pagina)


def obtener_producto(db: Session, producto_id: int, incluir_inactivos: bool = False) -> Producto:
    producto = db.get(Producto, producto_id)
    if producto is None or (not producto.activo and not incluir_inactivos):
        raise NoEncontrado(f"El producto {producto_id} no existe")
    return producto


def crear_producto(db: Session, datos: ProductoCrear) -> Producto:
    if datos.categoria_id is not None:
        obtener_categoria(db, datos.categoria_id)
    producto = Producto(**datos.model_dump())
    db.add(producto)
    db.commit()
    db.refresh(producto)
    return producto


def actualizar_producto(db: Session, producto_id: int, datos: ProductoActualizar) -> Producto:
    producto = obtener_producto(db, producto_id, incluir_inactivos=True)
    cambios = datos.model_dump(exclude_unset=True)
    # Estos campos no pueden quedar vacíos aunque se envíen como null
    for campo in ("nombre", "descripcion", "precio_centimos", "stock", "activo"):
        if campo in cambios and cambios[campo] is None:
            del cambios[campo]
    if cambios.get("categoria_id") is not None:
        obtener_categoria(db, cambios["categoria_id"])
    for campo, valor in cambios.items():
        setattr(producto, campo, valor)
    db.commit()
    db.refresh(producto)
    return producto


def desactivar_producto(db: Session, producto_id: int) -> None:
    producto = obtener_producto(db, producto_id, incluir_inactivos=True)
    producto.activo = False
    db.commit()
