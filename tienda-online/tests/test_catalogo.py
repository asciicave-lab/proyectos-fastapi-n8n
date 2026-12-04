def test_catalogo_publico_y_filtros(client, admin, crear_producto):
    cat = client.post("/api/admin/categorias", json={"nombre": "Libros"}, headers=admin).json()
    crear_producto(nombre="Libro de Python", precio_centimos=3000, categoria_id=cat["id"])
    crear_producto(nombre="Taza", precio_centimos=800)
    crear_producto(nombre="Lámpara", precio_centimos=4500, stock=0)

    todos = client.get("/api/productos").json()  # sin iniciar sesión
    assert todos["total"] == 3

    def nombres(**params):
        return [p["nombre"] for p in client.get("/api/productos", params=params).json()["items"]]

    assert nombres(buscar="python") == ["Libro de Python"]
    assert nombres(categoria_id=cat["id"]) == ["Libro de Python"]
    assert nombres(precio_min=1000, precio_max=4000) == ["Libro de Python"]
    assert "Lámpara" not in nombres(solo_disponibles=True)
    assert nombres(orden="-precio") == ["Lámpara", "Libro de Python", "Taza"]


def test_paginacion(client, crear_producto):
    for i in range(15):
        crear_producto(nombre=f"Producto {i:02d}")
    pagina2 = client.get("/api/productos", params={"pagina": 2, "por_pagina": 10}).json()
    assert pagina2["total"] == 15
    assert pagina2["paginas"] == 2
    assert len(pagina2["items"]) == 5


def test_producto_desactivado_no_se_ve(client, admin, crear_producto):
    p = crear_producto(nombre="Viejo")
    assert client.delete(f"/api/admin/productos/{p['id']}", headers=admin).status_code == 204
    assert client.get(f"/api/productos/{p['id']}").status_code == 404
    assert client.get("/api/productos").json()["total"] == 0
    # El administrador sí lo ve, y puede reactivarlo
    assert client.get("/api/admin/productos", headers=admin).json()["total"] == 1
    r = client.patch(f"/api/admin/productos/{p['id']}", json={"activo": True}, headers=admin)
    assert r.json()["activo"] is True


def test_validaciones_de_producto(client, admin):
    r = client.post("/api/admin/productos", json={"nombre": "X", "precio_centimos": 0}, headers=admin)
    assert r.status_code == 422
    r = client.post("/api/admin/productos", json={"nombre": "X", "precio_centimos": 100, "stock": -1}, headers=admin)
    assert r.status_code == 422
    r = client.post("/api/admin/productos", json={"nombre": "X", "precio_centimos": 100, "categoria_id": 99}, headers=admin)
    assert r.status_code == 404


def test_categorias(client, admin, crear_producto):
    cat = client.post("/api/admin/categorias", json={"nombre": "Hogar"}, headers=admin).json()
    assert client.post("/api/admin/categorias", json={"nombre": "hogar"}, headers=admin).status_code == 409
    p = crear_producto(categoria_id=cat["id"])

    assert client.delete(f"/api/admin/categorias/{cat['id']}", headers=admin).status_code == 204
    assert client.get(f"/api/productos/{p['id']}").json()["categoria_id"] is None
