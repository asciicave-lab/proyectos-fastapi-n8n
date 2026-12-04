def test_agregar_y_total(client, cliente, crear_producto):
    a = crear_producto(precio_centimos=1250, stock=10)
    b = crear_producto(precio_centimos=500, stock=10)

    client.post("/api/carrito/items", json={"producto_id": a["id"], "cantidad": 2}, headers=cliente)
    client.post("/api/carrito/items", json={"producto_id": a["id"], "cantidad": 1}, headers=cliente)  # se suma
    r = client.post("/api/carrito/items", json={"producto_id": b["id"]}, headers=cliente)

    carrito = r.json()
    assert carrito["num_articulos"] == 4
    assert carrito["total_centimos"] == 3 * 1250 + 500
    assert carrito["se_puede_comprar"] is True


def test_no_se_puede_pasar_del_stock(client, cliente, crear_producto):
    p = crear_producto(stock=2)
    r = client.post("/api/carrito/items", json={"producto_id": p["id"], "cantidad": 3}, headers=cliente)
    assert r.status_code == 409
    assert "Solo hay 2" in r.json()["detail"]


def test_cambiar_y_quitar(client, cliente, crear_producto):
    p = crear_producto(stock=10)
    client.post("/api/carrito/items", json={"producto_id": p["id"]}, headers=cliente)

    r = client.put(f"/api/carrito/items/{p['id']}", json={"cantidad": 5}, headers=cliente)
    assert r.json()["num_articulos"] == 5
    r = client.put(f"/api/carrito/items/{p['id']}", json={"cantidad": 0}, headers=cliente)
    assert r.json()["lineas"] == []
    assert client.delete(f"/api/carrito/items/{p['id']}", headers=cliente).status_code == 404


def test_cada_usuario_tiene_su_carrito(client, cliente, crear_producto):
    from .conftest import registrar
    otro = registrar(client, "luis@test.com", "Luis")
    p = crear_producto()
    client.post("/api/carrito/items", json={"producto_id": p["id"]}, headers=cliente)
    assert client.get("/api/carrito", headers=otro).json()["lineas"] == []


def test_carrito_avisa_si_el_producto_cambia(client, admin, cliente, crear_producto):
    p = crear_producto(stock=5)
    client.post("/api/carrito/items", json={"producto_id": p["id"], "cantidad": 4}, headers=cliente)
    client.patch(f"/api/admin/productos/{p['id']}", json={"stock": 2}, headers=admin)

    carrito = client.get("/api/carrito", headers=cliente).json()
    assert carrito["lineas"][0]["problema"] == "Solo quedan 2 unidades"
    assert carrito["se_puede_comprar"] is False
