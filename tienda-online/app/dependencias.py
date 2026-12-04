"""Dependencias de FastAPI: sesión de BD y usuario que hace la petición."""
from typing import Annotated

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .database import get_db
from .errores import NoAutenticado, Prohibido
from .models import Rol, Usuario
from .seguridad import leer_token

# auto_error=False: así el mensaje de error lo damos nosotros, en español
esquema_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

DB = Annotated[Session, Depends(get_db)]


def usuario_actual(db: DB, token: Annotated[str | None, Depends(esquema_oauth2)]) -> Usuario:
    if not token:
        raise NoAutenticado("Necesitas iniciar sesión")
    usuario_id = leer_token(token)
    usuario = db.get(Usuario, usuario_id) if usuario_id is not None else None
    if usuario is None or not usuario.activo:
        raise NoAutenticado("La sesión no es válida o ha caducado")
    return usuario


UsuarioActual = Annotated[Usuario, Depends(usuario_actual)]


def admin_actual(usuario: UsuarioActual) -> Usuario:
    if usuario.rol != Rol.admin:
        raise Prohibido("Solo los administradores pueden hacer esto")
    return usuario


AdminActual = Annotated[Usuario, Depends(admin_actual)]
