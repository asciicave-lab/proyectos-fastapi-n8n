'use strict';
// Pruebas de la web como se ejecuta en Netlify: la función de
// netlify/functions/app.mjs guardando en Netlify Blobs (servidor de Blobs
// oficial de pruebas, en local).  npm test
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, after } = require('node:test');
const { BlobsServer } = require('@netlify/blobs/server');
const { prepareEnv, removeDir, report } = require('./helpers');
const { runChecks } = require('./suite');
const { checkConcurrency, checkDataUpdates } = require('./concurrencia');

const { tmp, password } = prepareEnv();
let blobs;
let server;
after(async () => { server?.close(); await blobs?.stop(); removeDir(tmp); });

/** Servidor HTTP que entrega cada petición a la función, como hace Netlify. */
function serveFunction(fn) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await fn(new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half' }), { ip: '203.0.113.7' });
    const headers = {};
    r.headers.forEach((v, k) => { if (k !== 'set-cookie') headers[k] = v; });
    const cookies = r.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
  });
}

test('Web en modo Netlify (función + Netlify Blobs)', async (t) => {
  blobs = new BlobsServer({ directory: path.join(tmp, 'blobs'), token: 'token-de-prueba' });
  const { port } = await blobs.start();
  const edge = `http://127.0.0.1:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: edge, uncachedEdgeURL: edge, siteID: 'sitio-de-prueba', token: 'token-de-prueba',
  })).toString('base64');

  const fn = await import(pathToFileURL(path.join(__dirname, '..', 'netlify', 'functions', 'app.mjs')).href);
  server = await new Promise((resolve) => { const s = serveFunction(fn.default).listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  // En Netlify la portada es un archivo fijo con la dirección pública ya puesta
  // (scripts/build-netlify.js); aquí la sirve la función, que usa SITE_URL.
  process.env.SITE_URL = base;

  await t.test('la función usa Netlify Blobs', (tt) => tt.assert.strictEqual(require('../src/store').backendName, 'Netlify Blobs'));
  await report(t, await runChecks(base, password));
  await checkConcurrency(t, require('../src/store'));
  await checkDataUpdates(t, require('../src/store'));
});
