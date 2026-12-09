'use strict';
// API privada del panel de administración. Todas las rutas (salvo el login)
// exigen sesión, y las que modifican datos exigen además el token CSRF.
const express = require('express');
const catalog = require('../catalog');
const auth = require('../auth');
const settings = require('../settings');
const backup = require('../backup');
const v = require('../validate');
const { upload, saveImage, deleteImage } = require('../images');
const { HttpError, wrap } = require('../errors');
const allergens = require('../allergens');

const router = express.Router();

// ---------- Sesión ----------
router.post('/login', wrap(async (req, res) => {
  const username = String(req.body?.username ?? '').trim().slice(0, 60);
  const password = String(req.body?.password ?? '').slice(0, 200);
  if (!username || !password) throw new HttpError(400, 'Escribe tu usuario y tu contraseña.');
  res.json(await auth.login(req, res, username, password));
}));

router.use(auth.requireAuth);

router.get('/session', (req, res) => {
  res.json({ user: req.session.user, csrf: req.session.csrf });
});

router.post('/logout', wrap(async (req, res) => {
  await auth.destroySession(req, res);
  res.json({ ok: true });
}));

router.post('/password', wrap(async (req, res) => {
  await auth.changePassword(req.session.user.id, req.body?.current, req.body?.next, req.session.tokenHash);
  res.json({ ok: true });
}));

// ---------- Resumen ----------
const LIST_FIELDS = ['id', 'name', 'price_cents', 'unit', 'image', 'image_alpha', 'active', 'category'];
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

router.get('/stats', wrap(async (req, res) => {
  const cat = (await catalog.get()) || catalog.empty();
  const products = catalog.productsView(cat);
  const active = products.filter((p) => p.active).length;
  const latest = [...products]
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)) || b.id - a.id)
    .slice(0, 5).map((p) => pick(p, LIST_FIELDS));
  res.json({
    products: products.length, activeProducts: active, inactiveProducts: products.length - active,
    withoutImage: products.filter((p) => !p.image).length, categories: cat.categories.length, latest,
  });
}));

// ---------- Categorías ----------
function categoryList(cat) {
  return catalog.sortedCategories(cat).map((c) => ({
    id: c.id, name: c.name, description: c.description, sort_order: c.sort_order,
    product_count: cat.products.filter((p) => p.category_id === c.id).length,
  }));
}

function readCategory(body) {
  const errors = {};
  const name = v.text(body?.name, { field: 'name', label: 'El nombre', max: 50, required: true }, errors);
  const description = v.text(body?.description, { field: 'description', label: 'La descripción', max: 200 }, errors);
  v.throwIfErrors(errors);
  return { name, description };
}

function checkUniqueCategory(cat, name, exceptId) {
  if (cat.categories.some((c) => c.id !== exceptId && catalog.sameName(c.name, name))) {
    throw new HttpError(409, 'Ya existe una categoría con ese nombre.', { name: 'Nombre repetido.' });
  }
}

function findCategory(cat, id) {
  const c = cat.categories.find((x) => x.id === id);
  if (!c) throw new HttpError(404, 'La categoría no existe.');
  return c;
}

router.get('/categories', wrap(async (req, res) => res.json(categoryList((await catalog.get()) || catalog.empty()))));

router.post('/categories', wrap(async (req, res) => {
  const data = readCategory(req.body);
  let id;
  await catalog.update((cat) => {
    checkUniqueCategory(cat, data.name);
    cat.seq.category += 1;
    id = cat.seq.category;
    const next = Math.max(0, ...cat.categories.map((c) => c.sort_order)) + 1;
    cat.categories.push({ id, ...data, sort_order: next, created_at: catalog.now() });
    return cat;
  });
  res.status(201).json({ id });
}));

router.put('/categories/:id', wrap(async (req, res) => {
  const id = v.id(req.params.id);
  const data = readCategory(req.body);
  await catalog.update((cat) => {
    const c = findCategory(cat, id);
    checkUniqueCategory(cat, data.name, id);
    Object.assign(c, data);
    return cat;
  });
  res.json({ ok: true });
}));

router.post('/categories/order', wrap(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(v.id) : null;
  await catalog.update((cat) => {
    const existing = cat.categories.map((c) => c.id);
    if (!ids || ids.length !== existing.length || new Set(ids).size !== ids.length || !ids.every((i) => existing.includes(i))) {
      throw new HttpError(400, 'El nuevo orden no es válido. Recarga la página.');
    }
    ids.forEach((id, i) => { findCategory(cat, id).sort_order = i + 1; });
    return cat;
  });
  res.json({ ok: true });
}));

