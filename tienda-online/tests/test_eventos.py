import httpx
import pytest

from app import eventos
from app.config import settings

from .test_pedidos import comprar


@pytest.fixture
def enviados(monkeypatch):
    """Sustituye la llamada HTTP real por una lista donde se apuntan los envíos."""
    lista = []

    def post_falso(url, json, headers, timeout):
        lista.append({"url": url, "json": json, "headers": headers})
        return httpx.Response(200, request=httpx.Request("POST", url))

    monkeypatch.setattr(settings, "webhook_url", "http://n8n.test/webhook/tienda")
    monkeypatch.setattr(settings, "webhook_secreto", "clave-de-prueba")
    monkeypatch.setattr(eventos.httpx, "post", post_falso)
    return lista


def test_se_avisa_de_cada_cambio_de_estado(client, admin, cliente, crear_producto, enviados):
    pedido = comprar(client, cliente, crear_producto(nombre="Taza", precio_centimos=800), cantidad=2)
    client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente)
    client.patch(f"/api/admin/pedidos/{pedido['id']}/estado", json={"estado": "enviado"}, headers=admin)

    assert [e["json"]["evento"] for e in enviados] == ["pedido.creado", "pedido.pagado", "pedido.enviado"]
    pagado = enviados[1]
    assert pagado["url"] == "http://n8n.test/webhook/tienda"
    assert pagado["headers"]["X-Tienda-Secreto"] == "clave-de-prueba"
    assert pagado["json"]["datos"]["total_centimos"] == 1600
    assert pagado["json"]["datos"]["usuario"]["email"] == "ana@test.com"
    assert pagado["json"]["datos"]["lineas"][0]["nombre_producto"] == "Taza"


def test_sin_url_no_se_envia_nada(client, cliente, crear_producto, monkeypatch):
    llamadas = []
    monkeypatch.setattr(settings, "webhook_url", None)
    monkeypatch.setattr(eventos.httpx, "post", lambda *a, **k: llamadas.append(1))
    comprar(client, cliente, crear_producto())
    assert llamadas == []


def test_si_n8n_falla_la_compra_sigue_bien(client, cliente, crear_producto, monkeypatch):
    def post_que_falla(*args, **kwargs):
        raise httpx.ConnectError("n8n apagado")

    monkeypatch.setattr(settings, "webhook_url", "http://n8n.test/webhook/tienda")
    monkeypatch.setattr(eventos.httpx, "post", post_que_falla)
    pedido = comprar(client, cliente, crear_producto())
    r = client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente)
    assert r.status_code == 200
    assert r.json()["estado"] == "pagado"
