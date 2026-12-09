'use strict';
// Prepara la carpeta dist/ con los archivos estáticos que Netlify sirve
// directamente (sin pasar por la función): página principal, estilos,
// scripts, imágenes, fuentes y recursos del panel. Netlify lo ejecuta solo
// con cada publicación ("npm run build:netlify").
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

// Las mismas cabeceras de seguridad que pone la aplicación (src/app.js).
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:",
  "font-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "form-action 'self'",
  "object-src 'none'", "base-uri 'self'", 'upgrade-insecure-requests',
].join('; ');

fs.rmSync(DIST, { recursive: true, force: true });
const copy = (from, to) => fs.cpSync(path.join(ROOT, from), path.join(DIST, to), { recursive: true });

// Dirección pública para Google y la vista previa al compartir: la variable
// SITE_URL si existe; si no, el dominio principal que da Netlify (URL).
const SITE_URL = (process.env.SITE_URL || process.env.URL || 'https://elesquinazo.netlify.app').replace(/\/+$/, '');
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'),
  fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8').replaceAll('__SITE_URL__', SITE_URL));
copy('public/404.html', '404.html');
copy('public/css', 'css');
copy('public/js', 'js');
copy('public/img', 'img');
copy('admin/assets', 'admin/assets');
for (const font of ['anton', 'oswald', 'barlow']) copy(`node_modules/@fontsource/${font}/files`, `fonts/${font}`);

fs.writeFileSync(path.join(DIST, '_headers'), `/*
  Content-Security-Policy: ${CSP}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin

/fonts/*
  Cache-Control: public, max-age=2592000
`);

fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nDisallow: /admin\nDisallow: /api\nSitemap: ${SITE_URL}/sitemap.xml\n`);
fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE_URL}/</loc></url></urlset>\n`);
console.log(`✓ Carpeta dist/ preparada para Netlify (${SITE_URL}).`);
