'use strict';
// Copia de seguridad de la carta y los datos del negocio (sin usuarios ni
// contraseñas). Se descarga desde el panel (Mi cuenta) como un archivo JSON y se
// puede volver a cargar para deshacer, por ejemplo, un plato borrado sin querer.
// Las fotos no van dentro del archivo: siguen en el almacenamiento de la web. Si
// una foto ya no existe al restaurar, el plato queda sin foto.
const catalog = require('./catalog');
const settings = require('./settings');
const store = require('./store');
const v = require('./validate');
const allergens = require('./allergens');
const { HttpError } = require('./errors');

const FORMAT = 'esquinazo-copia';
const VERSION = 1;

async function exportBackup() {
  const cat = (await catalog.get()) || catalog.empty();
  return {
    formato: FORMAT,
    version: VERSION,
    fecha: new Date().toISOString(),
    catalogo: cat,
    ajustes: await settings.getAll(),
  };
}

const bad = (detail) => new HttpError(400, `El archivo de copia no es válido: ${detail}`);
const isInt = (n, min = 0) => Number.isInteger(n) && n >= min && n <= 1e9;
const str = (value, max, what) => {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw bad(what);
  return value;
};
const ALLERGEN_KEYS = new Set(allergens.ALLERGENS.map(([key]) => key));

async function existingImage(name) {
  if (!name) return null;
  if (typeof name !== 'string') throw bad('nombre de imagen');
  return (await store.getImage(name)) ? name : null;
}

/** Comprueba y limpia el catálogo de una copia (solo campos conocidos). */
async function readCatalog(raw) {
  if (!raw || !Array.isArray(raw.categories) || !Array.isArray(raw.products)) throw bad('falta la carta');
  if (raw.categories.length > 200 || raw.products.length > 2000) throw bad('demasiados elementos');
  const categories = raw.categories.map((c) => {
    if (!c || !isInt(c.id, 1) || !isInt(c.sort_order)) throw bad('categoría');
    const name = str(c.name, 50, 'nombre de categoría').trim();
    if (!name) throw bad('categoría sin nombre');
    return { id: c.id, name, description: str(c.description, 200, 'descripción de categoría'), sort_order: c.sort_order };
  });
  const catIds = new Set(categories.map((c) => c.id));
  if (catIds.size !== categories.length) throw bad('categorías repetidas');
  const products = [];
  for (const p of raw.products) {
    if (!p || !isInt(p.id, 1) || !catIds.has(p.category_id) || !isInt(p.price_cents) || !isInt(p.sort_order)) throw bad('plato');
    if (p.price2_cents !== null && p.price2_cents !== undefined && !isInt(p.price2_cents)) throw bad('segundo precio');
    const name = str(p.name, 80, 'nombre de plato').trim();
    if (!name) throw bad('plato sin nombre');
    const allergenList = str(p.allergens, 300, 'alérgenos').split(',').filter((k) => ALLERGEN_KEYS.has(k));
    const image = await existingImage(p.image);
    products.push({
      id: p.id,
      category_id: p.category_id,
      name,
      description: str(p.description, 1000, 'descripción de plato'),
      price_cents: p.price_cents,
      unit: str(p.unit, 20, 'unidad'),
      price2_cents: p.price2_cents ?? null,
      unit2: str(p.unit2, 20, 'segunda unidad'),
      allergens: allergenList.join(','),
      active: p.active ? 1 : 0,
      image,
      image_alpha: image && p.image_alpha ? 1 : 0,
      sort_order: p.sort_order,
      created_at: str(p.created_at, 40, 'fecha'),
      updated_at: str(p.updated_at, 40, 'fecha'),
    });
  }
  if (new Set(products.map((p) => p.id)).size !== products.length) throw bad('platos repetidos');
  const maxId = (list) => list.reduce((m, x) => Math.max(m, x.id), 0);
  return {
    seq: {
      category: Math.max(maxId(categories), Number(raw.seq?.category) || 0),
      product: Math.max(maxId(products), Number(raw.seq?.product) || 0),
    },
    categories,
    products,
  };
}

/** Comprueba los datos del negocio con las mismas reglas que el formulario. */
async function readSettings(raw) {
  if (!raw || typeof raw !== 'object') throw bad('faltan los datos del negocio');
  const errors = {};
  const values = {};
  for (const [key, def] of Object.entries(settings.FIELDS)) {
    if (def.type === 'url') values[key] = v.url(raw[key], key, def.label, errors);
    else if (def.type === 'phone') values[key] = v.phone(raw[key], key, errors);
    else values[key] = v.text(raw[key], { field: key, label: def.label, max: def.max, multiline: def.multiline }, errors);
  }
  if (Object.keys(errors).length) throw bad(Object.values(errors)[0]);
  for (const key of settings.IMAGE_KEYS) values[key] = (await existingImage(raw[key])) || '';
  return values;
}

/** Sustituye la carta y los datos del negocio por los de la copia. */
async function restoreBackup(data) {
  if (!data || data.formato !== FORMAT || data.version !== VERSION) throw bad('no es una copia de esta web');
  const cat = await readCatalog(data.catalogo);
  const values = await readSettings(data.ajustes);
  await catalog.replace(cat);
  await settings.setMany(values);
  return { categories: cat.categories.length, products: cat.products.length };
}

module.exports = { exportBackup, restoreBackup };
