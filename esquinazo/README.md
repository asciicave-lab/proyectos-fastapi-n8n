# El Esquinazo · Catálogo web con panel de administración

Web de **El Esquinazo** (Chiringuito El Esquinazo, Calle Fray Isidoro de Sevilla, 5 · Sanlúcar de Barrameda, Cádiz). Tiene dos partes:

- **Web pública**: portada con imagen de brasas, la carta por categorías (Barbacoa, Plancha, Tapas frías, Entrantes y Fritos) con precios grandes, precio de tapa y de media ración, alérgenos, foto de la terraza, horario y dirección.
- **Panel de administración privado**: con usuario y contraseña, para gestionar platos, fotos, precios, alérgenos, categorías y los datos del negocio.

> La web arranca con la **carta 2026** (platos, precios y alérgenos copiados de `ESQUINAZO 2026.pdf`). Revisa en el panel que todo esté bien, sobre todo las unidades («ración», «unidad», «tapa»), porque la carta impresa no las indica en todos los platos.
> Algunos platos de Barbacoa y Plancha llevan ilustraciones genéricas dibujadas por código (`scripts/generar-ilustraciones.js`), no son fotos reales: sustitúyelas por fotos vuestras cuando las tengáis. Los platos sin foto se muestran como una fila de carta.

---

## 1. Qué necesitas

- **Windows 10/11** con **PowerShell**.
- **Node.js 22.13 o superior** (se recomienda la versión 24 LTS). Compruébalo con:

```powershell
node -v
```

Si no lo tienes, instálalo desde <https://nodejs.org> (botón «LTS»).

## 2. Instalar (solo la primera vez)

Abre PowerShell en la carpeta del proyecto:

```powershell
cd C:\Users\Chris\Desktop\Trabajo\esquinazo
```

Instala las dependencias:

```powershell
npm install
```

(Opcional) Crea tu archivo de configuración y elige tú la contraseña inicial:

```powershell
Copy-Item .env.example .env
```

```powershell
notepad .env
```

En `ADMIN_PASSWORD=` escribe una contraseña (mínimo 10 caracteres, con letras y números) y guarda. Si lo dejas vacío, la web inventa una contraseña segura la primera vez (ver el punto 4).

## 3. Arrancar la web

```powershell
npm start
```

Verás algo así:

```
El Esquinazo funcionando en  http://127.0.0.1:3100
Panel de administración en  http://127.0.0.1:3100/admin
```

Abre en el navegador:

- Web pública: **<http://localhost:3100>**
- Panel: **<http://localhost:3100/admin>**

Para pararla, pulsa `Ctrl + C` en PowerShell. Los datos no se pierden: la próxima vez que ejecutes `npm start` todo seguirá igual.

> Usa el puerto 3100 porque el 5678 y el 5679 los ocupa n8n. Si quieres otro, cambia `PORT` en `.env`.

## 4. Entrar al panel

- **Usuario**: `admin` (o el que pongas en `ADMIN_USER` en `.env`).
- **Contraseña**:
  - si la escribiste en `ADMIN_PASSWORD` antes del primer arranque, es esa;
  - si no, la web la generó al arrancar por primera vez: aparece en PowerShell y está guardada en `datos\CONTRASEÑA-INICIAL.txt`. Para verla:

```powershell
Get-Content .\datos\CONTRASEÑA-INICIAL.txt
```

Después de entrar, **cámbiala** (punto 5) y borra ese archivo:

```powershell
Remove-Item .\datos\CONTRASEÑA-INICIAL.txt
```

> Por seguridad, después de 5 intentos fallidos con el mismo usuario (o 10 desde el mismo equipo) el acceso se bloquea 15 minutos.

## 5. Cambiar la contraseña

**Desde el panel** (lo normal): menú **Mi cuenta** → escribe la contraseña actual y la nueva dos veces.

**Desde PowerShell** (si la has olvidado): con la web parada o en marcha, ejecuta

```powershell
npm run cambiar-password
```

y escribe la nueva contraseña dos veces (no se ve mientras escribes). Se cierran todas las sesiones abiertas.

> Cambiar `ADMIN_PASSWORD` en `.env` **no** cambia la contraseña de un usuario que ya existe: solo se usa la primera vez.

## 6. Cómo se usa el panel

