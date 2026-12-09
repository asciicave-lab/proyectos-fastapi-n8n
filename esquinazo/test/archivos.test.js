'use strict';
// Pruebas de la web guardando en archivos (como en tu PC):  npm test
const { test, after } = require('node:test');
const { prepareEnv, removeDir, report } = require('./helpers');

const { tmp, password } = prepareEnv();
const { app, ready } = require('../src/app');
const store = require('../src/store');
const { runChecks } = require('./suite');
const { checkConcurrency, checkDataUpdates } = require('./concurrencia');

let server;
after(() => { server?.close(); removeDir(tmp); });

test('Web en modo archivos', async (t) => {
  await ready();
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  await report(t, await runChecks(base, password));
  await checkConcurrency(t, store);
  await checkDataUpdates(t, store);
});
