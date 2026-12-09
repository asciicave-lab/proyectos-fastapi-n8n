# Publicar El Esquinazo en Netlify con tu dominio

Esta guía publica la web en **https://elesquinazosanlucar.es** usando el plan gratuito de Netlify.
Una vez configurado, **cada `git push` a GitHub publica la web sola**.

## Cómo funciona en Netlify

- La página principal, los estilos y las fuentes son archivos normales: Netlify los sirve directamente.
- La API, el panel (`/admin`) y las fotos subidas los atiende una **función de Netlify** (`netlify/functions/app.mjs`), que ejecuta la misma aplicación que en tu PC.
- Los datos (platos, textos, usuario) y las fotos se guardan en **Netlify Blobs**, el almacén de Netlify. No hay que contratar ni configurar nada más.
- **Los datos de Netlify y los de tu PC son independientes.** La primera vez que se abre, la web publicada carga sola la carta 2026 y la foto de la terraza, igual que en tu PC. A partir de ahí, los cambios hechos en el panel publicado solo están en la web publicada.

## Antes de empezar

- El código tiene que estar en GitHub (repositorio `proyectos-fastapi-n8n`, carpeta `esquinazo`).
- Necesitas acceso a la web donde compraste el dominio, para cambiar su DNS.
- Piensa una **contraseña nueva para el panel publicado**: al menos 10 caracteres, con letras y números. No uses la de tu PC.

## Paso 1 · Crear la web en Netlify

1. Entra en <https://app.netlify.com> y crea una cuenta gratuita. Lo más cómodo es entrar con GitHub.
2. Pulsa **Add new project → Import an existing project → GitHub**.
3. Autoriza a Netlify y elige el repositorio **proyectos-fastapi-n8n**.
4. En la configuración, rellena:

   | Campo | Valor |
   |---|---|
   | Branch to deploy | `main` |
   | **Base directory** | `esquinazo` |
   | Build command | (ya viene de `netlify.toml`: `npm run build:netlify`) |
   | Publish directory | (ya viene de `netlify.toml`: `esquinazo/dist`) |

   El **Base directory** es importante: el repositorio tiene más proyectos y la web está en la carpeta `esquinazo`.

5. En **Environment variables** (o *Add environment variables*), añade:

   | Clave | Valor |
   |---|---|
   | `ADMIN_PASSWORD` | tu contraseña nueva para el panel publicado |
   | `ADMIN_USER` | `admin` (opcional; es el valor por defecto) |

   Si te pregunta, marca la contraseña como *secret* (valor oculto).

6. Pulsa **Deploy**. Tarda uno o dos minutos. Al terminar, Netlify te da una dirección del tipo `https://nombre-raro.netlify.app`.
7. Ábrela: la primera visita tarda unos segundos porque carga la carta inicial. Comprueba:
   - que se ve la web con la carta;
   - que en `/admin` puedes entrar con `admin` y la contraseña del paso 5.

> **La contraseña de `ADMIN_PASSWORD` solo se usa la primera vez**, para crear el usuario. Después, cámbiala desde el panel publicado (**Mi cuenta**). Si cambias la variable en Netlify más adelante, no tendrá efecto.

## Paso 2 · Conectar el dominio elesquinazosanlucar.es

1. En Netlify, dentro de tu web: **Domain management → Add a domain**.
2. Escribe `elesquinazosanlucar.es` y confirma. Netlify añade también `www.elesquinazosanlucar.es`.
3. Netlify te ofrece dos maneras de conectarlo. Elige una:

   **Opción A — Usar el DNS de Netlify (la más sencilla)**
   - Netlify te muestra 4 servidores de nombres (por ejemplo `dns1.p01.nsone.net`…).
   - En la web donde compraste el dominio, busca **Servidores DNS / Nameservers** y cambia los que hay por esos 4.
   - El dominio sigue siendo tuyo; solo cambia quién gestiona sus direcciones.
   - Si usas el correo del dominio, apunta antes sus registros (MX) para volver a crearlos en Netlify.

   **Opción B — Mantener el DNS donde está**
   - En el panel DNS de tu proveedor del dominio crea:

     | Tipo | Nombre | Valor |
     |---|---|---|
     | A | `@` (el dominio sin www) | la IP que indique Netlify (normalmente `75.2.60.5`) |
     | CNAME | `www` | `nombre-raro.netlify.app` (tu dirección de Netlify) |

   - Copia los valores exactos que te muestra Netlify en *Domain management*. Mandan esos, no esta tabla.

