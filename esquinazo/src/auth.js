'use strict';
// Autenticación del panel: contraseñas con bcrypt, sesiones guardadas en el
// almacenamiento (solo se guarda el hash del token), protección CSRF y límite
// de intentos de login contra ataques de fuerza bruta (también guardado, para
// que funcione igual en Netlify, donde cada petición puede ir a otra máquina).
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');
const config = require('./config');
const { HttpError, wrap } = require('./errors');

const COOKIE = 'esq_sid';
const BCRYPT_COST = 12;
const MIN_PASSWORD = 10;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_COST);
}

function validateNewPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  }
  if (password.length > 72) return 'La contraseña no puede superar los 72 caracteres.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'La contraseña debe combinar letras y números.';
  }
  return null;
}

// ---------- Usuarios ----------
const USERS = 'usuarios';
const emptyUsers = () => ({ seq: 0, users: [] });
const sameUser = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;

async function listUsers() {
  return (await store.getDoc(USERS, emptyUsers())).users;
}

async function findUser(username) {
  return (await listUsers()).find((u) => sameUser(u.username, username)) || null;
}

/** Crea el primer usuario solo si todavía no hay ninguno. Devuelve true si lo crea. */
async function createFirstUser(username, passwordHash) {
  const t = new Date().toISOString();
  return store.createDoc(USERS, {
    seq: 1, users: [{ id: 1, username, password_hash: passwordHash, created_at: t, updated_at: t }],
  });
}

/** Cambia la contraseña (o crea el usuario si no existe). Devuelve el usuario. */
async function upsertUserPassword(username, passwordHash) {
  let saved;
  await store.updateDoc(USERS, emptyUsers(), (doc) => {
    const t = new Date().toISOString();
    let user = doc.users.find((u) => sameUser(u.username, username));
    if (user) Object.assign(user, { password_hash: passwordHash, updated_at: t });
    else {
      doc.seq += 1;
      user = { id: doc.seq, username, password_hash: passwordHash, created_at: t, updated_at: t };
      doc.users.push(user);
    }
    saved = user;
    return doc;
  });
  return saved;
}

// ---------- Cookies ----------
function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    try { out[key] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignorar */ }
  }
  return out;
}

function setSessionCookie(res, token, maxAgeSeconds) {
  const parts = [
    `${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`,
  ];
  if (config.cookieSecure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

// ---------- Sesiones ----------
const sessionKey = (tokenHash) => `sesiones/${tokenHash}`;

async function createSession(res, userId) {
  const token = randomToken();
  const csrf = randomToken();
  const maxAge = config.sessionHours * 3600;
  await store.setDoc(sessionKey(sha256(token)), { user_id: userId, csrf, expires_at: Date.now() + maxAge * 1000 });
  setSessionCookie(res, token, maxAge);
  return csrf;
}

async function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token && token.length <= 100) await store.deleteDoc(sessionKey(sha256(token)));
  setSessionCookie(res, '', 0);
}

async function loadSession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token || token.length > 100) return null;
  const tokenHash = sha256(token);
  const session = await store.getDoc(sessionKey(tokenHash));
  if (!session) return null;
  if (session.expires_at < Date.now()) {
    await store.deleteDoc(sessionKey(tokenHash));
    return null;
  }
  const user = (await listUsers()).find((u) => u.id === session.user_id);
  if (!user) return null;
  return { tokenHash, csrf: session.csrf, user: { id: user.id, username: user.username } };
}

/** Borra las sesiones caducadas (o todas las de un usuario salvo una). */
async function purgeSessions({ userId, keep } = {}) {
  const keys = await store.listDocs('sesiones');
  await Promise.all(keys.map(async (key) => {
    const hash = key.slice('sesiones/'.length);
    if (hash === keep) return;
    const s = await store.getDoc(key);
    if (!s || s.expires_at < Date.now() || (userId !== undefined && s.user_id === userId)) await store.deleteDoc(key);
  }));
}

// ---------- Middlewares ----------
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Rechaza peticiones que modifican datos desde otro origen (defensa CSRF extra). */
function sameOrigin(req, res, next) {
  if (!UNSAFE.has(req.method)) return next();
  const source = req.headers.origin || req.headers.referer;
  if (!source) return next(); // clientes sin cabecera: los protege el token CSRF
  // En Netlify, el dominio público lo pasa la función en x-esq-host (ver netlify/functions/app.mjs).
  const host = config.onNetlify ? req.headers['x-esq-host'] : req.headers.host;
  try {
    if (host && new URL(source).host === host) return next();
  } catch { /* cae al error */ }
  next(new HttpError(403, 'Origen de la petición no permitido.'));
}

/** Exige sesión iniciada; en métodos que modifican, exige además el token CSRF. */
const requireAuth = wrap(async (req, res, next) => {
  const session = await loadSession(req);
  if (!session) throw new HttpError(401, 'Tu sesión ha caducado. Vuelve a iniciar sesión.');
  if (UNSAFE.has(req.method) && !safeEqual(req.get('x-csrf-token') || '', session.csrf)) {
    throw new HttpError(403, 'Token de seguridad no válido. Recarga la página.');
  }
  req.session = session;
  next();
});

