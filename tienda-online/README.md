# Tienda online

Tienda completa hecha con **FastAPI**, **SQLAlchemy 2.0**, **Alembic**, **JWT** y una página web en JavaScript sin frameworks.

- Catálogo con categorías, búsqueda, filtros por precio y stock, orden y paginación.
- Cuentas de usuario (registro e inicio de sesión) con roles **cliente** y **administrador**.
- Carrito que comprueba el stock en todo momento.
- Pedidos con **pago simulado** y estados: pendiente → pagado → enviado → entregado (o cancelado).
- Panel de administración: estadísticas, productos, pedidos y categorías.

## Puesta en marcha (PowerShell, dentro de `tienda-online`)

La primera vez:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env        # y cambia SECRET_KEY
.\.venv\Scripts\python.exe -m scripts.datos_ejemplo
```

Cada vez que quieras usarla:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

- Tienda: http://127.0.0.1:8000
- Documentación de la API: http://127.0.0.1:8000/docs

Cuentas de prueba (las crea `scripts.datos_ejemplo`):

| Rol | Email | Contraseña |
|---|---|---|
| Administrador | admin@tienda.local | admin1234 |
| Cliente | cliente@tienda.local | cliente1234 |

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest
```

## Estructura

```
app/
  main.py            crea la app, registra rutas y traduce errores a HTTP
  config.py          configuración (lee .env)
  database.py        conexión y sesión de SQLAlchemy
  models.py          tablas: usuarios, categorías, productos, carrito, pedidos, líneas
  schemas.py         validación de entrada y salida (Pydantic)
  seguridad.py       contraseñas con bcrypt y tokens JWT
  dependencias.py    "quién hace la petición" (usuario / administrador)
  errores.py         errores de la tienda (404, 409, 403…)
  migraciones.py     aplica Alembic al arrancar
  servicios/         lógica de negocio (no sabe nada de HTTP)
    usuarios.py  catalogo.py  carrito.py  pedidos.py  estadisticas.py  paginacion.py
  routers/           rutas HTTP (finas: validan y llaman a servicios)
    auth.py  catalogo.py  carrito.py  pedidos.py  admin.py
  static/            página web (index.html, estilos.css, app.js)
alembic/             migraciones de la base de datos
scripts/datos_ejemplo.py
tests/               tests con pytest (BD en memoria)
```

## Decisiones importantes

- **Dinero en céntimos (enteros)**: evita errores de redondeo con decimales.
- **Descuento de stock atómico**: `UPDATE ... SET stock = stock - n WHERE stock >= n`. Si dos personas compran el último artículo a la vez, solo una lo consigue.
- **Pedidos en una transacción**: si falla un producto, se deshace todo (stock y carrito quedan como estaban).
- **Precio congelado**: cada línea de pedido guarda el nombre y el precio del momento de la compra.
- **Productos retirados, no borrados**: los pedidos antiguos los siguen citando.
- **Máquina de estados**: `TRANSICIONES` en `servicios/pedidos.py` decide qué cambios de estado se permiten. Cancelar devuelve el stock.
- **Pedidos ajenos dan 404** (no 403), para no revelar que existen.

## Webhooks (integración con n8n, Make, Zapier…)

Si `WEBHOOK_URL` tiene valor en `.env`, la tienda envía un `POST` con JSON cada vez que un pedido se crea o cambia de estado:

```json
{ "evento": "pedido.pagado", "fecha": "2026-12-04T17:46:34+00:00", "datos": { "id": 2, "total_centimos": 28350, "usuario": {...}, "lineas": [...] } }
```

- Eventos: `pedido.creado`, `pedido.pagado`, `pedido.enviado`, `pedido.entregado` y `pedido.cancelado`.
- La cabecera `X-Tienda-Secreto` lleva el valor de `WEBHOOK_SECRETO`, para que el receptor compruebe que el aviso viene de la tienda.
- Se envía en segundo plano: si el receptor está apagado, solo se registra un aviso y la compra no falla.
- El código está en `app/eventos.py`. Los flujos que lo usan están en la carpeta `automatizaciones-n8n`.

## Cambiar la base de datos

1. Modifica `app/models.py`.
2. Genera la migración: `.\.venv\Scripts\alembic.exe revision --autogenerate -m "describe el cambio"`
3. Revisa el archivo creado en `alembic/versions/`.
4. Arranca el servidor (aplica la migración solo) o ejecuta `.\.venv\Scripts\alembic.exe upgrade head`.
