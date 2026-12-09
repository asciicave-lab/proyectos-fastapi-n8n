'use strict';
// Utilidades comunes de las pruebas: carpeta temporal y contraseña aleatoria.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

/** Prepara las variables de entorno ANTES de cargar la aplicación. */
function prepareEnv() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esquinazo-test-'));
  const password = `Prueba${crypto.randomBytes(6).toString('hex')}7`;
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATA_DIR: path.join(tmp, 'datos'),
    UPLOADS_DIR: path.join(tmp, 'uploads'),
    ADMIN_USER: 'admin',
    ADMIN_PASSWORD: password,
    COOKIE_SECURE: 'false',
  });
  return { tmp, password };
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** Convierte los resultados de runChecks en subpruebas con nombre. */
async function report(t, results) {
  for (const r of results) await t.test(r.name, (tt) => tt.assert.ok(r.ok, r.name));
}

module.exports = { prepareEnv, removeDir, report };
