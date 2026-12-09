'use strict';
// Arranque de la web en tu PC (o en un servidor propio): npm start
const config = require('./src/config');
const { app, ready } = require('./src/app');
const store = require('./src/store');
const catalog = require('./src/catalog');
const settings = require('./src/settings');
const { removeOrphans } = require('./src/images');
const { migrateFromSqlite } = require('./src/migrate-sqlite');

async function start() {
  // Si vienes de la versión anterior (base de datos SQLite), se pasan tus datos al nuevo formato.
  if (await migrateFromSqlite()) console.log('Datos de la versión anterior (SQLite) convertidos al nuevo formato.');
  await ready();
  // Limpieza: imágenes que quedaron sin usar (por ejemplo, si se cortó la luz al guardar).
  const [cat, s] = await Promise.all([catalog.get(), settings.getAll()]);
  const inUse = (cat?.products || []).map((p) => p.image).concat(s.hero_image, s.logo_image, s.about_image);
  const removed = await removeOrphans(inUse);
  if (removed) console.log(`Limpieza: ${removed} imagen(es) sin usar eliminada(s).`);
  const server = app.listen(config.port, config.host, () => {
    const shown = config.host === '0.0.0.0' ? 'localhost' : config.host;
    console.log(`
El Esquinazo funcionando en  http://${shown}:${config.port}`);
    console.log(`Panel de administración en  http://${shown}:${config.port}/admin`);
    console.log(`Datos guardados en: ${store.backendName}
`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch((err) => {
  console.error('No se pudo arrancar la web:', err.message);
  process.exit(1);
});
