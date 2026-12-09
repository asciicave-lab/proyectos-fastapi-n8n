'use strict';
// Genera las ilustraciones de demostración (PNG con fondo transparente)
// dibujándolas como SVG vectorial y convirtiéndolas con sharp.
// Son dibujos propios: no se descarga ninguna foto de internet.
// Uso:  npm run ilustraciones
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const OUT = path.join(__dirname, '..', 'demo-imagenes');
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- utilidades
let DEFS = [];
let N = 0;
const uid = (p) => `${p}${++N}`;
const f1 = (n) => Math.round(n * 10) / 10;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stopsXml(stops) {
  return stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
}
function lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  const id = uid('l');
  DEFS.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopsXml(stops)}</linearGradient>`);
  return `url(#${id})`;
}
function rad(stops, cx = 0.5, cy = 0.5, r = 0.5, fx = cx, fy = cy) {
  const id = uid('r');
  DEFS.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${stopsXml(stops)}</radialGradient>`);
  return `url(#${id})`;
}
function clip(shape) {
  const id = uid('c');
  DEFS.push(`<clipPath id="${id}">${shape}</clipPath>`);
  return `url(#${id})`;
}
/** Máscara (a diferencia de clipPath, respeta el grosor de los trazos). */
function mask(shape) {
  const id = uid('m');
  DEFS.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="6000" height="6000">${shape}</mask>`);
  return `url(#${id})`;
}
function blur(sd) {
  const id = uid('f');
  DEFS.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`);
  return `url(#${id})`;
}

/** Curva suave cerrada (Catmull-Rom) que pasa por los puntos. */
function smooth(pts, closed = true) {
  const n = pts.length;
  const get = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1); const p1 = get(i); const p2 = get(i + 1); const p3 = get(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f1(c1[0])} ${f1(c1[1])} ${f1(c2[0])} ${f1(c2[1])} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return closed ? `${d} Z` : d;
}

function blobPts(cx, cy, rx, ry, { n = 12, jit = 0.1, R, rot = 0 }) {
  const pts = [];
  const r0 = (rot * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (R() - 0.5) * 2 * jit;
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    pts.push([cx + x * Math.cos(r0) - y * Math.sin(r0), cy + x * Math.sin(r0) + y * Math.cos(r0)]);
  }
  return pts;
}

const scalePts = (pts, cx, cy, s, dx = 0, dy = 0) => pts.map(([x, y]) => [cx + (x - cx) * s + dx, cy + (y - cy) * s + dy]);
const place = (svg, x, y, s = 1, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s}) translate(-400 -400)">${svg}</g>`;

function specks(R, count, box, colors, rMin, rMax, opacity = 1) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = box[0] + R() * (box[2] - box[0]);
    const y = box[1] + R() * (box[3] - box[1]);
    const c = colors[Math.floor(R() * colors.length)];
    out += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rMin + R() * (rMax - rMin))}" ry="${f1(rMin + R() * (rMax - rMin))}" fill="${c}" opacity="${f1(opacity * (0.5 + R() * 0.5))}"/>`;
  }
  return out;
}

function marbling(R, count, box, color = '#f6e6d6') {
  let out = '';
  for (let i = 0; i < count; i++) {
    let x = box[0] + R() * (box[2] - box[0]);
    let y = box[1] + R() * (box[3] - box[1]);
    let ang = R() * Math.PI * 2;
    const pts = [[x, y]];
    const steps = 3 + Math.floor(R() * 4);
    for (let s = 0; s < steps; s++) {
      ang += (R() - 0.5) * 1.6;
      const len = 18 + R() * 40;
      x += Math.cos(ang) * len; y += Math.sin(ang) * len;
      pts.push([x, y]);
    }
    out += `<path d="${smooth(pts, false)}" fill="none" stroke="${color}" stroke-width="${f1(1.5 + R() * 5)}" stroke-linecap="round" opacity="${f1(0.3 + R() * 0.5)}"/>`;
  }
  return out;
}

// ---------------------------------------------------------------- piezas
const RAW = { light: '#d8434b', mid: '#b02a35', dark: '#7c1622', fat: '#f3e3cf', fatDark: '#d9bfa1' };
const PINK = { light: '#e2626a', mid: '#c03a4c', dark: '#8d2236', fat: '#f6e8dc', fatDark: '#ddc3ab' };
const SEARED = { light: '#b0602e', mid: '#7e3615', dark: '#3e1708', fat: '#d99a52', fatDark: '#8e5220' };

