'use strict';
// API pública: solo lectura del catálogo activo.
const express = require('express');
const catalog = require('../catalog');
const settings = require('../settings');
const { ALLERGENS } = require('../allergens');
const { wrap } = require('../errors');

const router = express.Router();

const PUBLIC_FIELDS = ['id', 'category_id', 'name', 'description', 'price_cents', 'unit', 'price2_cents', 'unit2',
  'allergens', 'image', 'image_alpha'];

router.get('/catalogo', wrap(async (req, res) => {
  const [cat, s] = await Promise.all([catalog.get(), settings.getAll()]);
  const all = cat || catalog.empty();
  const products = catalog.productsView(all).filter((p) => p.active)
    .map((p) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, p[k]])));
  const used = new Set(products.map((p) => p.category_id));
  const categories = catalog.sortedCategories(all).filter((c) => used.has(c.id))
    .map(({ id, name, description }) => ({ id, name, description }));
  res.set('Cache-Control', 'no-cache');
  res.json({ settings: s, categories, products, allergens: Object.fromEntries(ALLERGENS) });
}));

module.exports = router;