router.delete('/categories/:id', wrap(async (req, res) => {
  const id = v.id(req.params.id);
  await catalog.update((cat) => {
    findCategory(cat, id);
    const count = cat.products.filter((p) => p.category_id === id).length;
    if (count > 0) {
      throw new HttpError(409, `No se puede eliminar: tiene ${count} producto(s). Muévelos a otra categoría o elimínalos antes.`);
    }
    cat.categories = cat.categories.filter((c) => c.id !== id);
    return cat;
  });
  res.json({ ok: true });
}));

// ---------- Productos ----------
const PRODUCT_FIELDS = ['id', 'category_id', 'category', 'name', 'description', 'price_cents', 'unit',
  'price2_cents', 'unit2', 'allergens', 'image', 'image_alpha', 'active', 'updated_at'];

// Búsqueda sin distinguir mayúsculas ni tildes ("salpicon" encuentra "Salpicón").
const fold = (text) => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

router.get('/products', wrap(async (req, res) => {
  const cat = (await catalog.get()) || catalog.empty();
  let list = catalog.productsView(cat);
  const q = fold(String(req.query.q ?? '').trim().slice(0, 80));
  if (q) list = list.filter((p) => fold(p.name).includes(q) || fold(p.description).includes(q));
  if (req.query.category) { const c = v.id(req.query.category); list = list.filter((p) => p.category_id === c); }
  if (req.query.status === 'active') list = list.filter((p) => p.active);
  if (req.query.status === 'inactive') list = list.filter((p) => !p.active);
  res.json(list.map((p) => pick(p, PRODUCT_FIELDS)));
}));

function viewProduct(cat, id) {
  const p = catalog.productsView(cat).find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'El producto no existe.');
  return pick(p, PRODUCT_FIELDS);
}

router.get('/products/:id', wrap(async (req, res) => {
  res.json(viewProduct((await catalog.get()) || catalog.empty(), v.id(req.params.id)));
}));

function readProduct(body, cat) {
  const errors = {};
  const data = {
    name: v.text(body.name, { field: 'name', label: 'El nombre', max: 80, required: true }, errors),
    description: v.text(body.description, { field: 'description', label: 'La descripción', max: 1000, multiline: true }, errors),
    price_cents: v.price(body.price, 'price', errors),
    unit: v.text(body.unit, { field: 'unit', label: 'La unidad de venta', max: 20, required: true }, errors)
      .replace(/^€\s*\/\s*/, ''),
    price2_cents: v.optionalPrice(body.price2, 'price2', errors),
    unit2: v.text(body.unit2, { field: 'unit2', label: 'La unidad del segundo precio', max: 20 }, errors)
      .replace(/^€\s*\/\s*/, ''),
    allergens: allergens.normalize(body.allergens),
    active: v.bool(body.active) ? 1 : 0,
    category_id: Number(body.category_id),
  };
  if (data.price2_cents !== null && !data.unit2) errors.unit2 = 'Indica a qué corresponde el segundo precio (por ejemplo, ½ ración).';
  if (data.price2_cents === null) data.unit2 = '';
  if (!cat.categories.some((c) => c.id === data.category_id)) errors.category_id = 'Elige una categoría.';
  v.throwIfErrors(errors);
  return data;
}

function checkCategoryExists(cat, id) {
  if (!cat.categories.some((c) => c.id === id)) {
    throw new HttpError(400, 'Revisa los campos marcados.', { category_id: 'Elige una categoría.' });
  }
}

function findProduct(cat, id) {
  const p = cat.products.find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'El producto no existe.');
  return p;
}

const productUpload = upload.single('image');

router.post('/products', productUpload, wrap(async (req, res) => {
  const data = readProduct(req.body || {}, (await catalog.get()) || catalog.empty());
  const img = req.file ? await saveImage(req.file.buffer, 'product') : null;
  let id;
  try {
    await catalog.update((cat) => {
      checkCategoryExists(cat, data.category_id);
      cat.seq.product += 1;
      id = cat.seq.product;
      const next = Math.max(0, ...cat.products.filter((p) => p.category_id === data.category_id).map((p) => p.sort_order)) + 1;
      const t = catalog.now();
      cat.products.push({
        id, ...data, image: img?.filename ?? null, image_alpha: img?.hasAlpha ? 1 : 0,
        sort_order: next, created_at: t, updated_at: t,
      });
      return cat;
    });
  } catch (err) {
    if (img) await deleteImage(img.filename);
    throw err;
  }
  res.status(201).json({ id });
}));

