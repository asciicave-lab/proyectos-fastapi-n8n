from datetime import date, timedelta


def crear(client, **datos):
    datos.setdefault("titulo", "Tarea de prueba")
    r = client.post("/tareas", json=datos)
    assert r.status_code == 201, r.text
    return r.json()


def test_crear_tarea_con_valores_por_defecto(client):
    t = crear(client, titulo="Comprar pan")
    assert t["titulo"] == "Comprar pan"
    assert t["prioridad"] == "media"
    assert t["completada"] is False


def test_titulo_vacio_devuelve_422(client):
    assert client.post("/tareas", json={"titulo": ""}).status_code == 422


def test_categoria_inexistente_devuelve_404(client):
    r = client.post("/tareas", json={"titulo": "X", "categoria_id": 999})
    assert r.status_code == 404


def test_obtener_tarea_inexistente_devuelve_404(client):
    assert client.get("/tareas/123").status_code == 404


def test_actualizar_parcialmente(client):
    t = crear(client, titulo="Original", descripcion="desc")
    r = client.patch(f"/tareas/{t['id']}", json={"prioridad": "alta"})
    assert r.status_code == 200
    assert r.json()["prioridad"] == "alta"
    assert r.json()["titulo"] == "Original"       # no se envió -> no cambia
    assert r.json()["descripcion"] == "desc"


def test_completar_y_borrar(client):
    t = crear(client)
    assert client.post(f"/tareas/{t['id']}/completar").json()["completada"] is True
    assert client.delete(f"/tareas/{t['id']}").status_code == 204
    assert client.get(f"/tareas/{t['id']}").status_code == 404


def test_filtros_y_busqueda(client):
    cat = client.post("/categorias", json={"nombre": "Trabajo"}).json()
    crear(client, titulo="Informe mensual", prioridad="alta", categoria_id=cat["id"])
    crear(client, titulo="Regar plantas", prioridad="baja")
    t = crear(client, titulo="Enviar informe", descripcion="al jefe")
    client.post(f"/tareas/{t['id']}/completar")

    assert client.get("/tareas", params={"buscar": "informe"}).json()["total"] == 2
    assert client.get("/tareas", params={"prioridad": "alta"}).json()["total"] == 1
    assert client.get("/tareas", params={"completada": True}).json()["total"] == 1
    assert client.get("/tareas", params={"categoria_id": cat["id"]}).json()["total"] == 1


def test_paginacion(client):
    for i in range(25):
        crear(client, titulo=f"Tarea {i}")
    r = client.get("/tareas", params={"pagina": 2, "por_pagina": 10}).json()
    assert r["total"] == 25
    assert len(r["items"]) == 10
    r = client.get("/tareas", params={"pagina": 3, "por_pagina": 10}).json()
    assert len(r["items"]) == 5


def test_orden_por_prioridad_es_logico(client):
    for p in ["media", "alta", "baja"]:
        crear(client, titulo=p, prioridad=p)
    items = client.get("/tareas", params={"orden": "-prioridad"}).json()["items"]
    assert [i["prioridad"] for i in items] == ["alta", "media", "baja"]


def test_orden_invalido_devuelve_422(client):
    assert client.get("/tareas", params={"orden": "hackeo"}).status_code == 422


def test_vencidas_y_estadisticas(client):
    ayer = (date.today() - timedelta(days=1)).isoformat()
    manana = (date.today() + timedelta(days=1)).isoformat()
    crear(client, titulo="Vencida", fecha_limite=ayer, prioridad="alta")
    crear(client, titulo="A tiempo", fecha_limite=manana)
    hecha = crear(client, titulo="Hecha", fecha_limite=ayer)
    client.post(f"/tareas/{hecha['id']}/completar")

    vencidas = client.get("/tareas", params={"vencidas": True}).json()
    assert [t["titulo"] for t in vencidas["items"]] == ["Vencida"]

    est = client.get("/tareas/estadisticas").json()
    assert est == {
        "total": 3,
        "completadas": 1,
        "pendientes": 2,
        "vencidas": 1,
        "por_prioridad": {"baja": 0, "media": 2, "alta": 1},
        "porcentaje_completado": 33.3,
    }
