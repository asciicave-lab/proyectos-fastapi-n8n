def test_crear_y_listar_categorias(client):
    r = client.post("/categorias", json={"nombre": "Trabajo", "color": "#3366FF"})
    assert r.status_code == 201
    assert r.json()["nombre"] == "Trabajo"

    r = client.get("/categorias")
    assert [c["nombre"] for c in r.json()] == ["Trabajo"]


def test_categoria_duplicada_devuelve_409(client):
    client.post("/categorias", json={"nombre": "Casa"})
    r = client.post("/categorias", json={"nombre": "casa"})
    assert r.status_code == 409


def test_color_invalido_devuelve_422(client):
    r = client.post("/categorias", json={"nombre": "X", "color": "rojo"})
    assert r.status_code == 422


def test_borrar_categoria_deja_tareas_sin_categoria(client):
    cat = client.post("/categorias", json={"nombre": "Temporal"}).json()
    tarea = client.post("/tareas", json={"titulo": "T", "categoria_id": cat["id"]}).json()

    assert client.delete(f"/categorias/{cat['id']}").status_code == 204
    r = client.get(f"/tareas/{tarea['id']}")
    assert r.json()["categoria_id"] is None
    assert r.json()["categoria"] is None
