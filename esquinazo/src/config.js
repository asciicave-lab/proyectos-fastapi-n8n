'use strict';
// Configuración leída de variables de entorno (archivo .env opcional).
const fs = require('node:fs');
const path = require('node:path');

// Carpeta del proyecto: la que contiene admin/login.html. En Netlify el código
// puede ir empaquetado en otro sitio, así que se prueban varias opciones.
const ROOT = [path.resolve(__dirname, '..'), process.cwd(), process.env.LAMBDA_TASK_ROOT, __dirname]
  .filter(Boolean)
  .find((dir) => fs.existsSync(path.join(dir, 'admin', 'login.html'))) || path.resolve(__dirname, '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const isProduction = env.NODE_ENV === 'production';
// ¿Se está ejecutando como función de Netlify? (o se fuerza con STORAGE=netlify para pruebas)
const onNetlify = Boolean(globalThis.Netlify || env.NETLIFY_BLOBS_CONTEXT || env.STORAGE === 'netlify');
const netlifyDev = bool(env.NETLIFY_DEV, false);

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'si', 'sí', 'yes'].includes(String(value).toLowerCase());
}

function resolveDir(value, fallback) {
  return path.resolve(ROOT, value || fallback);
}

module.exports = {
  ROOT,
  isProduction,
  onNetlify,
  port: Number(env.PORT) || 3100,
  host: env.HOST || (isProduction ? '0.0.0.0' : '127.0.0.1'),
  dataDir: resolveDir(env.DATA_DIR, 'datos'),
  uploadsDir: resolveDir(env.UPLOADS_DIR, 'uploads'),
  adminUser: (env.ADMIN_USER || 'admin').trim(),
  adminPassword: env.ADMIN_PASSWORD || '',
  // Cookies "Secure" (solo HTTPS). Actívalo en producción detrás de HTTPS.
  // En Netlify siempre hay HTTPS (salvo con "netlify dev" en local).
  cookieSecure: bool(env.COOKIE_SECURE, isProduction || (onNetlify && !netlifyDev)),
  // Número de proxies de confianza (nginx, Caddy...) para obtener la IP real.
  trustProxy: onNetlify ? true : Number(env.TRUST_PROXY) || 0,
  sessionHours: Number(env.SESSION_HOURS) || 8,
  // Las funciones de Netlify no aceptan peticiones de más de 6 MB: allí el límite es 4 MB.
  maxUploadMb: Number(env.MAX_UPLOAD_MB) || (onNetlify ? 4 : 8),
};
