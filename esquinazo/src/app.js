'use strict';
// La aplicación web (Express) sin arrancar: la usan server.js (en tu PC o en
// un servidor propio) y la función de Netlify (netlify/functions/app.js).
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const config = require('./config');
const auth = require('./auth');
const store = require('./store');
const { ensureAdmin } = require('./bootstrap');
const { seedIfEmpty } = require('./seed');
const { HttpError, wrap } = require('./errors');

// Cabeceras de seguridad compartidas con los archivos estáticos de Netlify.
const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'frame-ancestors': ["'none'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// Cabeceras de seguridad (CSP estricta: sin scripts externos ni en línea).
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      ...CSP_DIRECTIVES,
      'upgrade-insecure-requests': config.cookieSecure ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: config.cookieSecure,
}));

const ROOT = config.ROOT;
const send = (file) => (req, res) => res.sendFile(path.join(ROOT, file));
const staticOpts = { index: false, maxAge: config.isProduction ? '1d' : 0 };

// ---------- Archivos estáticos ----------
app.use('/css', express.static(path.join(ROOT, 'public/css'), staticOpts));
app.use('/js', express.static(path.join(ROOT, 'public/js'), staticOpts));
app.use('/img', express.static(path.join(ROOT, 'public/img'), staticOpts));
for (const font of ['anton', 'oswald', 'barlow']) {
  app.use(`/fonts/${font}`, express.static(path.join(ROOT, `node_modules/@fontsource/${font}/files`), { index: false, maxAge: '30d' }));
}
// Imágenes subidas: se leen del almacenamiento. Nombres aleatorios: se pueden cachear mucho tiempo.
app.get('/uploads/:name', wrap(async (req, res, next) => {
  const data = await store.getImage(req.params.name);
  if (!data) return next();
  res.set({
    'Content-Type': 'image/webp',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Disposition': 'inline',
  });
  res.send(data);
}));

// ---------- API ----------
// La copia de seguridad que se restaura puede ser más grande que una petición normal.
app.use('/api/admin/copia', auth.sameOrigin, express.json({ limit: '1mb' }));
app.use('/api', auth.sameOrigin, express.json({ limit: '100kb' }));
app.use('/api', require('./routes/public'));
app.use('/api/admin', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, require('./routes/admin'));
app.use('/api', (req, res, next) => next(new HttpError(404, 'Ruta no encontrada.')));

// ---------- Páginas ----------
// Página principal: __SITE_URL__ (enlaces absolutos para Google y la vista previa
// al compartir) se sustituye por la dirección pública. En Netlify lo hace
// scripts/build-netlify.js al generar dist/.
let indexTemplate;
const siteUrl = (req) => (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
app.get('/', (req, res) => {
  indexTemplate ??= fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  res.type('html').set('Cache-Control', 'no-cache').send(indexTemplate.replaceAll('__SITE_URL__', siteUrl(req)));
});
app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${siteUrl(req)}/</loc></url></urlset>\n`);
});
app.use('/admin/assets', express.static(path.join(ROOT, 'admin/assets'), staticOpts));
app.get('/admin/login', wrap(async (req, res) => {
  if (await auth.loadSession(req)) return res.redirect(302, '/admin');
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT, 'admin/login.html'));
}));
app.get('/admin', auth.requireAuthPage, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT, 'admin/index.html'));
});
app.get('/admin/', (req, res) => res.redirect(301, '/admin'));
app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /api\nSitemap: ${siteUrl(req)}/sitemap.xml\n`));

app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'public/404.html')));

// ---------- Errores ----------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE'
      ? `La imagen es demasiado grande (máximo ${config.maxUploadMb} MB).`
      : 'No se pudo procesar el archivo subido.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400; message = 'Datos con formato incorrecto.';
  } else if (err.type === 'entity.too.large') {
    status = 413; message = 'Los datos enviados son demasiado grandes.';
  } else if (!(err instanceof HttpError) && status >= 500) {
    console.error(err);
    message = 'Ha ocurrido un error inesperado. Inténtalo de nuevo.';
  }
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message, fields: err.details || undefined });
  res.status(status).type('text/plain').send(message);
});

// ---------- Preparación (una vez por proceso) ----------
let readyPromise;
/** Crea el administrador y carga la carta inicial si hace falta. */
function ready() {
  readyPromise ??= (async () => {
    await ensureAdmin();
    if (await seedIfEmpty()) console.log('Carta inicial cargada.');
    const updates = await require('./settings').applyDataUpdates();
    if (updates) console.log(`Datos actualizados (${updates} cambio/s).`);
  })().catch((err) => { readyPromise = undefined; throw err; });
  return readyPromise;
}

module.exports = { app, ready, CSP_DIRECTIVES };
