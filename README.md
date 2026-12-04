# Proyectos de práctica: Python, FastAPI y n8n

Tres proyectos que van de menos a más complejidad. Los dos últimos están conectados entre sí.

| Proyecto | Qué es | Tecnologías |
|---|---|---|
| [**gestor-tareas**](gestor-tareas) | API REST de tareas y categorías, con filtros, búsqueda, paginación y estadísticas, más una página web para usarla. | Python, FastAPI, SQLAlchemy 2.0, SQLite, Pydantic, pytest, JavaScript |
| [**tienda-online**](tienda-online) | Tienda completa: cuentas de usuario con roles, catálogo, carrito, pedidos con control de stock, pago simulado, panel de administración y webhooks. | FastAPI, SQLAlchemy, **Alembic**, **JWT**, bcrypt, pydantic-settings, pytest (29 tests), JavaScript sin frameworks |
| [**automatizaciones-n8n**](automatizaciones-n8n) | Tres flujos de n8n integrados con la tienda: registro de ventas por webhook, informe diario programado e importación de productos desde CSV con validación. | **n8n**, webhooks, API REST con JWT, JavaScript |

```
 ┌──────────────────┐   webhook (pedido.pagado)     ┌───────────────────────┐
 │   tienda-online  │ ────────────────────────────▶ │  automatizaciones-n8n │
 │  FastAPI + JWT   │ ◀──────────────────────────── │   3 flujos de n8n     │
 └──────────────────┘   API REST (login, stats,     └───────────────────────┘
                        alta de productos)
```

## Aspectos destacados

- **Arquitectura por capas** (rutas → servicios → modelos) y errores de dominio traducidos a HTTP en un único sitio.
- **Integridad de datos**: el pedido se crea en una transacción y el stock se descuenta de forma atómica (`UPDATE … WHERE stock >= n`), para no vender nunca de más.
- **Máquina de estados** de pedidos, con devolución de stock al cancelar.
- **Seguridad**: contraseñas con bcrypt, tokens JWT, roles, 404 en recursos ajenos y webhooks con clave secreta.
- **Migraciones** con Alembic y **configuración** con `.env`.
- **Tests** con base de datos en memoria e inyección de dependencias.
- **Automatización**: n8n con webhooks, nodos IF y Merge, HTTP Request autenticado, código JavaScript y una importación idempotente.

## Cómo ejecutarlos

Cada carpeta tiene su propio README con las instrucciones. En resumen:

```powershell
# Tienda
cd tienda-online
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m scripts.datos_ejemplo
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload    # http://127.0.0.1:8000

# n8n (en otra terminal)
cd automatizaciones-n8n
npm install
Copy-Item .env.example .env      # ajusta las rutas
npm run importar
npm start                        # http://localhost:5678
```

En Windows, `Iniciar tienda y n8n.bat` arranca los dos a la vez (una vez instalados).
