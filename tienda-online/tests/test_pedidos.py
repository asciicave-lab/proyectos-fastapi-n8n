from .conftest import registrar

DIRECCION = {"direccion_envio": "Calle Mayor 1, 28001 Madrid"}


def comprar(client, headers, producto, cantidad=1):
    client.post("/api/carrito/items", json={"producto_id": producto["id"], "cantidad": cantidad}, headers=headers)
    r = client.post("/api/pedidos", json=DIRECCION, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def stock(client, producto):
    return client.get(f"/api/productos/{producto['id']}").json()["stock"]


def test_crear_pedido_descuenta_stock_y_vacia_carrito(client, cliente, crear_producto):
    p = crear_producto(nombre="Taza", precio_centimos=800, stock=10)
    pedido = comprar(client, cliente, p, cantidad=3)

    assert pedido["estado"] == "pendiente"
    assert pedido["total_centimos"] == 2400
    assert pedido["lineas"][0]["nombre_producto"] == "Taza"
    assert stock(client, p) == 7
    assert client.get("/api/carrito", headers=cliente).json()["lineas"] == []


def test_carrito_vacio(client, cliente):
    r = client.post("/api/pedidos", json=DIRECCION, headers=cliente)
    assert r.status_code == 400


def test_sin_stock_no_se_crea_nada(client, admin, cliente, crear_producto):
    a = crear_producto(stock=5)
    b = crear_producto(stock=5)
    client.post("/api/carrito/items", json={"producto_id": a["id"], "cantidad": 2}, headers=cliente)
    client.post("/api/carrito/items", json={"producto_id": b["id"], "cantidad": 5}, headers=cliente)
    client.patch(f"/api/admin/productos/{b['id']}", json={"stock": 1}, headers=admin)  # alguien compró antes

    r = client.post("/api/pedidos", json=DIRECCION, headers=cliente)
    assert r.status_code == 409
    # Transacción deshecha: el stock de A no se ha tocado y el carrito sigue igual
    assert stock(client, a) == 5
    assert len(client.get("/api/carrito", headers=cliente).json()["lineas"]) == 2
    assert client.get("/api/pedidos", headers=cliente).json()["total"] == 0


def test_el_precio_queda_congelado(client, admin, cliente, crear_producto):
    p = crear_producto(precio_centimos=1000)
    pedido = comprar(client, cliente, p)
    client.patch(f"/api/admin/productos/{p['id']}", json={"precio_centimos": 9999}, headers=admin)
    r = client.get(f"/api/pedidos/{pedido['id']}", headers=cliente).json()
    assert r["total_centimos"] == 1000


def test_pagar_y_flujo_de_estados(client, admin, cliente, crear_producto):
    pedido = comprar(client, cliente, crear_producto())
    url = f"/api/admin/pedidos/{pedido['id']}/estado"

    # No se puede enviar sin pagar
    assert client.patch(url, json={"estado": "enviado"}, headers=admin).status_code == 409

    pagado = client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente).json()
    assert pagado["estado"] == "pagado"
    assert pagado["pagado_en"] is not None
    assert client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente).status_code == 409

    assert client.patch(url, json={"estado": "enviado"}, headers=admin).json()["estado"] == "enviado"
    assert client.patch(url, json={"estado": "entregado"}, headers=admin).json()["estado"] == "entregado"
    assert client.patch(url, json={"estado": "cancelado"}, headers=admin).status_code == 409


def test_cancelar_devuelve_stock(client, cliente, crear_producto):
    p = crear_producto(stock=10)
    pedido = comprar(client, cliente, p, cantidad=4)
    assert stock(client, p) == 6

    r = client.post(f"/api/pedidos/{pedido['id']}/cancelar", headers=cliente)
    assert r.json()["estado"] == "cancelado"
    assert stock(client, p) == 10
    assert client.post(f"/api/pedidos/{pedido['id']}/cancelar", headers=cliente).status_code == 409


def test_cliente_no_cancela_pedido_pagado_pero_admin_si(client, admin, cliente, crear_producto):
    p = crear_producto(stock=10)
    pedido = comprar(client, cliente, p, cantidad=2)
    client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente)

    assert client.post(f"/api/pedidos/{pedido['id']}/cancelar", headers=cliente).status_code == 409
    r = client.patch(f"/api/admin/pedidos/{pedido['id']}/estado", json={"estado": "cancelado"}, headers=admin)
    assert r.json()["estado"] == "cancelado"
    assert stock(client, p) == 10


def test_no_se_ven_pedidos_ajenos(client, cliente, crear_producto):
    pedido = comprar(client, cliente, crear_producto())
    otro = registrar(client, "luis@test.com", "Luis")
    assert client.get(f"/api/pedidos/{pedido['id']}", headers=otro).status_code == 404
    assert client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=otro).status_code == 404
    assert client.get("/api/pedidos", headers=otro).json()["total"] == 0


def test_admin_lista_y_filtra_pedidos(client, admin, cliente, crear_producto):
    p = crear_producto()
    a = comprar(client, cliente, p)
    comprar(client, cliente, p)
    client.post(f"/api/pedidos/{a['id']}/pagar", headers=cliente)

    todos = client.get("/api/admin/pedidos", headers=admin).json()
    assert todos["total"] == 2
    assert todos["items"][0]["usuario"]["email"] == "ana@test.com"
    pagados = client.get("/api/admin/pedidos", params={"estado": "pagado"}, headers=admin).json()
    assert [x["id"] for x in pagados["items"]] == [a["id"]]
