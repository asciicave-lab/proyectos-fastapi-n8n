"""Esquemas Pydantic: qué datos entran y salen de la API."""
from datetime import datetime, timezone
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, computed_field, field_validator

from .models import EstadoPedido, Rol

T = TypeVar("T")

# Las fechas se guardan en UTC sin zona; al enviarlas se marca que son UTC
FechaUTC = Annotated[
    datetime,
    PlainSerializer(lambda d: d.replace(tzinfo=timezone.utc).isoformat(), return_type=str),
]

PATRON_EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
PATRON_IMAGEN = r"^(https?://|/)\S+$"


class ModeloORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Pagina(BaseModel, Generic[T]):
    total: int
    pagina: int
    por_pagina: int
    paginas: int
    items: list[T]


# ---------- Usuarios y sesión ----------
class UsuarioRegistro(BaseModel):
    email: str = Field(pattern=PATRON_EMAIL, max_length=255, examples=["ana@correo.com"])
    nombre: str = Field(min_length=2, max_length=100, examples=["Ana"])
    password: str = Field(min_length=8, examples=["secreto123"])

    @field_validator("email")
    @classmethod
    def _minusculas(cls, v: str) -> str:
        return v.strip().lower()

    @field_validator("password")
    @classmethod
    def _longitud_bcrypt(cls, v: str) -> str:
        if len(v.encode()) > 72:
            raise ValueError("La contraseña es demasiado larga (máximo 72 bytes)")
        return v


class UsuarioLeer(ModeloORM):
    id: int
    email: str
    nombre: str
    rol: Rol
    creado_en: FechaUTC


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    usuario: UsuarioLeer


# ---------- Catálogo ----------
class CategoriaCrear(BaseModel):
    nombre: str = Field(min_length=1, max_length=60)
    descripcion: str = Field(default="", max_length=500)


class CategoriaActualizar(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=60)
    descripcion: str | None = Field(default=None, max_length=500)


class CategoriaLeer(ModeloORM):
    id: int
    nombre: str
    descripcion: str


class ProductoCrear(BaseModel):
    nombre: str = Field(min_length=1, max_length=150)
    descripcion: str = Field(default="", max_length=5000)
    precio_centimos: int = Field(gt=0, le=100_000_000, description="Precio en céntimos (1999 = 19,99 €)")
    stock: int = Field(default=0, ge=0, le=1_000_000)
    imagen_url: str | None = Field(default=None, max_length=500, pattern=PATRON_IMAGEN)
    categoria_id: int | None = None


class ProductoActualizar(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=150)
    descripcion: str | None = Field(default=None, max_length=5000)
    precio_centimos: int | None = Field(default=None, gt=0, le=100_000_000)
    stock: int | None = Field(default=None, ge=0, le=1_000_000)
    imagen_url: str | None = Field(default=None, max_length=500, pattern=PATRON_IMAGEN)
    categoria_id: int | None = None
    activo: bool | None = None


class ProductoLeer(ModeloORM):
    id: int
    nombre: str
    descripcion: str
    precio_centimos: int
    stock: int
    imagen_url: str | None
    activo: bool
    categoria_id: int | None
    categoria: CategoriaLeer | None = None

    @computed_field
    @property
    def disponible(self) -> bool:
        return self.activo and self.stock > 0


# ---------- Carrito ----------
class CarritoAgregar(BaseModel):
    producto_id: int
    cantidad: int = Field(default=1, ge=1, le=99)


class CarritoCambiar(BaseModel):
    cantidad: int = Field(ge=0, le=99, description="0 quita el producto del carrito")


class CarritoLinea(BaseModel):
    producto: ProductoLeer
    cantidad: int
    subtotal_centimos: int
    problema: str | None = Field(default=None, description="Por qué no se puede comprar esta línea")


class CarritoLeer(BaseModel):
    lineas: list[CarritoLinea]
    num_articulos: int
    total_centimos: int
    se_puede_comprar: bool


# ---------- Pedidos ----------
class PedidoCrear(BaseModel):
    direccion_envio: str = Field(min_length=10, max_length=300)


class PedidoLineaLeer(ModeloORM):
    producto_id: int | None
    nombre_producto: str
    precio_unitario_centimos: int
    cantidad: int
    subtotal_centimos: int


class PedidoLeer(ModeloORM):
    id: int
    estado: EstadoPedido
    total_centimos: int
    direccion_envio: str
    creado_en: FechaUTC
    pagado_en: FechaUTC | None
    lineas: list[PedidoLineaLeer]


class UsuarioResumen(ModeloORM):
    id: int
    email: str
    nombre: str


class PedidoAdminLeer(PedidoLeer):
    usuario: UsuarioResumen


class PedidoCambiarEstado(BaseModel):
    estado: EstadoPedido


# ---------- Estadísticas ----------
class ProductoVendido(BaseModel):
    producto_id: int | None
    nombre: str
    unidades: int
    ingresos_centimos: int


class VentasDia(BaseModel):
    fecha: str
    pedidos: int
    total_centimos: int


class Estadisticas(BaseModel):
    ventas_totales_centimos: int
    pedidos_por_estado: dict[EstadoPedido, int]
    num_clientes: int
    num_productos_activos: int
    mas_vendidos: list[ProductoVendido]
    stock_bajo: list[ProductoLeer]
    ventas_ultimos_dias: list[VentasDia]