4. Los cambios de DNS tardan desde minutos hasta 24-48 horas en aplicarse.
5. Cuando el dominio funcione, en **Domain management → HTTPS**, Netlify activa solo el certificado gratuito (el candado). Si no lo hace, pulsa **Verify DNS configuration** y luego **Provision certificate**.
6. En **Domain management** elige el dominio principal (*Primary domain*). Por ejemplo, `elesquinazosanlucar.es`; el otro redirigirá a él.
7. Vuelve a publicar (**Deploys → Trigger deploy**): así la vista previa de WhatsApp y la ficha de Google usan el dominio nuevo. Si quieres fijarlo a mano, crea la variable `SITE_URL` (por ejemplo `https://elesquinazosanlucar.es`).

## Paso 3 · Publicar cambios a partir de ahora

- **Cambios de carta, precios, fotos o textos**: hazlos en el panel de la web publicada (`https://elesquinazosanlucar.es/admin`). Se ven al momento y **no hace falta publicar nada**.
- **Cambios en el código o el diseño**: cuando se suben a GitHub (`git push` a `main`), Netlify publica sola la nueva versión. Los datos del panel no se tocan.

## Límites del plan gratuito

- Netlify da **300 créditos al mes**.
  - Cada publicación (cada `git push`) gasta unos 15.
  - Las visitas y el uso de la función gastan una parte pequeña.
- Si se acaban, **la web se pausa hasta el mes siguiente** (no te cobran nada). Puedes ver el consumo en **Team settings → Usage / Billing**.
- Las fotos se pueden subir de hasta 25 MB. El panel las reduce antes de enviarlas, porque Netlify solo acepta envíos de pocos MB.
- Estas cifras pueden cambiar: consulta la página de precios de Netlify.

## Copias de seguridad de la web publicada

La forma sencilla: entra en el panel, **Mi cuenta → Descargar copia**, y guarda el archivo. Para deshacer un error, **Restaurar una copia…** con ese archivo. Conviene descargar una antes de cambios grandes en la carta.

Los datos están en Netlify Blobs, en dos almacenes: `esquinazo-datos` (carta, textos, usuario) y `esquinazo-imagenes` (fotos). Se ven en Netlify, en **Blobs**.

Para descargar una copia de la carta con la herramienta oficial de Netlify (pide iniciar sesión la primera vez):

```powershell
npx netlify-cli blobs:get esquinazo-datos catalogo --output .\copia-catalogo.json
```

Ejecútalo dentro de la carpeta `esquinazo`, después de vincularla con `npx netlify-cli link`.

## Problemas frecuentes

- **La web dice «Ha ocurrido un error» y en Netlify → Logs → Functions aparece «Falta la variable ADMIN_PASSWORD»**: añade la variable (paso 1.5) y vuelve a publicar (**Deploys → Trigger deploy**).
- **«ADMIN_PASSWORD no es válida»**: necesita al menos 10 caracteres, con letras y números.
- **Olvidé la contraseña del panel publicado**: `npm run cambiar-password` solo cambia la de tu PC. Para la publicada:
  1. En Netlify → **Blobs → esquinazo-datos**, borra la entrada `usuarios`.
  2. Pon una contraseña nueva en `ADMIN_PASSWORD`.
  3. Vuelve a publicar (**Trigger deploy**). El usuario se crea de nuevo y la carta no se toca.
- **El build falla en `sharp`**: asegúrate de que el `package-lock.json` está subido a GitHub.
