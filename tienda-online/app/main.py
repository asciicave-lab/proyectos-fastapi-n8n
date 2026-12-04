"""Punto de entrada. Ejecutar con:  uvicorn app.main:app --reload"""
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .config import settings
from .errores import ErrorTienda, NoAutenticado
from .routers import admin, auth, carrito, catalogo, pedidos

CARPETA_STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.migrar_al_arrancar:
        from .migraciones import aplicar_migraciones
        aplicar_migraciones()
    yield


app = FastAPI(
    title=settings.nombre_tienda,
    description="API de una tienda online: catálogo, carrito, pedidos y administración.",
    version=__version__,
    lifespan=lifespan,
)


@app.exception_handler(ErrorTienda)
async def _error_tienda(_: Request, exc: ErrorTienda):
    cabeceras = {"WWW-Authenticate": "Bearer"} if isinstance(exc, NoAutenticado) else None
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.mensaje}, headers=cabeceras)


for modulo in (auth, catalogo, carrito, pedidos, admin):
    app.include_router(modulo.router, prefix="/api")


@app.get("/api/estado", tags=["Estado"])
def estado():
    return {"tienda": settings.nombre_tienda, "version": __version__, "ok": True}


# ---------- Página web ----------
app.mount("/static", StaticFiles(directory=CARPETA_STATIC), name="static")


@app.get("/", include_in_schema=False)
def pagina_web():
    return FileResponse(CARPETA_STATIC / "index.html")