router.put('/products/:id', productUpload, wrap(async (req, res) => {
  const id = v.id(req.params.id);
  const before = (await catalog.get()) || catalog.empty();
  findProduct(before, id);
  const data = readProduct(req.body || {}, before);
  const img = req.file ? await saveImage(req.file.buffer, 'product') : null;
  const removeImage = !img && v.bool(req.body.remove_image);
  let oldImage = null;
  try {
    await catalog.update((cat) => {
      const p = findProduct(cat, id);
      checkCategoryExists(cat, data.category_id);
      oldImage = (img || removeImage) ? p.image : null;
      Object.assign(p, data, { updated_at: catalog.now() });
      if (img) Object.assign(p, { image: img.filename, image_alpha: img.hasAlpha ? 1 : 0 });
      else if (removeImage) Object.assign(p, { image: null, image_alpha: 0 });
      return cat;
    });
  } catch (err) {
    if (img) await deleteImage(img.filename);
    throw err;
  }
  if (oldImage) await deleteImage(oldImage);
  res.json({ ok: true });
}));

// Cambios rápidos desde el listado: activar/desactivar y precio.
router.patch('/products/:id', wrap(async (req, res) => {
  const id = v.id(req.params.id);
  const changes = {};
  const errors = {};
  if (req.body?.active !== undefined) changes.active = v.bool(req.body.active) ? 1 : 0;
  if (req.body?.price !== undefined) changes.price_cents = v.price(req.body.price, 'price', errors);
  v.throwIfErrors(errors);
  if (!Object.keys(changes).length) throw new HttpError(400, 'No hay cambios que guardar.');
  const cat = await catalog.update((c) => {
    Object.assign(findProduct(c, id), changes, { updated_at: catalog.now() });
    return c;
  });
  res.json(viewProduct(cat, id));
}));

router.delete('/products/:id', wrap(async (req, res) => {
  const id = v.id(req.params.id);
  let image = null;
  await catalog.update((cat) => {
    image = findProduct(cat, id).image;
    cat.products = cat.products.filter((p) => p.id !== id);
    return cat;
  });
  await deleteImage(image);
  res.json({ ok: true });
}));

// ---------- Datos generales ----------
router.get('/settings', wrap(async (req, res) => res.json(await settings.getAll())));

// Copia de seguridad de la carta y los datos del negocio (ver src/backup.js).
router.get('/copia', wrap(async (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  res.set('Content-Disposition', `attachment; filename="copia-esquinazo-${day}.json"`);
  res.type('application/json').send(JSON.stringify(await backup.exportBackup(), null, 2));
}));
router.post('/copia', wrap(async (req, res) => res.json(await backup.restoreBackup(req.body))));
router.get('/allergens', (req, res) => res.json(allergens.ALLERGENS.map(([key, name]) => ({ key, name }))));

const settingsUpload = upload.fields([
  { name: 'hero_image', maxCount: 1 }, { name: 'logo_image', maxCount: 1 }, { name: 'about_image', maxCount: 1 },
]);

router.put('/settings', settingsUpload, wrap(async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const values = {};
  for (const [key, def] of Object.entries(settings.FIELDS)) {
    if (def.type === 'url') values[key] = v.url(body[key], key, def.label, errors);
    else if (def.type === 'phone') values[key] = v.phone(body[key], key, errors);
    else values[key] = v.text(body[key], { field: key, label: def.label, max: def.max, required: def.required, multiline: def.multiline }, errors);
  }
  v.throwIfErrors(errors);

  const current = await settings.getAll();
  const saved = [];
  const toDelete = [];
  try {
    for (const [key, preset] of [['hero_image', 'hero'], ['logo_image', 'logo'], ['about_image', 'photo']]) {
      const file = req.files?.[key]?.[0];
      if (file) {
        const img = await saveImage(file.buffer, preset);
        saved.push(img.filename);
        values[key] = img.filename;
        if (current[key]) toDelete.push(current[key]);
      } else if (v.bool(body[`remove_${key}`])) {
        values[key] = '';
        if (current[key]) toDelete.push(current[key]);
      }
    }
    const result = await settings.setMany(values);
    await Promise.all(toDelete.map(deleteImage));
    res.json(result);
  } catch (err) {
    await Promise.all(saved.map(deleteImage));
    throw err;
  }
}));

module.exports = router;