| Sección | Qué puedes hacer |
|---|---|
| **Resumen** | Contadores de productos (total, visibles, desactivados) y categorías, últimos cambios y acceso rápido a «Añadir producto». |
| **Productos** | Listado con foto y precio, buscador y filtros por categoría y estado. Cambia el precio escribiendo en la casilla y pulsando Enter; muestra u oculta un plato con el interruptor «Visible» (por ejemplo, si un día no hay); **Editar** o **Eliminar** (🗑). |
| **Añadir / editar producto** | Nombre, categoría, precio y unidad (ración, tapa, unidad…), **segundo precio opcional** (por ejemplo la ½ ración), descripción, **alérgenos** (los 14 obligatorios), visible sí/no y foto (haz clic o arrastra el archivo). A la derecha ves cómo quedará en la web. |
| **Categorías** | Crear, renombrar, eliminar (solo si está vacía) y cambiar el orden con las flechas ▲ ▼. |
| **Datos del negocio** | Nombre, subtítulo, título y texto de portada, texto de presentación, nota de la carta (platos del día, pan y picos, IVA), dirección, teléfono, Facebook, Instagram, horario de invierno/verano, aviso del horario, imagen principal, logo y foto del local (la terraza). |
| **Mi cuenta** | Cambiar la contraseña y la **copia de seguridad**: «Descargar copia» guarda un archivo con la carta y los datos del negocio; «Restaurar una copia…» los deja como estaban (por ejemplo, si se borra un plato sin querer). Las fotos no van en el archivo. |

### Fotos de productos

- Formatos: **JPG, PNG o WebP**, hasta 8 MB.
- Lo ideal es un **PNG con fondo transparente** (el producto recortado): se ve «flotando» sobre la tarjeta, como en la demo. La transparencia se respeta, no se añade fondo blanco.
- Las fotos **JPG** (con fondo) también funcionan: se recortan para llenar la parte de arriba de la tarjeta.
- Al subirla, la web la **optimiza** automáticamente (la reduce, la convierte a WebP y le quita los datos ocultos como la ubicación GPS).
- Para recortar fotos gratis puedes usar, por ejemplo, el botón «Quitar fondo» de Paint en Windows 11, y guardar como PNG.

## 7. Dónde se guardan los datos

