'use strict';
// Catálogo (categorías y productos) guardado como un único documento JSON.
// Es una carta pequeña (decenas de platos), así que leerla entera es rápido,
// y cada cambio se guarda de forma atómica con updateDoc.
const store = require('./store');

const DOC = 'catalogo';
const empty = () => ({ seq: { category: 0, product: 0 }, categories: [], products: [] });
const now = () => new Date().toISOString();

const get = () => store.getDoc(DOC, null);
const exists = async () => (await get()) !== null;
const update = (fn) => store.updateDoc(DOC, empty(), fn);
const create = (catalog) => store.createDoc(DOC, catalog);
const replace = (catalog) => store.setDoc(DOC, catalog);

const byOrder = (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es');

function sortedCategories(cat) {
  return [...cat.categories].sort(byOrder);
}

/** Productos con el nombre de su categoría, en el orden de la carta. */
function productsView(cat) {
  const cats = new Map(cat.categories.map((c) => [c.id, c]));
  return cat.products
    .filter((p) => cats.has(p.category_id))
    .map((p) => ({ ...p, category: cats.get(p.category_id).name, _cat: cats.get(p.category_id).sort_order }))
    .sort((a, b) => a._cat - b._cat || byOrder(a, b))
    .map(({ _cat, ...p }) => p);
}

const sameName = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;

module.exports = { DOC, empty, now, get, exists, update, create, replace, sortedCategories, productsView, sameName };
