from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..config import settings
from ..database import ahora_utc
from ..models import EstadoPedido, Pedido, PedidoLinea, Producto, Rol, Usuario

# Pedidos que cuentan como venta (cobrados y no cancelados)
ESTADOS_VENTA = (EstadoPedido.pagado, EstadoPedido.enviado, EstadoPedido.entregado)
DIAS_GRAFICO = 7


def calcular(db: Session) -> dict:
    ventas_totales = db.scalar(
        select(func.coalesce(func.sum(Pedido.total_centimos), 0)).where(Pedido.estado.in_(ESTADOS_VENTA))
    )

    por_estado = {estado: 0 for estado in EstadoPedido}
    por_estado.update(dict(db.execute(select(Pedido.estado, func.count()).group_by(Pedido.estado)).all()))

    num_clientes = db.scalar(select(func.count()).select_from(Usuario).where(Usuario.rol == Rol.cliente))
    num_activos = db.scalar(select(func.count()).select_from(Producto).where(Producto.activo.is_(True)))

    unidades = func.sum(PedidoLinea.cantidad).label("unidades")
    mas_vendidos = db.execute(
        select(
            PedidoLinea.producto_id,
            func.max(PedidoLinea.nombre_producto).label("nombre"),
            unidades,
            func.sum(PedidoLinea.cantidad * PedidoLinea.precio_unitario_centimos).label("ingresos_centimos"),
        )
        .join(Pedido)
        .where(Pedido.estado.in_(ESTADOS_VENTA))
        .group_by(PedidoLinea.producto_id)
        .order_by(unidades.desc())
        .limit(5)
    ).mappings().all()

    stock_bajo = db.scalars(
        select(Producto)
        .options(selectinload(Producto.categoria))
        .where(Producto.activo.is_(True), Producto.stock <= settings.umbral_stock_bajo)
        .order_by(Producto.stock, Producto.nombre)
    ).all()

    # Ventas por día de la última semana (los días sin ventas aparecen con 0)
    hoy = ahora_utc().date()
    desde = hoy - timedelta(days=DIAS_GRAFICO - 1)
    dia = func.date(Pedido.creado_en)
    filas = db.execute(
        select(dia, func.count(), func.sum(Pedido.total_centimos))
        .where(Pedido.estado.in_(ESTADOS_VENTA), dia >= desde.isoformat())
        .group_by(dia)
    ).all()
    por_dia = {str(fecha): (n, total) for fecha, n, total in filas}
    ventas_dias = []
    for i in range(DIAS_GRAFICO):
        fecha = (desde + timedelta(days=i)).isoformat()
        n, total = por_dia.get(fecha, (0, 0))
        ventas_dias.append({"fecha": fecha, "pedidos": n, "total_centimos": total or 0})

    return {
        "ventas_totales_centimos": ventas_totales,
        "pedidos_por_estado": por_estado,
        "num_clientes": num_clientes,
        "num_productos_activos": num_activos,
        "mas_vendidos": [dict(f) for f in mas_vendidos],
        "stock_bajo": list(stock_bajo),
        "ventas_ultimos_dias": ventas_dias,
    }
