"""Contraseñas (bcrypt) y tokens de sesión (JWT)."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


def cifrar_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verificar_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def crear_token(usuario_id: int) -> str:
    expira = datetime.now(timezone.utc) + timedelta(minutes=settings.token_expira_minutos)
    datos = {"sub": str(usuario_id), "exp": expira}
    return jwt.encode(datos, settings.secret_key, algorithm=settings.algoritmo_jwt)


def leer_token(token: str) -> int | None:
    """Devuelve el id del usuario, o None si el token es falso o ha caducado."""
    try:
        datos = jwt.decode(token, settings.secret_key, algorithms=[settings.algoritmo_jwt])
        return int(datos["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