/** Pieza de carne vista desde arriba: grosor, grasa, carne, vetas y brillo. */
function cut({ cx = 400, cy = 400, rx = 300, ry = 220, seed = 1, rot = 0, fat = 0.07, fatShift = [0, 0], marble = 14, colors = RAW, grill = false, thick = 22 }) {
  const R = rng(seed);
  const pts = blobPts(cx, cy, rx, ry, { n: 11, jit: 0.1, R, rot });
  const fatPts = scalePts(pts, cx, cy, 1 + fat, fatShift[0], fatShift[1]);
  const meat = smooth(pts);
  const fatD = smooth(fatPts);
  const side = smooth(scalePts(fatPts, cx, cy, 1, 0, thick));
  const box = [cx - rx * 1.1, cy - ry * 1.1, cx + rx * 1.1, cy + ry * 1.1];
  let s = '';
  s += `<path d="${side}" fill="${colors.dark}"/>`;
  s += `<path d="${side}" fill="${lin([[0, colors.fatDark], [1, colors.dark]])}" opacity="0.7"/>`;
  s += `<path d="${fatD}" fill="${rad([[0, colors.fat], [1, colors.fatDark]], 0.4, 0.35, 0.7)}"/>`;
  s += `<path d="${meat}" fill="${rad([[0, colors.light], [0.55, colors.mid], [1, colors.dark]], 0.42, 0.38, 0.75)}"/>`;
  const c = clip(`<path d="${meat}"/>`);
  s += `<g clip-path="${c}">`;
  s += marbling(R, marble, box, colors === SEARED ? '#c98a55' : colors.fat);
  if (grill) {
    for (let i = -6; i <= 6; i++) {
      const x = cx + i * 62;
      s += `<path d="M${x - 220} ${cy + 260} L${x + 220} ${cy - 260}" stroke="#1d0a04" stroke-width="16" stroke-linecap="round" opacity="0.75"/>`;
      s += `<path d="M${x - 214} ${cy + 260} L${x + 226} ${cy - 260}" stroke="#2b1006" stroke-width="6" opacity="0.5"/>`;
    }
  }
  s += `<ellipse cx="${cx - rx * 0.25}" cy="${cy - ry * 0.35}" rx="${rx * 0.55}" ry="${ry * 0.35}" fill="#fff" opacity="0.10" filter="${blur(20)}"/>`;
  s += '</g>';
  return s;
}

function chuleton() {
  const bone = `<g transform="rotate(-24 400 400)">
    <path d="M110 300 C80 300 70 340 95 360 L120 375 L120 425 L95 440 C70 460 80 500 110 500 L170 500 L170 300 Z" fill="${lin([[0, '#fffaf0'], [1, '#d9c7a6']], 0, 0, 1, 0)}"/>
    <rect x="150" y="320" width="120" height="160" rx="30" fill="${lin([[0, '#f8efe0'], [1, '#cdb894']])}"/>
    <ellipse cx="118" cy="400" rx="14" ry="40" fill="#c9a77f" opacity="0.5"/></g>`;
  return bone + cut({ cx: 430, cy: 410, rx: 300, ry: 225, seed: 11, rot: -8, fat: 0.08, fatShift: [10, -8], marble: 22 });
}
const entrecot = () => cut({ cx: 400, cy: 410, rx: 320, ry: 200, seed: 23, rot: 6, fat: 0.12, fatShift: [0, -24], marble: 16 });
const secreto = () => cut({ cx: 400, cy: 400, rx: 350, ry: 120, seed: 37, rot: -12, fat: 0.03, marble: 46, colors: PINK, thick: 14 });

function costillas() {
  const R = rng(51);
  let s = '<g transform="rotate(-8 400 400)">';
  for (let i = 0; i < 6; i++) {
    const x = 175 + i * 92;
    s += `<rect x="${x}" y="470" width="34" height="150" rx="17" fill="${lin([[0, '#fff7e8'], [1, '#c8b08a']], 0, 0, 1, 0)}"/>`;
    s += `<ellipse cx="${x + 17}" cy="612" rx="17" ry="10" fill="#3a1a0c" opacity="0.35"/>`;
  }
  const rack = 'M120 300 C130 240 250 215 400 220 C560 225 680 240 690 300 L700 470 C690 530 560 540 400 535 C240 532 120 525 110 470 Z';
  s += `<path d="${rack}" transform="translate(0 26)" fill="#3a0f06"/>`;
  s += `<path d="${rack}" fill="${rad([[0, '#c2531f'], [0.6, '#8f2d10'], [1, '#521707']], 0.45, 0.35, 0.8)}"/>`;
  const c = clip(`<path d="${rack}"/>`);
  s += `<g clip-path="${c}">`;
  for (let i = 1; i < 6; i++) s += `<path d="M${145 + i * 92} 225 C${150 + i * 92} 350 ${140 + i * 92} 450 ${146 + i * 92} 540" stroke="#3e1004" stroke-width="7" fill="none" opacity="0.6"/>`;
  s += specks(R, 70, [120, 230, 690, 530], ['#2a0a02', '#1a0601'], 3, 9, 0.55);
  for (let i = 0; i < 14; i++) {
    const x = 150 + R() * 520; const y = 245 + R() * 240;
    s += `<path d="M${f1(x)} ${f1(y)} q${f1(20 + R() * 40)} ${f1(-8 + R() * 6)} ${f1(60 + R() * 50)} ${f1(-2 + R() * 6)}" stroke="#ffd2a1" stroke-width="${f1(3 + R() * 5)}" stroke-linecap="round" fill="none" opacity="${f1(0.25 + R() * 0.3)}"/>`;
  }
  s += '</g></g>';
  return s;
}

function muslo() {
  const R = rng(64);
  let s = '<g transform="rotate(-28 400 400)">';
  s += `<rect x="470" y="372" width="230" height="52" rx="26" fill="${lin([[0, '#fffaf0'], [1, '#cbb592']])}"/>`;
  s += `<circle cx="700" cy="368" r="36" fill="${rad([[0, '#fffaf0'], [1, '#cbb592']])}"/><circle cx="702" cy="430" r="36" fill="${rad([[0, '#fffaf0'], [1, '#cbb592']])}"/>`;
  const leg = 'M110 400 C110 250 300 200 420 300 C460 335 500 360 540 372 L540 428 C500 440 460 465 420 500 C300 600 110 550 110 400 Z';
  s += `<path d="${leg}" transform="translate(0 18)" fill="#6a2c08"/>`;
  s += `<path d="${leg}" fill="${rad([[0, '#f2b45a'], [0.5, '#d27e2a'], [1, '#8a3c0c']], 0.38, 0.35, 0.75)}"/>`;
  const c = clip(`<path d="${leg}"/>`);
  s += `<g clip-path="${c}">${specks(R, 90, [110, 240, 540, 560], ['#a0300c', '#7a2206', '#c2410f'], 2, 6, 0.6)}`;
  s += specks(R, 25, [120, 260, 520, 540], ['#5a1d04'], 6, 16, 0.25);
  s += `<ellipse cx="260" cy="320" rx="120" ry="50" fill="#fff6d8" opacity="0.28" filter="${blur(18)}"/></g></g>`;
  return s;
}

