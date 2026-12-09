'use strict';
// Genera public/img/compartir.jpg (1200×630), la imagen que muestran WhatsApp,
// Facebook, etc. al compartir la web, a partir de scripts/imagen-compartir.html.
// Necesita Microsoft Edge (viene con Windows).  Uso: npm run imagen-compartir
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .find((p) => fs.existsSync(p));
if (!EDGE) { console.error('No se encuentra Microsoft Edge.'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esq-compartir-'));
const png = path.join(tmp, 'captura.png');
execFileSync(EDGE, ['--headless', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'perfil')}`,
  '--window-size=1200,630', '--virtual-time-budget=3000', `--screenshot=${png}`,
  pathToFileURL(path.join(__dirname, 'imagen-compartir.html')).href], { stdio: 'ignore' });

sharp(png).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true })
  .toFile(path.join(ROOT, 'public/img/compartir.jpg'))
  .then((info) => { console.log(`✓ public/img/compartir.jpg (${Math.round(info.size / 1024)} KB)`); fs.rmSync(tmp, { recursive: true, force: true }); });
