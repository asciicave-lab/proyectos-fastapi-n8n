"""Aplica las migraciones de Alembic desde código (al arrancar o desde el script de datos)."""
from alembic import command
from alembic.config import Config

from .config import BASE_DIR


def aplicar_migraciones() -> None:
    cfg = Config(str(BASE_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BASE_DIR / "alembic"))
    cfg.attributes["configurar_logging"] = False  # no tocar los logs del servidor
    command.upgrade(cfg, "head")