/** Para las páginas HTML del panel: si no hay sesión, redirige al login. */
const requireAuthPage = wrap(async (req, res, next) => {
  if (await loadSession(req)) return next();
  res.redirect(302, '/admin/login');
});

// ---------- Límite de intentos (fuerza bruta) ----------
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 10;
const MAX_PER_USER = 5;
const attemptKey = (key) => `intentos/${sha256(key)}`;
const fresh = (now) => ({ count: 0, first: now, lockedUntil: 0 });

function current(entry, now) {
  if (!entry || (now - entry.first > WINDOW_MS && (!entry.lockedUntil || entry.lockedUntil < now))) return fresh(now);
  return entry;
}

const limitKeys = (ip, username) => [[`ip:${ip}`, MAX_PER_IP], [`user:${username.toLowerCase()}`, MAX_PER_USER]];

async function checkLoginAllowed(ip, username) {
  const now = Date.now();
  for (const [key] of limitKeys(ip, username)) {
    const entry = current(await store.getDoc(attemptKey(key)), now);
    if (entry.lockedUntil > now) {
      const minutes = Math.ceil((entry.lockedUntil - now) / 60000);
      throw new HttpError(429, `Demasiados intentos fallidos. Espera ${minutes} minuto(s) e inténtalo de nuevo.`);
    }
  }
}

async function registerFailure(ip, username) {
  await Promise.all(limitKeys(ip, username).map(([key, max]) => store.updateDoc(attemptKey(key), null, (entry) => {
    const now = Date.now();
    const e = current(entry, now);
    e.count += 1;
    if (e.count >= max) e.lockedUntil = now + WINDOW_MS;
    return e;
  })));
}

async function clearFailures(ip, username) {
  await Promise.all(limitKeys(ip, username).map(([key]) => store.deleteDoc(attemptKey(key))));
}

/** Borra los registros de intentos ya caducados. */
async function purgeAttempts() {
  const now = Date.now();
  const keys = await store.listDocs('intentos');
  await Promise.all(keys.map(async (key) => {
    const e = await store.getDoc(key);
    if (!e || (now - e.first > WINDOW_MS && e.lockedUntil < now)) await store.deleteDoc(key);
  }));
}

// Limpieza periódica cuando la web corre como servidor normal. En Netlify se hace al iniciar sesión.
if (!config.onNetlify) {
  setInterval(() => { purgeSessions().catch(() => {}); purgeAttempts().catch(() => {}); }, 10 * 60 * 1000).unref();
}

// Hash ficticio para que el tiempo de respuesta no revele si el usuario existe.
let dummyHash;
const getDummyHash = () => (dummyHash ??= bcrypt.hash(randomToken(), BCRYPT_COST));

/** IP real del visitante (en Netlify llega en una cabecera propia que no se puede falsificar). */
function clientIp(req) {
  if (config.onNetlify) return String(req.headers['x-nf-client-connection-ip'] || req.ip || 'desconocida');
  return req.ip || 'desconocida';
}

async function login(req, res, username, password) {
  const ip = clientIp(req);
  await checkLoginAllowed(ip, username);
  const user = await findUser(username);
  const ok = await bcrypt.compare(password, user ? user.password_hash : await getDummyHash());
  if (!user || !ok) {
    await registerFailure(ip, username);
    // Pequeña espera para frenar ataques automatizados.
    await new Promise((r) => setTimeout(r, 400));
    throw new HttpError(401, 'Usuario o contraseña incorrectos.');
  }
  await clearFailures(ip, username);
  const csrf = await createSession(res, user.id);
  if (config.onNetlify) await Promise.all([purgeSessions(), purgeAttempts()]).catch(() => {});
  return { user: { id: user.id, username: user.username }, csrf };
}

async function changePassword(userId, currentPassword, next, keepTokenHash) {
  const user = (await listUsers()).find((u) => u.id === userId);
  if (!user || !(await bcrypt.compare(String(currentPassword || ''), user.password_hash))) {
    throw new HttpError(400, 'La contraseña actual no es correcta.', { current: 'Contraseña incorrecta.' });
  }
  const problem = validateNewPassword(next);
  if (problem) throw new HttpError(400, problem, { next: problem });
  await upsertUserPassword(user.username, await hashPassword(next));
  // Cierra las demás sesiones abiertas de este usuario.
  await purgeSessions({ userId, keep: keepTokenHash });
}

module.exports = {
  COOKIE, hashPassword, validateNewPassword, sameOrigin, requireAuth, requireAuthPage,
  login, destroySession, loadSession, changePassword, randomToken,
  listUsers, findUser, createFirstUser, upsertUserPassword, purgeSessions,
};