function patty({ cx = 400, cy = 400, rx = 300, ry = 140, th = 60, seed = 5, base = ['#d9545a', '#b3313c', '#7d1a26'], speck = ['#e8838a', '#8a1c28', '#f2d6c8', '#c9454e'], dense = 420 }) {
  const R = rng(seed);
  const top = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
  let s = `<path d="M${cx - rx} ${cy} L${cx - rx} ${cy + th} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy + th} L${cx + rx} ${cy} Z" fill="${lin([[0, base[2]], [0.5, base[1]], [1, base[2]]], 0, 0, 1, 0)}"/>`;
  const sideClip = clip(`<path d="M${cx - rx} ${cy} L${cx - rx} ${cy + th} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy + th} L${cx + rx} ${cy} Z"/>`);
  s += `<g clip-path="${sideClip}">${specks(R, 160, [cx - rx, cy, cx + rx, cy + ry + th], speck, 2, 6, 0.7)}</g>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${rad([[0, base[0]], [0.7, base[1]], [1, base[2]]], 0.45, 0.4, 0.65)}"/>`;
  s += `<g clip-path="${clip(top)}">${specks(R, dense, [cx - rx, cy - ry, cx + rx, cy + ry], speck, 3, 9, 0.75)}`;
  s += `<ellipse cx="${cx - 60}" cy="${cy - 40}" rx="${rx * 0.6}" ry="${ry * 0.45}" fill="#fff" opacity="0.10" filter="${blur(18)}"/></g>`;
  return s;
}
const burgerCruda = () => patty({ seed: 7 });
const burgerIberica = () => place(patty({ seed: 8, base: ['#d86a70', '#b24252', '#7a2436'], speck: ['#f1c9c0', '#f6e2d8', '#9a2c40', '#e9969a'], dense: 520 }), 400, 470, 0.85)
  + place(patty({ seed: 9, base: ['#d86a70', '#b24252', '#7a2436'], speck: ['#f1c9c0', '#f6e2d8', '#9a2c40', '#e9969a'], dense: 520 }), 400, 330, 0.85);

function burger() {
  const R = rng(81);
  let s = '';
  // pan inferior
  s += `<path d="M150 560 C150 520 650 520 650 560 L640 610 C630 650 170 650 160 610 Z" fill="${lin([[0, '#e9a957'], [1, '#a9601e']])}"/>`;
  // carne
  const meat = 'M130 470 C140 430 660 430 670 470 L672 520 C660 560 140 560 128 520 Z';
  s += `<path d="${meat}" fill="${lin([[0, '#5a2410'], [0.5, '#3a1508'], [1, '#26100a']])}"/>`;
  s += `<g clip-path="${clip(`<path d="${meat}"/>`)}">${specks(R, 140, [130, 430, 670, 560], ['#7a3a1c', '#1a0904', '#8f4a24'], 3, 8, 0.8)}</g>`;
  // tomate y lechuga
  s += '<path d="M150 455 C150 430 650 430 650 455 L650 470 C640 482 160 482 150 470 Z" fill="#c8241c"/>';
  let lettuce = 'M120 445';
  for (let x = 120; x <= 680; x += 40) lettuce += ` Q${x + 20} ${470 + (R() * 16)} ${x + 40} ${448 + R() * 6}`;
  lettuce += ' L680 430 L120 430 Z';
  s += `<path d="${lettuce}" fill="${lin([[0, '#8fd14f'], [1, '#3f8a22']])}"/>`;
  // queso fundido
  let cheese = 'M135 405 L665 405 L668 425';
  const drips = [[620, 60], [520, 35], [430, 75], [330, 45], [230, 65], [160, 30]];
  for (const [x, h] of drips) cheese += ` L${x + 22} 428 L${x + 18} ${428 + h} Q${x} ${448 + h} ${x - 18} ${428 + h} L${x - 22} 428`;
  cheese += ' L132 425 Z';
  s += `<path d="${cheese}" fill="${lin([[0, '#ffd34d'], [1, '#f29a1a']])}"/>`;
  // bacon
  s += '<path d="M170 395 C250 370 300 420 380 392 C460 365 520 415 640 385 L650 410 C540 440 470 392 390 420 C310 448 250 398 170 420 Z" fill="#a8321f"/>';
  s += '<path d="M175 402 C250 382 300 428 380 402 C460 376 520 424 640 396" fill="none" stroke="#f3b7a0" stroke-width="5" opacity="0.8"/>';
  // pan superior
  const bun = 'M140 400 C130 250 280 180 400 180 C520 180 670 250 660 400 C600 418 200 418 140 400 Z';
  s += `<path d="${bun}" fill="${rad([[0, '#f6c272'], [0.6, '#d98a32'], [1, '#9e5214']], 0.4, 0.3, 0.75)}"/>`;
  s += `<g clip-path="${clip(`<path d="${bun}"/>`)}"><ellipse cx="320" cy="250" rx="170" ry="60" fill="#fff4d8" opacity="0.35" filter="${blur(20)}"/></g>`;
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI; const r = R();
    const x = 400 + Math.cos(a) * 230 * r * 1.05; const y = 330 - Math.sin(a) * 130 * (0.4 + r * 0.6);
    s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="7" ry="4" transform="rotate(${f1(R() * 180)} ${f1(x)} ${f1(y)})" fill="#fff6e0"/>`;
  }
  return s;
}

function sausagePath(d, { w = 70, base, mid, hi, speckColor, R, speckN = 0, box }) {
  let s = `<path d="${d}" fill="none" stroke="${base}" stroke-width="${w + 8}" stroke-linecap="round"/>`;
  s += `<path d="${d}" fill="none" stroke="${mid}" stroke-width="${w}" stroke-linecap="round"/>`;
  s += `<path d="${d}" transform="translate(-4 -${w * 0.22})" fill="none" stroke="${hi}" stroke-width="${w * 0.22}" stroke-linecap="round" opacity="0.55"/>`;
  if (speckN && box) s += specks(R, speckN, box, [speckColor], 2, 5, 0.7);
  return s;
}

function chorizo() {
  const R = rng(91);
  const col = { base: '#6e1208', mid: '#b8331a', hi: '#f39a6b' };
  const links = ['M150 470 Q220 330 340 300', 'M380 285 Q470 250 560 300', 'M600 320 Q690 380 670 520'];
  let s = '';
  links.forEach((d, i) => {
    s += sausagePath(d, { w: 86, ...col, R });
    const m = d.match(/[\d.]+/g).map(Number);
    s += `<g mask="${mask(`<path d="${d}" stroke="#fff" stroke-width="80" stroke-linecap="round" fill="none"/>`)}">`;
    s += specks(R, 60, [Math.min(m[0], m[4]) - 60, Math.min(m[1], m[5]) - 60, Math.max(m[0], m[4]) + 60, Math.max(m[1], m[5]) + 60], ['#f5c9a8', '#5a0d05'], 2, 5, 0.6);
    s += '</g>';
    if (i < 2) {
      const [x, y] = i === 0 ? [360, 292] : [580, 308];
      s += `<circle cx="${x}" cy="${y}" r="11" fill="#e8d3a8"/><path d="M${x - 14} ${y - 10} L${x + 14} ${y + 10} M${x - 14} ${y + 10} L${x + 14} ${y - 10}" stroke="#c9ad7a" stroke-width="4"/>`;
    }
  });
  return s;
}

