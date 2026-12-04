# Automatizaciones con n8n para la tienda online

Tres flujos de **n8n** conectados a la [tienda online](../tienda-online) por **webhooks** y por su **API REST con JWT**.

| Flujo | Disparador | Qué hace |
|---|---|---|
| **1 · Registrar ventas** | Webhook (la tienda avisa) | Comprueba la clave secreta (si no coincide, responde 401). Si el evento es `pedido.pagado`, añade una línea a `ventas.csv`. Si el pedido es de 100 € o más, escribe además un aviso en `avisos.txt`. |
| **2 · Informe diario** | Cada día a las 9:00, o a mano | Inicia sesión como administrador, pide las estadísticas y genera un informe en Markdown con ventas, pedidos por enviar, lo más vendido y el stock bajo. |
| **3 · Importar productos** | A mano | Lee `entradas/productos-nuevos.csv`, valida cada fila (precio, stock, categoría, nombres repetidos) y crea los productos válidos en la API. Guarda un resumen con lo creado y lo rechazado, con el motivo. |

## Cómo arrancarlo

Hacen falta **dos ventanas de PowerShell**.

**1. La tienda**, en la carpeta `tienda-online`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

**2. n8n**, en esta carpeta (`automatizaciones-n8n`):

```powershell
npm start
```

Abre **http://localhost:5678**. La primera vez n8n pide crear una cuenta de propietario: es solo local, en tu ordenador.

- **Flujo 1:** ya está publicado (activo). Compra y paga algo en la tienda y mira `archivos/salidas/ventas.csv`.
- **Flujos 2 y 3:** ábrelos y pulsa **Execute workflow**. El 2 también se ejecuta solo cada día a las 9:00 si lo publicas.

Los resultados se guardan en `archivos/salidas/`:

```
archivos/
  entradas/productos-nuevos.csv   ← CSV que importa el flujo 3 (tiene una fila con error a propósito)
  salidas/ventas.csv              ← flujo 1 (se abre en Excel)
  salidas/avisos.txt              ← flujo 1, pedidos grandes
  salidas/informes/informe-AAAA-MM-DD.md   ← flujo 2
  salidas/importacion-*.txt       ← flujo 3
```

## Cómo están conectados

```
Tienda (FastAPI)                                   n8n
────────────────                                   ───
pagar pedido ──POST /webhook/tienda-eventos──▶  Flujo 1
             cabecera X-Tienda-Secreto              (valida la clave → CSV / aviso)

            ◀──POST /api/auth/login (JWT)──────  Flujos 2 y 3
            ◀──GET  /api/admin/estadisticas────  Flujo 2
            ◀──POST /api/admin/productos───────  Flujo 3
```

- La tienda envía los eventos `pedido.creado`, `pedido.pagado`, `pedido.enviado`, `pedido.entregado` y `pedido.cancelado` en segundo plano: si n8n está apagado, la compra no falla. Está en `tienda-online/app/eventos.py`.
- La clave secreta es la misma en `tienda-online/.env` (`WEBHOOK_SECRETO`) y en `.env` de esta carpeta (`TIENDA_WEBHOOK_SECRETO`).
- Las credenciales de la tienda y las rutas están en `.env`. Los flujos las leen con `{{ $env.VARIABLE }}`, así que no hay contraseñas dentro de los flujos.
- `N8N_RESTRICT_FILE_ACCESS_TO` limita a n8n a leer y escribir solo dentro de `archivos/`.

## Técnicas de n8n que se usan

- Disparadores **Webhook**, **Schedule** y **Manual**.
- **IF** para ramificar (clave correcta, tipo de evento, pedido grande, fila válida).
- **HTTP Request**: login con formulario, token Bearer, cuerpo JSON y `neverError` para recoger también los errores de la API.
- **Execute once** para hacer el login una sola vez aunque haya muchas filas.
- **Code** (JavaScript): formatear el CSV, redactar el informe, validar datos y usar `$('Nodo').item` para emparejar cada respuesta con su fila.
- **Merge** para juntar las dos ramas (aceptadas y rechazadas).
- **Extract from File** / **Convert to File** / **Read/Write Files** para leer el CSV y escribir los archivos.
- Importación idempotente: si lo ejecutas dos veces, no duplica productos.

## Guardar cambios hechos en el editor

Si modificas los flujos en n8n y quieres guardarlos en `flujos/`:

```powershell
npm run exportar
```

Y para cargar en n8n los archivos de `flujos/`, por ejemplo en otro ordenador:

```powershell
npm run importar
```

## Avisos

- n8n tiene su propio puerto interno en el **5679**: no uses ese puerto para nada más.
- Para enviar los avisos por email o Telegram, cambia los nodos "Añadir a avisos.txt" por un nodo **Send Email** o **Telegram** con tus credenciales.
- Al arrancar, n8n avisa de que el paquete de npm de la versión 2.x solo recibe parches de seguridad. Para practicar no afecta; en un servidor real se usaría la imagen oficial de Docker.
