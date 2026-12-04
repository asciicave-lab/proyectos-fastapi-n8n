from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errores import Conflicto, NoAutenticado, Prohibido
from ..models import Rol, Usuario
from ..schemas import UsuarioRegistro
from ..seguridad import cifrar_password, verificar_password


def buscar_por_email(db: Session, email: str) -> Usuario | None:
    return db.scalar(select(Usuario).where(Usuario.email == email.strip().lower()))


def registrar(db: Session, datos: UsuarioRegistro, rol: Rol = Rol.cliente) -> Usuario:
    if buscar_por_email(db, datos.email):
        raise Conflicto("Ya existe una cuenta con ese email")
    usuario = Usuario(
        email=datos.email,
        nombre=datos.nombre.strip(),
        password_hash=cifrar_password(datos.password),
        rol=rol,
    )
    db.add(usuario)
    db.commit()
    db.refresh(usuario)
    return usuario


def autenticar(db: Session, email: str, password: str) -> Usuario:
    usuario = buscar_por_email(db, email)
    # Mismo mensaje si falla el email o la contraseña: no revela qué cuentas existen
    if usuario is None or not verificar_password(password, usuario.password_hash):
        raise NoAutenticado("Email o contraseña incorrectos")
    if not usuario.activo:
        raise Prohibido("Esta cuenta está desactivada")
    return usuario


def crear_si_no_existe(db: Session, email: str, nombre: str, password: str, rol: Rol) -> Usuario:
    existente = buscar_por_email(db, email)
    if existente:
        return existente
    return registrar(db, UsuarioRegistro(email=email, nombre=nombre, password=password), rol=rol)
