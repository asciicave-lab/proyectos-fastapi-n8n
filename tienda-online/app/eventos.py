"""Avisa a sistemas externos (n8n, Make, Zapier…) de lo que pasa en la tienda.

Se envía un POST con JSON a WEBHOOK_URL:
    {"evento": "pedido.pagado", "fecha": "...", "datos": {...pedido...}}
Los routers lo lanzan como tarea en segundo plano: el cliente no espera
a que n8n responda, y si n8n está apagado la compra no falla.
"""
import logging
from datetime import timezone

import httpx

from .config import settings
from .database import ahora_utc
from .models import Pedido
from .schemas import PedidoAdminLeer

log = logging.getLogger("tienda.eventos")


def datos_pedido(pedido: Pedido) -> dict:
    """Copia del pedido en JSON (se hace mientras la sesión de BD sigue abierta)."""
    return PedidoAdminLeer.model_validate(pedido).model_dump(mode="json")


def enviar(evento: str, datos: dict) -> None:
    if not settings.webhook_url:
        return
    cuerpo = {
        "evento": evento,
        "fecha": ahora_utc().replace(tzinfo=timezone.utc).isoformat(),
        "datos": datos,
    }
    try:
        respuesta = httpx.post(
            settings.webhook_url,
            json=cuerpo,
            headers={"X-Tienda-Secreto": settings.webhook_secreto},
            timeout=5,
        )
        respuesta.raise_for_status()
    except httpx.HTTPError as error:
        log.warning("No se pudo enviar el evento %s: %s", evento, error)