| Carpeta / archivo | Contenido |
|---|---|
| `datos\` | Los datos en archivos JSON: `catalogo.json` (platos y categorías), `ajustes.json` (datos del negocio), `usuarios.json` (usuario y contraseña cifrada) y las sesiones abiertas. |
| `uploads\` | Imágenes subidas desde el panel (ya optimizadas). |
| `.env` | Tu configuración (contraseña inicial, puerto…). |

Estas tres cosas **no se suben a GitHub** (están en `.gitignore`).

> Estos son los datos **de tu PC**. La web publicada en Netlify tiene los suyos propios (en Netlify Blobs): lo que cambies en un panel no aparece en el otro. Ver [DESPLIEGUE.md](DESPLIEGUE.md).
>
> Si venías de la versión anterior (con `datos\esquinazo.db`), al arrancar se convierte sola al nuevo formato y la base antigua se queda como `esquinazo.db.migrada` por si acaso. Cuando compruebes que todo está bien, puedes borrarla.

**Copia de seguridad**: para la web y copia las carpetas `datos` y `uploads` a otro sitio, por ejemplo:

```powershell
Compress-Archive -Path .\datos, .\uploads -DestinationPath "$HOME\Desktop\copia-esquinazo.zip" -Force
```

**Volver a la carta inicial** (borra platos, categorías y textos y carga otra vez la carta 2026; no toca la contraseña):

```powershell
npm run reiniciar-demo
```

## 8. Arquitectura

```
esquinazo/
├── server.js               Arranque en tu PC (npm start)
├── netlify.toml            Configuración de Netlify
├── netlify/functions/      La función de Netlify (ejecuta la misma aplicación)
├── src/
│   ├── app.js              Aplicación Express: cabeceras de seguridad, rutas y errores
│   ├── config.js           Lee las variables de .env
│   ├── store.js            Almacenamiento: archivos en tu PC, Netlify Blobs en Netlify
│   ├── catalog.js          Platos y categorías
│   ├── migrate-sqlite.js   Convierte los datos de la versión anterior (SQLite)
│   ├── auth.js             Contraseñas bcrypt, sesiones, CSRF y bloqueo de intentos
│   ├── images.js           Subida (multer) y optimización (sharp)
│   ├── validate.js         Validación de formularios en el servidor
│   ├── settings.js         Datos generales del negocio y sus valores por defecto
│   ├── seed.js             Carta inicial
│   ├── bootstrap.js        Crea el usuario administrador la primera vez
│   └── routes/             API pública (/api/catalogo) y privada (/api/admin/...)
├── public/                 Web pública (HTML, CSS y JavaScript sin frameworks)
├── admin/                  Panel (login.html, index.html y assets/)
├── demo-imagenes/          Ilustraciones PNG (generadas por código) y foto de la terraza
└── scripts/                cambiar-password, reiniciar-demo, generar-ilustraciones, build-netlify
```

- **Backend**: Node.js + Express 5.
- **Datos**: documentos JSON. En tu PC son archivos de la carpeta `datos`; en Netlify, Netlify Blobs. Cada cambio comprueba que nadie haya modificado los datos a la vez (si pasa, se reintenta), así no se pierde nada.
- **Imágenes**: `sharp` (comprueba que son imágenes reales, las reduce y las pasa a WebP conservando la transparencia).
- **Frontend**: HTML, CSS y JavaScript sin frameworks. Tipografías Anton, Oswald y Barlow servidas desde el propio servidor.

### Seguridad

- Contraseñas con **bcrypt** (coste 12). Nunca se guardan en claro ni están escritas en el código.
- Sesiones guardadas en el servidor; en la cookie solo va un token aleatorio (`HttpOnly`, `SameSite=Strict`, `Secure` en producción).
- **CSRF**: token por sesión obligatorio en todas las peticiones que modifican datos, y comprobación del origen.
- **Inyección**: no hay base de datos SQL; los datos se validan y se guardan como JSON, y las claves de almacenamiento solo admiten letras, números y guiones.
- **XSS**: los textos se insertan con `textContent`, nunca como HTML, y hay una Content-Security-Policy estricta (sin scripts externos ni en línea).
- **Subida de archivos**: solo JPG/PNG/WebP, tamaño máximo, comprobación del contenido real y re-codificación (un archivo malicioso renombrado a `.png` se rechaza). Los SVG no se admiten.
- **Fuerza bruta**: bloqueo temporal tras varios intentos fallidos (guardado, para que funcione también en Netlify).
- Rutas `/admin` y `/api/admin/*` protegidas: sin sesión, redirigen al login o responden 401.

### Google y vista previa al compartir

La página principal lleva la ficha del restaurante para Google (datos estructurados `Restaurant`: dirección, teléfono, que no se hacen reservas, enlace a la carta), la vista previa con foto para WhatsApp y redes (`public/img/compartir.jpg`, 1200×630), y `sitemap.xml`. Las direcciones se completan solas con la dirección pública de la web (en Netlify, la variable `SITE_URL` o el dominio principal).

Para regenerar la imagen de vista previa tras cambiar `scripts/imagen-compartir.html`: `npm run imagen-compartir` (usa Microsoft Edge).

### Pruebas automáticas

```powershell
npm test
```

Arranca la web con datos temporales y una contraseña aleatoria (no toca tus datos) y comprueba 147 casos en los dos modos de almacenamiento, archivos y Netlify Blobs: carta pública, login, CSRF, productos, fotos, copia de seguridad, seguridad, cambios simultáneos… GitHub las ejecuta solas en cada `git push` (`.github/workflows/esquinazo.yml`).

## 9. Publicarla en internet

La forma prevista es **Netlify** (gratis, con tu dominio y publicación automática con cada `git push`): sigue la guía paso a paso de **[DESPLIEGUE.md](DESPLIEGUE.md)**.

Alternativa: un servidor propio (VPS).

1. Copia el proyecto (sin `node_modules`, `datos` ni `uploads`) a un servidor con Node.js 22.13+ y ejecuta `npm install --omit=dev`.
2. Crea el `.env` con `NODE_ENV=production`, `COOKIE_SECURE=true`, `HOST=127.0.0.1`, `PORT=3100`, `TRUST_PROXY=1` y una `ADMIN_PASSWORD` segura.
3. Pon delante un proxy con HTTPS (Caddy o nginx) que reenvíe a `http://127.0.0.1:3100`.
4. Mantén la web encendida con un gestor de procesos (por ejemplo `pm2 start server.js --name esquinazo`).
5. Haz copias de seguridad periódicas de `datos/` y `uploads/`.

## 10. Problemas frecuentes

- **«EADDRINUSE»**: el puerto 3100 está ocupado (quizá la web ya está abierta en otra ventana). Ciérrala o cambia `PORT` en `.env`.
- **«node no se reconoce como un comando»**: instala Node.js y abre una ventana nueva de PowerShell.
- **No recuerdo la contraseña**: `npm run cambiar-password`.
- **«Demasiados intentos fallidos»**: espera 15 minutos, o reinicia la web (`Ctrl + C` y `npm start`).
- **Quiero regenerar las ilustraciones**: `npm run ilustraciones` (después, `npm run reiniciar-demo`).
- **El teléfono no sale en la web**: aún no está puesto. Añádelo en **Datos del negocio → Teléfono** y aparecerá el botón «Llamar».