function morcilla() {
  const R = rng(101);
  const d = 'M210 560 C120 420 200 220 400 210 C600 200 690 400 600 560';
  let s = sausagePath(d, { w: 104, base: '#140405', mid: '#3a1015', hi: '#a2626a', R });
  s += `<g mask="${mask(`<path d="${d}" stroke="#fff" stroke-width="96" stroke-linecap="round" fill="none"/>`)}">${specks(R, 220, [100, 150, 700, 620], ['#d9b98a', '#7a3a3a', '#f0dcb4'], 2, 5, 0.6)}</g>`;
  s += '<circle cx="210" cy="565" r="12" fill="#e8d3a8"/><circle cx="600" cy="565" r="12" fill="#e8d3a8"/>';
  return s;
}

function salchichas() {
  const R = rng(111);
  let s = '';
  const ys = [250, 350, 450, 550];
  ys.forEach((y, i) => {
    const d = `M${180 + i * 6} ${y + 20} Q400 ${y - 50} ${620 - i * 6} ${y + 20}`;
    s += sausagePath(d, { w: 70, base: '#9a4f43', mid: '#e3988a', hi: '#fde0d4', R });
    s += `<g mask="${mask(`<path d="${d}" stroke="#fff" stroke-width="66" stroke-linecap="round" fill="none"/>`)}">${specks(R, 40, [150, y - 60, 650, y + 60], ['#b8695c', '#fff1e8'], 1.5, 3.5, 0.6)}</g>`;
  });
  return s;
}

function skewer(pieces, { seed = 1, x1 = 110, y1 = 620, x2 = 700, y2 = 200 } = {}) {
  const R = rng(seed);
  let s = `<path d="M${x1 - 30} ${y1 + 21} L${x2 + 40} ${y2 - 28}" stroke="#7a4f24" stroke-width="16" stroke-linecap="round"/>`;
  s += `<path d="M${x1 - 30} ${y1 + 21} L${x2 + 40} ${y2 - 28}" stroke="#d9a868" stroke-width="7" stroke-linecap="round"/>`;
  s += `<path d="M${x2 + 40} ${y2 - 28} L${x2 + 78} ${y2 - 55}" stroke="#c39256" stroke-width="7" stroke-linecap="round"/>`;
  const n = pieces.length;
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  pieces.forEach((p, i) => {
    const t = (i + 0.5) / n;
    const x = x1 + (x2 - x1) * t; const y = y1 + (y2 - y1) * t;
    const rot = ang + (R() - 0.5) * 22;
    s += `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)})">${p(R)}</g>`;
  });
  return s;
}
const cube = (light, mid, dark, speckCols, size = 96) => (R) => {
  const h = size / 2;
  let s = `<rect x="${-h}" y="${-h + 12}" width="${size}" height="${size}" rx="22" fill="${dark}"/>`;
  s += `<rect x="${-h}" y="${-h}" width="${size}" height="${size}" rx="22" fill="${rad([[0, light], [0.7, mid], [1, dark]], 0.4, 0.35, 0.75)}"/>`;
  s += `<g clip-path="${clip(`<rect x="${-h}" y="${-h}" width="${size}" height="${size}" rx="22"/>`)}">${specks(R, 26, [-h, -h, h, h], speckCols, 1.5, 4.5, 0.8)}</g>`;
  return s;
};
const moruno = cube('#e0662c', '#b8421a', '#6e200a', ['#5a1202', '#f2b155', '#8a2c0c']);
const pollo = cube('#f6d38f', '#dca357', '#9a6326', ['#b8752e', '#fff0c8']);
const pepper = (light, mid, dark) => () => `<path d="M-40 -46 L40 -46 Q52 -46 52 -34 L50 40 Q48 52 36 52 L-36 52 Q-48 52 -50 40 L-52 -34 Q-52 -46 -40 -46 Z" fill="${lin([[0, light], [0.5, mid], [1, dark]], 0, 0, 1, 0)}"/><path d="M-30 -36 Q0 -44 30 -36" stroke="#fff" stroke-width="7" fill="none" opacity="0.4" stroke-linecap="round"/>`;
const redPepper = pepper('#ff5a3c', '#d4251a', '#8a0f08');
const greenPepper = pepper('#7cc35a', '#3f8a2c', '#1f5214');
const onion = () => '<rect x="-44" y="-48" width="88" height="96" rx="20" fill="#efe2c8"/><path d="M-30 -48 Q-10 0 -30 48 M-8 -48 Q12 0 -8 48 M16 -48 Q34 0 16 48" stroke="#cdb48c" stroke-width="5" fill="none"/>';

