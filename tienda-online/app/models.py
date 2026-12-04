"""Tablas de la base de datos."""
import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, CheckConstraint, DateTime, Enum, ForeignKey, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base, ahora_utc


def _enum(tipo):
    # Se guarda como texto (VARCHAR): más fácil de migrar que un ENUM nativo
    return Enum(tipo, native_enum=False, length=20)


class Rol(str, enum.Enum):
    cliente = "cliente"
    admin = "admin"


class EstadoPedido(str, enum.Enum):
    pendiente = "pendiente"   # creado, esperando el pago
    pagado = "pagado"
    enviado = "enviado"
    entregado = "entregado"
    cancelado = "cancelado"


class Usuario(Base):
    __tablename__ = "usuarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    nombre: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    rol: Mapped[Rol] = mapped_column(_enum(Rol), default=Rol.cliente)
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc)

    carrito: Mapped[list["CarritoItem"]] = relationship(
        back_populates="usuario", cascade="all, delete-orphan"
    )
    pedidos: Mapped[list["Pedido"]] = relationship(back_populates="usuario")


class Categoria(Base):
    __tablename__ = "categorias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60), unique=True)
    descripcion: Mapped[str] = mapped_column(Text, default="")

    productos: Mapped[list["Producto"]] = relationship(back_populates="categoria")


class Producto(Base):
    __tablename__ = "productos"
    __table_args__ = (
        CheckConstraint("precio_centimos > 0", name="precio_positivo"),
        CheckConstraint("stock >= 0", name="stock_no_negativo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), index=True)
    descripcion: Mapped[str] = mapped_column(Text, default="")
    # El dinero se guarda en céntimos (enteros): así no hay errores de redondeo
    precio_centimos: Mapped[int] = mapped_column(Integer)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    imagen_url: Mapped[str | None] = mapped_column(String(500), default=None)
    # Los productos no se borran: se desactivan (los pedidos antiguos los siguen citando)
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    categoria_id: Mapped[int | None] = mapped_column(
        ForeignKey("categorias.id", ondelete="SET NULL"), default=None
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc, onupdate=ahora_utc)

    categoria: Mapped[Categoria | None] = relationship(back_populates="productos")


class CarritoItem(Base):
    __tablename__ = "carrito_items"
    __table_args__ = (
        UniqueConstraint("usuario_id", "producto_id", name="uq_carrito_usuario_producto"),
        CheckConstraint("cantidad > 0", name="cantidad_positiva"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"))
    cantidad: Mapped[int] = mapped_column(Integer)
    agregado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc)

    usuario: Mapped[Usuario] = relationship(back_populates="carrito")
    producto: Mapped[Producto] = relationship()


class Pedido(Base):
    __tablename__ = "pedidos"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), index=True)
    estado: Mapped[EstadoPedido] = mapped_column(
        _enum(EstadoPedido), default=EstadoPedido.pendiente, index=True
    )
    total_centimos: Mapped[int] = mapped_column(Integer)
    direccion_envio: Mapped[str] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc, index=True)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime, default=ahora_utc, onupdate=ahora_utc)
    pagado_en: Mapped[datetime | None] = mapped_column(DateTime, default=None)

    usuario: Mapped[Usuario] = relationship(back_populates="pedidos")
    lineas: Mapped[list["PedidoLinea"]] = relationship(
        back_populates="pedido", cascade="all, delete-orphan", order_by="PedidoLinea.id"
    )


class PedidoLinea(Base):
    """Copia del producto en el momento de la compra (nombre y precio no cambian después)."""
    __tablename__ = "pedido_lineas"

    id: Mapped[int] = mapped_column(primary_key=True)
    pedido_id: Mapped[int] = mapped_column(ForeignKey("pedidos.id", ondelete="CASCADE"))
    producto_id: Mapped[int | None] = mapped_column(ForeignKey("productos.id", ondelete="SET NULL"))
    nombre_producto: Mapped[str] = mapped_column(String(150))
    precio_unitario_centimos: Mapped[int] = mapped_column(Integer)
    cantidad: Mapped[int] = mapped_column(Integer)

    pedido: Mapped[Pedido] = relationship(back_populates="lineas")

    @property
    def subtotal_centimos(self) -> int:
        return self.precio_unitario_centimos * self.cantidad
