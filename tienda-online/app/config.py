"""Configuración leída de variables de entorno o del archivo .env."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # carpeta tienda-online


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    nombre_tienda: str = "Tienda Online"
    database_url: str = f"sqlite:///{(BASE_DIR / 'tienda.db').as_posix()}"

    # Seguridad (JWT)
    secret_key: str = "cambia-esta-clave-en-el-archivo-env"
    algoritmo_jwt: str = "HS256"
    token_expira_minutos: int = 60 * 24

    # Aplica las migraciones de Alembic al arrancar el servidor
    migrar_al_arrancar: bool = True

    # Por debajo de esta cantidad, el panel avisa de stock bajo
    umbral_stock_bajo: int = 5

    # Webhook: URL a la que se avisa de cada evento (p. ej. un flujo de n8n).
    # Vacía = no se envía nada. El secreto viaja en la cabecera X-Tienda-Secreto.
    webhook_url: str | None = None
    webhook_secreto: str = ""

    # Administrador que crea el script de datos de ejemplo
    admin_email: str = "admin@tienda.local"
    admin_password: str = "admin1234"


settings = Settings()