const pinchoMoruno = () => skewer([moruno, moruno, moruno, moruno, moruno], { seed: 121 });
const brocheta = () => skewer([pollo, redPepper, pollo, onion, greenPepper, pollo], { seed: 131 });

function board(w = 680, h = 470) {
  const R = rng(141);
  const x = 400 - w / 2; const y = 400 - h / 2;
  let s = `<rect x="${x}" y="${y + 22}" width="${w}" height="${h}" rx="40" fill="#2a1508"/>`;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="40" fill="${lin([[0, '#8a5a30'], [0.5, '#6e4322'], [1, '#55321a']], 0, 0, 1, 1)}"/>`;
  s += `<g clip-path="${clip(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="40"/>`)}">`;
  for (let i = 0; i < 18; i++) {
    const yy = y + 10 + i * (h / 18);
    s += `<path d="M${x} ${f1(yy)} C${x + w * 0.3} ${f1(yy + (R() - 0.5) * 20)} ${x + w * 0.6} ${f1(yy + (R() - 0.5) * 20)} ${x + w} ${f1(yy + (R() - 0.5) * 10)}" stroke="#3a2210" stroke-width="${f1(1 + R() * 3)}" fill="none" opacity="0.35"/>`;
  }
  s += '</g>';
  return s;
}

function bandeja() {
  let s = board(720, 500);
  s += place(secreto(), 300, 300, 0.42, 8);
  s += place(chorizo(), 540, 290, 0.42, 0);
  s += place(morcilla(), 520, 500, 0.36, 180);
  s += place(costillas(), 270, 500, 0.42, -4);
  s += place(pinchoMoruno(), 410, 410, 0.5, 4);
  return s;
}
function bandejaPinchos() {
  let s = board(700, 520);
  [[300, 300, moruno], [440, 330, pollo], [330, 450, moruno], [480, 480, pollo]].forEach(([x, y, k], i) => {
    const pieces = k === moruno ? [moruno, moruno, moruno, moruno] : [pollo, redPepper, pollo, greenPepper];
    s += place(skewer(pieces, { seed: 150 + i, x1: 160, y1: 480, x2: 640, y2: 320 }), x, y, 0.62, -6);
  });
  return s;
}

function jar({ sauce, sauceDark, lid, seed, speckCols = [] }) {
  const R = rng(seed);
  const body = 'M230 300 C230 260 570 260 570 300 L580 620 C580 680 220 680 220 620 Z';
  let s = `<ellipse cx="400" cy="672" rx="190" ry="22" fill="#000" opacity="0.25" filter="${blur(10)}"/>`;
  s += `<path d="${body}" fill="${lin([[0, sauceDark], [0.35, sauce], [0.7, sauce], [1, sauceDark]], 0, 0, 1, 0)}"/>`;
  s += `<g clip-path="${clip(`<path d="${body}"/>`)}">${speckCols.length ? specks(R, 160, [220, 300, 580, 680], speckCols, 2, 6, 0.85) : ''}</g>`;
  s += '<rect x="226" y="420" width="348" height="150" fill="#f3e6cc"/><rect x="226" y="420" width="348" height="12" fill="#8a1c14"/><rect x="226" y="558" width="348" height="12" fill="#8a1c14"/>';
  s += '<path d="M400 450 C430 480 440 505 425 530 C418 512 410 505 402 500 C404 515 398 530 385 538 C365 520 368 490 400 450 Z" fill="#c8361c"/><path d="M402 492 C412 505 414 520 405 530 C396 522 394 510 402 492 Z" fill="#f2a03a"/>';
  s += '<path d="M255 300 L262 640" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity="0.28"/><path d="M290 300 L294 400" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity="0.22"/>';
  s += `<rect x="240" y="200" width="320" height="90" rx="18" fill="${lin([[0, lid[1]], [0.4, lid[0]], [1, lid[1]]], 0, 0, 1, 0)}"/>`;
  for (let x = 258; x < 560; x += 18) s += `<rect x="${x}" y="210" width="6" height="70" rx="3" fill="#000" opacity="0.18"/>`;
  return s;
}
const salsaBbq = () => jar({ sauce: '#6e1a0c', sauceDark: '#2e0703', lid: ['#3a3a3a', '#111'], seed: 161 });
const chimichurri = () => jar({ sauce: '#5e7a1e', sauceDark: '#2d3d0b', lid: ['#a3241a', '#5a0f0a'], seed: 171, speckCols: ['#2f5a12', '#c83a1c', '#a6c84a', '#e8d27a'] });

function patata() {
  const R = rng(181);
  let foil = 'M120 470';
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + (i / 14) * Math.PI;
    const r = 290 + (R() - 0.5) * 60;
    pts.push([400 + Math.cos(a) * r, 470 + Math.sin(a) * -r * 0.25 + 40]);
  }
  foil = `M110 440 ${pts.map((p) => `L${f1(p[0])} ${f1(p[1] + 90)}`).join(' ')} L690 440 C650 380 150 380 110 440 Z`;
  let s = `<path d="${foil}" fill="${lin([[0, '#f4f4f6'], [0.5, '#a8acb4'], [1, '#e6e8ec']], 0, 0, 1, 1)}"/>`;
  for (let i = 0; i < 16; i++) s += `<path d="M${f1(130 + R() * 540)} ${f1(450 + R() * 80)} l${f1((R() - 0.5) * 80)} ${f1(R() * 50)}" stroke="#7d828c" stroke-width="2" opacity="0.5"/>`;
  s += `<ellipse cx="400" cy="420" rx="230" ry="120" fill="${rad([[0, '#a8682e'], [1, '#5a3010']], 0.4, 0.3, 0.7)}"/>`;
  s += `<ellipse cx="400" cy="405" rx="185" ry="85" fill="${rad([[0, '#fff0a8'], [0.7, '#f6cf5a'], [1, '#d9a032']], 0.45, 0.4, 0.7)}"/>`;
  s += '<path d="M300 380 C330 330 380 350 400 330 C430 300 470 340 500 330 C530 350 510 400 470 410 C430 425 380 420 340 415 C300 410 285 400 300 380 Z" fill="#fffaf0"/>';
  s += '<path d="M310 410 C360 380 420 440 480 395" stroke="#c4321a" stroke-width="12" fill="none" stroke-linecap="round"/>';
  s += specks(R, 30, [300, 330, 520, 430], ['#3f8a2c', '#2d6a1c'], 2, 5, 0.9);
  return s;
}

function carbon() {
  const R = rng(191);
  let s = `<ellipse cx="400" cy="690" rx="230" ry="26" fill="#000" opacity="0.3" filter="${blur(12)}"/>`;
  for (let i = 0; i < 16; i++) {
    const x = 270 + R() * 260; const y = 185 + R() * 60;
    const pts = blobPts(x, y, 28 + R() * 24, 20 + R() * 16, { n: 6, jit: 0.3, R });
    s += `<path d="${smooth(pts)}" fill="${lin([[0, '#5a5a5e'], [1, '#141416']], 0, 0, 1, 1)}"/>`;
  }
  const bag = 'M200 250 L600 250 L640 660 C640 690 160 690 160 660 Z';
  s += `<path d="${bag}" fill="${lin([[0, '#8a5e32'], [0.2, '#c99a62'], [0.75, '#b8864e'], [1, '#7a5028']], 0, 0, 1, 0)}"/>`;
  s += '<path d="M190 250 L610 250 L606 300 L194 300 Z" fill="#a07444"/>';
  for (let i = 0; i < 12; i++) s += `<path d="M${f1(220 + R() * 360)} ${f1(320 + R() * 320)} l${f1((R() - 0.5) * 30)} ${f1(30 + R() * 50)}" stroke="#6e4a22" stroke-width="2" opacity="0.35"/>`;
  s += '<circle cx="400" cy="470" r="110" fill="#1a1a1a"/>';
  s += '<path d="M400 390 C460 440 480 490 450 540 C440 510 425 500 410 492 C414 518 404 540 380 552 C340 520 345 465 400 390 Z" fill="#d9361c"/><path d="M405 470 C425 495 428 520 412 538 C396 526 393 505 405 470 Z" fill="#ffb03a"/>';
  return s;
}

function glassHighlights(x1, y1, y2) {
  return `<path d="M${x1} ${y1} L${x1 + 8} ${y2}" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity="0.35"/>`;
}

function manzanilla() {
  let s = `<ellipse cx="400" cy="705" rx="120" ry="18" fill="#000" opacity="0.3" filter="${blur(8)}"/>`;
  s += '<ellipse cx="400" cy="690" rx="110" ry="20" fill="#e6eef2" opacity="0.85"/><rect x="392" y="500" width="16" height="190" fill="#e6eef2" opacity="0.85"/>';
  const bowl = 'M330 110 C315 250 300 380 330 450 C350 495 450 495 470 450 C500 380 485 250 470 110 Z';
  const wine = 'M318 300 C305 380 310 430 330 455 C352 495 448 495 470 455 C490 430 495 380 482 300 Z';
  s += `<path d="${bowl}" fill="#dfeaf0" opacity="0.25" stroke="#f4fafc" stroke-width="5"/>`;
  s += `<path d="${wine}" fill="${lin([[0, '#fff2b8'], [0.5, '#f1d77a'], [1, '#d9b24a']])}" opacity="0.92"/>`;
  s += '<ellipse cx="400" cy="300" rx="82" ry="12" fill="#fff8d8" opacity="0.9"/>';
  s += glassHighlights(345, 140, 430);
  return s;
}

function cerveza() {
  const bottle = 'M370 90 L430 90 L432 230 C432 270 500 300 500 360 L500 690 C500 712 300 712 300 690 L300 360 C300 300 368 270 368 230 Z';
  let s = `<ellipse cx="400" cy="712" rx="130" ry="16" fill="#000" opacity="0.3" filter="${blur(8)}"/>`;
  s += `<path d="${bottle}" fill="${lin([[0, '#2e1404'], [0.3, '#7a3e10'], [0.55, '#a35a1a'], [1, '#2e1404']], 0, 0, 1, 0)}"/>`;
  s += '<rect x="362" y="70" width="76" height="36" rx="8" fill="#d4a628"/><path d="M366 106 L434 106" stroke="#8a6a14" stroke-width="5"/>';
  s += '<rect x="300" y="440" width="200" height="160" fill="#f3e6cc"/><rect x="300" y="440" width="200" height="22" fill="#b8231a"/><rect x="300" y="578" width="200" height="22" fill="#b8231a"/>';
  s += '<path d="M400 485 C425 508 432 528 420 548 C414 534 408 529 402 525 C404 537 399 548 389 554 C372 540 375 515 400 485 Z" fill="#c8361c"/>';
  s += '<path d="M330 330 L332 680" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity="0.22"/><path d="M380 110 L382 240" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity="0.25"/>';
  return s;
}

function tinto() {
  const R = rng(211);
  const glass = 'M270 170 L530 170 L505 680 C505 700 295 700 295 680 Z';
  const liquid = 'M276 260 L524 260 L505 680 C505 700 295 700 295 680 Z';
  let s = `<ellipse cx="400" cy="705" rx="130" ry="16" fill="#000" opacity="0.3" filter="${blur(8)}"/>`;
  s += `<path d="${liquid}" fill="${lin([[0, '#c2213a'], [0.6, '#8a0f22'], [1, '#4a0610']])}"/>`;
  const c = clip(`<path d="${liquid}"/>`);
  s += `<g clip-path="${c}">`;
  [[330, 300, 12], [430, 330, -14], [370, 400, 20], [450, 450, 4]].forEach(([x, y, r]) => {
    s += `<rect x="${x - 40}" y="${y - 40}" width="80" height="80" rx="14" transform="rotate(${r} ${x} ${y})" fill="#ffffff" opacity="0.28" stroke="#fff" stroke-width="3"/>`;
  });
  s += specks(R, 30, [290, 300, 510, 680], ['#ffb8c4'], 2, 4, 0.5);
  s += '</g>';
  s += `<path d="${glass}" fill="#e6f2f6" opacity="0.12" stroke="#f4fafc" stroke-width="5"/>`;
  s += '<ellipse cx="400" cy="260" rx="124" ry="12" fill="#e0465c" opacity="0.8"/>';
  s += '<g transform="rotate(-20 520 190)"><circle cx="520" cy="190" r="70" fill="#f2c81e"/><circle cx="520" cy="190" r="60" fill="#fbe77a"/>';
  for (let i = 0; i < 8; i++) s += `<path d="M520 190 L${f1(520 + Math.cos((i * Math.PI) / 4) * 58)} ${f1(190 + Math.sin((i * Math.PI) / 4) * 58)}" stroke="#f2d23c" stroke-width="4"/>`;
  s += '</g>';
  s += glassHighlights(300, 200, 660);
  return s;
}

function refresco() {
  const R = rng(221);
  let s = `<ellipse cx="400" cy="705" rx="150" ry="18" fill="#000" opacity="0.3" filter="${blur(8)}"/>`;
  s += `<path d="M260 180 L540 180 L540 660 C540 700 260 700 260 660 Z" fill="${lin([[0, '#b8460a'], [0.25, '#ff8a2a'], [0.45, '#ffc078'], [0.65, '#f27a1a'], [1, '#8a3206']], 0, 0, 1, 0)}"/>`;
  s += '<path d="M260 470 C330 420 420 540 540 450 L540 560 C430 640 340 520 260 580 Z" fill="#fff4e0" opacity="0.92"/>';
  const c = clip('<path d="M260 180 L540 180 L540 660 C540 700 260 700 260 660 Z"/>');
  s += `<g clip-path="${c}">`;
  for (let i = 0; i < 18; i++) s += `<circle cx="${f1(280 + R() * 240)}" cy="${f1(220 + R() * 220)}" r="${f1(6 + R() * 16)}" fill="none" stroke="#fff" stroke-width="3" opacity="0.6"/>`;
  s += '</g>';
  s += `<path d="M262 180 C262 140 538 140 538 180 L530 160 C520 120 280 120 270 160 Z" fill="${lin([[0, '#9aa0a8'], [0.5, '#eef0f4'], [1, '#8a9098']], 0, 0, 1, 0)}"/>`;
  s += '<ellipse cx="400" cy="140" rx="128" ry="26" fill="#d6dae0"/><ellipse cx="400" cy="140" rx="112" ry="20" fill="#bfc4cc"/>';
  s += '<rect x="362" y="122" width="76" height="30" rx="14" fill="#9aa0a8"/><rect x="380" y="130" width="40" height="14" rx="7" fill="#d6dae0"/>';
  s += '<path d="M300 200 L300 650" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity="0.25"/>';
  return s;
}

// ---------------------------------------------------------------- portada
function portada() {
  const R = rng(999);
  const W = 1920; const H = 1080;
  let s = `<rect width="${W}" height="${H}" fill="${lin([[0, '#0c0907'], [0.6, '#140c08'], [1, '#2a0f06']])}"/>`;
  // brasas
  s += `<ellipse cx="1250" cy="1080" rx="1000" ry="260" fill="#ff5a14" opacity="0.5" filter="${blur(90)}"/>`;
  const hot = rad([[0, '#ffe39a'], [0.35, '#ff8a1e'], [0.8, '#b8300a'], [1, '#4a1006']], 0.5, 0.45, 0.6);
  const warm = rad([[0, '#ff9a3a'], [0.5, '#c2380c'], [1, '#2a0904']], 0.5, 0.45, 0.6);
  const dead = rad([[0, '#4a3a34'], [0.6, '#1e1410'], [1, '#0a0605']], 0.4, 0.35, 0.7);
  const glow = blur(14);
  let coals = '';
  for (let i = 0; i < 320; i++) {
    const y = 870 + Math.pow(R(), 0.7) * 240;
    const k = 0.6 + (y - 870) / 240;
    const x = 200 + R() * 1780;
    const pts = blobPts(x, y, (22 + R() * 30) * k, (14 + R() * 18) * k, { n: 7, jit: 0.28, R });
    const t = R();
    const fill = t > 0.55 ? hot : t > 0.25 ? warm : dead;
    if (fill === hot && R() > 0.6) coals += `<path d="${smooth(pts)}" fill="#ff7a1a" opacity="0.6" filter="${glow}"/>`;
    coals += `<path d="${smooth(pts)}" fill="${fill}"/>`;
  }
  // llamas
  let flames = '';
  for (let i = 0; i < 40; i++) {
    const x = 380 + R() * 1560; const h = 140 + R() * 380; const w = 30 + R() * 60; const y = 920;
    const tip = x + (R() - 0.5) * 80;
    const d = `M${f1(x - w)} ${y} C${f1(x - w * 1.1)} ${f1(y - h * 0.45)} ${f1(tip - w * 0.4)} ${f1(y - h * 0.7)} ${f1(tip)} ${f1(y - h)} C${f1(tip + w * 0.5)} ${f1(y - h * 0.65)} ${f1(x + w * 1.1)} ${f1(y - h * 0.4)} ${f1(x + w)} ${y} Z`;
    flames += `<path d="${d}" fill="${lin([[0, '#fff2b0', 0.0], [0.3, '#ffc23a', 0.85], [0.75, '#ff5a0a', 0.95], [1, '#c2200a', 1]])}" opacity="${f1(0.4 + R() * 0.5)}"/>`;
  }
  s += `<g filter="${blur(5)}">${flames}</g>`;
  // parrilla (barras horizontales con reflejo de las brasas)
  for (let i = 0; i < 6; i++) {
    const y = 700 + i * 34 + i * i * 3; const h = 7 + i * 1.6;
    s += `<rect x="0" y="${y}" width="${W}" height="${f1(h)}" rx="${f1(h / 2)}" fill="${lin([[0, '#56565c'], [0.45, '#1a1a1d'], [1, '#ff8a2a']])}"/>`;
  }
  s += coals;
  s += `<rect x="0" y="860" width="${W}" height="220" fill="#ff7a1a" opacity="0.12" filter="${blur(30)}"/>`;
  // comida en la parrilla
  s += place(cut({ seed: 11, rx: 300, ry: 210, rot: -8, fat: 0.08, colors: SEARED, grill: true, marble: 6 }), 1240, 640, 0.95, -6);
  s += place(chorizo(), 1640, 760, 0.6, 8);
  s += place(pinchoMoruno(), 880, 760, 0.6, -4);
  // chispas
  for (let i = 0; i < 90; i++) {
    const x = 400 + R() * 1520; const y = 80 + R() * 760; const r = 1.5 + R() * 3.5;
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${R() > 0.5 ? '#ffb347' : '#ff7a1a'}" opacity="${f1(0.4 + R() * 0.6)}"/>`;
  }
  // humo
  s += `<ellipse cx="1300" cy="260" rx="500" ry="180" fill="#5a4a40" opacity="0.18" filter="${blur(70)}"/>`;
  return { svg: s, W, H };
}

