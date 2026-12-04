from .conftest import entrar, registrar


def test_registro_inicia_sesion(client):
    r = client.post("/api/auth/registro", json={"email": "Ana@Test.com", "nombre": "Ana", "password": "secreto123"})
    assert r.status_code == 201
    datos = r.json()
    assert datos["usuario"]["email"] == "ana@test.com"  # se guarda en minúsculas
    assert datos["usuario"]["rol"] == "cliente"
    assert "password" not in str(datos["usuario"])

    yo = client.get("/api/auth/yo", headers={"Authorization": f"Bearer {datos['access_token']}"})
    assert yo.json()["nombre"] == "Ana"


def test_email_repetido(client):
    registrar(client)
    r = client.post("/api/auth/registro", json={"email": "ana@test.com", "nombre": "Otra", "password": "secreto123"})
    assert r.status_code == 409


def test_datos_no_validos(client):
    assert client.post("/api/auth/registro", json={"email": "no-es-email", "nombre": "Ana", "password": "secreto123"}).status_code == 422
    assert client.post("/api/auth/registro", json={"email": "a@b.com", "nombre": "Ana", "password": "corta"}).status_code == 422


def test_login(client):
    registrar(client)
    assert entrar(client, "ana@test.com", "secreto123")
    r = client.post("/api/auth/login", data={"username": "ana@test.com", "password": "mala"})
    assert r.status_code == 401
    assert r.json()["detail"] == "Email o contraseña incorrectos"


def test_rutas_protegidas(client):
    assert client.get("/api/auth/yo").status_code == 401
    assert client.get("/api/carrito").status_code == 401
    assert client.get("/api/auth/yo", headers={"Authorization": "Bearer token-falso"}).status_code == 401


def test_cliente_no_entra_en_admin(client, cliente):
    assert client.get("/api/admin/estadisticas", headers=cliente).status_code == 403
    r = client.post("/api/admin/productos", json={"nombre": "X", "precio_centimos": 100}, headers=cliente)
    assert r.status_code == 403
