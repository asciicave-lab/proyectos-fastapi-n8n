'use strict';
// Convierte los datos de la versión anterior (base de datos SQLite en
// datos/esquinazo.db) al formato actual. Se hace una sola vez y de forma
// automática al arrancar; la base antigua se renombra a esquinazo.db.migrada
// y no se borra, por si hiciera falta volver atrás.
// Solo se usa en tu PC: en Netlify no existe ese archivo.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const store = require('./store');
const catalog = require('./catalog');

const toIso = (sqliteDate) => (sqliteDate ? new Date(`${String(sqliteDate).replace(' ', 'T')}Z`).toISOString() : new Date().toISOString());

async function migrateFromSqlite() {
  const file = path.join(config.dataDir, 'esquinazo.db');
  if (config.onNetlify || !fs.existsSync(file) || (await catalog.exists())) return false;

  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const cols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
    const has = (c) => cols.includes(c);
    const categories = db.prepare('SELECT id, name, description, sort_order, created_at FROM categories').all()
      .map((c) => ({ ...c, created_at: toIso(c.created_at) }));
    const products = db.prepare('SELECT * FROM products').all().map((p) => ({
      id: p.id, category_id: p.category_id, name: p.name, description: p.description,
      price_cents: p.price_cents, unit: p.unit,
      price2_cents: has('price2_cents') ? p.price2_cents : null,
      unit2: has('unit2') ? p.unit2 : '',
      allergens: has('allergens') ? p.allergens : '',
      image: p.image || null, image_alpha: p.image_alpha ? 1 : 0, active: p.active ? 1 : 0,
      sort_order: p.sort_order, created_at: toIso(p.created_at), updated_at: toIso(p.updated_at),
    }));
    const settingsRows = db.prepare('SELECT key, value FROM settings').all();
    const users = db.prepare('SELECT id, username, password_hash, created_at, updated_at FROM users').all()
      .map((u) => ({ ...u, created_at: toIso(u.created_at), updated_at: toIso(u.updated_at) }));

    const max = (list) => list.reduce((m, x) => Math.max(m, x.id), 0);
    if (users.length && !(await store.getDoc('usuarios'))) {
      await store.setDoc('usuarios', { seq: max(users), users });
    }
    const settings = Object.fromEntries(settingsRows.filter((r) => r.key !== 'demo_loaded').map((r) => [r.key, r.value]));
    await store.setDoc('ajustes', settings);
    // El catálogo se guarda el último: es lo que indica que la migración terminó.
    await store.setDoc(catalog.DOC, {
      seq: { category: max(categories), product: max(products) }, categories, products,
    });
  } finally {
    db.close();
  }
  for (const ext of ['', '-wal', '-shm']) {
    try { fs.renameSync(`${file}${ext}`, `${file}${ext}.migrada`); } catch { /* puede no existir */ }
  }
  return true;
}

module.exports = { migrateFromSqlite };
