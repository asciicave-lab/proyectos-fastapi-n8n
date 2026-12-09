// Función de Netlify: ejecuta la misma aplicación Express que en tu PC, pero
// guardando los datos y las fotos en Netlify Blobs (ver src/store.js).
// La aplicación escucha en un puerto interno de la propia función y esta
// le pasa cada petición tal cual (así funcionan igual subidas, cookies, etc.).
import { createRequire } from 'node:module';

process.env.STORAGE = 'netlify';
const require = createRequire(import.meta.url);
const { app, ready } = require('../../src/app.js');

let base;
function internalServer() {
  base ??= new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref(); // no impide que el proceso termine (pruebas)
    server.on('error', (err) => { base = undefined; reject(err); });
  });
  return base;
}

export default async (request, context) => {
  try {
    await ready(); // la primera vez: crea el administrador y carga la carta
  } catch (err) {
    // El detalle queda en el registro de Netlify (Logs > Functions), no a la vista del público.
    console.error('No se pudo preparar la web:', err.message);
    return new Response('La web no está disponible en este momento. Inténtalo de nuevo en unos minutos.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' },
    });
  }
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  // Cabeceras internas: el dominio público y la IP real del visitante (no se aceptan del cliente).
  headers.set('x-esq-host', url.host);
  headers.set('x-nf-client-connection-ip', context?.ip || '');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.arrayBuffer();
  const res = await fetch(`${await internalServer()}${url.pathname}${url.search}`, init);
  return new Response(res.body, { status: res.status, headers: res.headers });
};

// Rutas que atiende esta función. El resto (página principal, estilos, etc.)
// son archivos estáticos de la carpeta dist/.
export const config = {
  path: ['/api/*', '/uploads/*', '/admin', '/admin/login'],
};
