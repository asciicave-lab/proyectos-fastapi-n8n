# API de Tareas

API REST para gestionar tareas y categorías, hecha con **FastAPI**, **SQLAlchemy 2.0** y **SQLite**.

## Estructura

```
app/
  main.py          # crea la app, registra routers y manejadores de errores
  database.py      # conexión a SQLite y dependencia get_db
  models.py        # tablas (Categoria, Tarea) con SQLAlchemy
  schemas.py       # validación de entrada/salida con Pydantic
  crud.py          # lógica de acceso a datos
  routers/
    categorias.py  # endpoints /categorias
    tareas.py      # endpoints /tareas
tests/             # tests con pytest (BD en memoria)
```

## Puesta en marcha (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

- **http://127.0.0.1:8000** → la página web para usar la aplicación (código en `app/static/`).
- **http://127.0.0.1:8000/docs** → documentación técnica de la API, para programadores.

## Tests

```powershell
pytest
```

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/categorias` | Listar categorías |
| POST | `/categorias` | Crear categoría (409 si el nombre ya existe) |
| GET | `/categorias/{id}` | Ver una categoría |
| DELETE | `/categorias/{id}` | Borrar categoría (sus tareas quedan sin categoría) |
| GET | `/tareas` | Listar con filtros, búsqueda, orden y paginación |
| POST | `/tareas` | Crear tarea |
| GET | `/tareas/{id}` | Ver una tarea |
| PATCH | `/tareas/{id}` | Actualizar solo los campos enviados |
| POST | `/tareas/{id}/completar` | Marcar como completada |
| DELETE | `/tareas/{id}` | Borrar tarea |
| GET | `/tareas/estadisticas` | Totales, vencidas, reparto por prioridad |

Parámetros de `GET /tareas`: `completada`, `prioridad` (baja/media/alta), `categoria_id`,
`buscar`, `vencidas`, `orden` (p. ej. `-prioridad`, `fecha_limite`), `pagina`, `por_pagina`.

## Configuración

La variable de entorno `DATABASE_URL` cambia la base de datos (por defecto `sqlite:///./tareas.db`).
