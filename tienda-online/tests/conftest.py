"""Fixtures: cada test usa una base de datos en memoria nueva."""
import os

# Antes de importar la app: no migrar ni tocar el archivo tienda.db
os.environ["MIGRAR_AL_ARRANCAR"] = "false"
os.environ["DATABASE_URL"] = "sqlite://"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.database import Base, crear_engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Rol  # noqa: E402
from app.servicios.usuarios import crear_si_no_existe  # noqa: E402


@pytest.fixture
def sesiones():
    engine = crear_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


@pytest.fixture
def client(sesiones):
    def _get_db():
        with sesiones() as db:
            yield db

    app.dependency_overrides[get_db] = _get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def entrar(client, email, password) -> dict:
    r = client.post("/api/auth/login", data={"username": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def admin(client, sesiones) -> dict:
    with sesiones() as db:
        crear_si_no_existe(db, "admin@test.com", "Admin", "admin1234", Rol.admin)
    return entrar(client, "admin@test.com", "admin1234")


def registrar(client, email="ana@test.com", nombre="Ana") -> dict:
    r = client.post("/api/auth/registro", json={"email": email, "nombre": nombre, "password": "secreto123"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def cliente(client) -> dict:
    return registrar(client)


@pytest.fixture
def crear_producto(client, admin):
    def _crear(**datos):
        datos = {"nombre": "Producto", "precio_centimos": 1000, "stock": 10, **datos}
        r = client.post("/api/admin/productos", json=datos, headers=admin)
        assert r.status_code == 201, r.text
        return r.json()
    return _crear
