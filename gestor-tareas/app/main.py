"""Punto de entrada de la API. Ejecutar con:  uvicorn app.main:app --reload"""
from contextlib import asynccontextmanager

from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .crud import Conflicto, NoEncontrado
from .database import Base, engine
from .routers import categorias, tareas

CARPETA_STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)  # crea las tablas si no existen
    yield


app = FastAPI(
    title="API de Tareas",
    description="API REST para gestionar tareas y categorías (FastAPI + SQLAlchemy + SQLite).",
    version=__version__,
    lifespan=lifespan,
)


# Las excepciones de la capa de datos se traducen a respuestas HTTP en un único lugar
@app.exception_handler(NoEncontrado)
async def _no_encontrado(_: Request, exc: NoEncontrado):
    return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content={"detail": str(exc)})


@app.exception_handler(Conflicto)
async def _conflicto(_: Request, exc: Conflicto):
    return JSONResponse(status_code=status.HTTP_409_CONFLICT, content={"detail": str(exc)})


app.include_router(categorias.router)
app.include_router(tareas.router)


app.mount("/static", StaticFiles(directory=CARPETA_STATIC), name="static")


@app.get("/", include_in_schema=False)
def pagina_web():
    """La página web para usar la aplicación."""
    return FileResponse(CARPETA_STATIC / "index.html")


@app.get("/estado", tags=["Estado"])
def estado():
    return {"mensaje": "API de Tareas funcionando", "docs": "/docs", "version": __version__}