// ---------------------------------------------------------------- render
const ITEMS = {
  chuleton, entrecot, secreto, costillas, muslo,
  'burger-cruda': burgerCruda, 'burger-iberica': burgerIberica, burger,
  chorizo, morcilla, salchichas,
  'pincho-moruno': pinchoMoruno, brocheta,
  bandeja, 'bandeja-pinchos': bandejaPinchos,
  'salsa-bbq': salsaBbq, chimichurri, patata, carbon,
  manzanilla, cerveza, tinto, refresco,
};

async function render(name, body, W = 800, H = 800, opaque = false) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${DEFS.join('')}</defs>${body}</svg>`;
  let img = sharp(Buffer.from(svg), { density: 72 });
  if (!opaque) img = img.trim({ threshold: 1 }).extend({ top: 24, bottom: 24, left: 24, right: 24, background: { r: 0, g: 0, b: 0, alpha: 0 } });
  await img.png({ compressionLevel: 9 }).toFile(path.join(OUT, `${name}.png`));
  console.log('  ✓', `${name}.png`);
}

(async () => {
  console.log('Generando ilustraciones en', OUT);
  for (const [name, fn] of Object.entries(ITEMS)) {
    DEFS = []; N = 0;
    await render(name, fn());
  }
  DEFS = []; N = 0;
  const hero = portada();
  await render('portada', hero.svg, hero.W, hero.H, true);
})();
