from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm

from .. import schemas
from ..dependencias import DB, UsuarioActual
from ..seguridad import crear_token
from ..servicios import usuarios

router = APIRouter(prefix="/auth", tags=["Cuenta"])


def _token(usuario) -> dict:
    return {"access_token": crear_token(usuario.id), "token_type": "bearer", "usuario": usuario}


@router.post("/registro", response_model=schemas.Token, status_code=status.HTTP_201_CREATED)
def registro(datos: schemas.UsuarioRegistro, db: DB):
    """Crea una cuenta de cliente y deja la sesión iniciada."""
    return _token(usuarios.registrar(db, datos))


@router.post("/login", response_model=schemas.Token)
def login(formulario: Annotated[OAuth2PasswordRequestForm, Depends()], db: DB):
    """Inicia sesión. En `username` va el email (formato estándar OAuth2)."""
    return _token(usuarios.autenticar(db, formulario.username, formulario.password))


@router.get("/yo", response_model=schemas.UsuarioLeer)
def yo(usuario: UsuarioActual):
    return usuario
