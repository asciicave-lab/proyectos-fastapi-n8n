'use strict';
// Datos iniciales: la carta real del bar, ilustraciones propias (carpeta
// demo-imagenes, generadas con scripts/generar-ilustraciones.js) y la foto de la terraza.
const fs = require('node:fs');
const path = require('node:path');
const settings = require('./settings');
const catalog = require('./catalog');
const { saveImage, deleteImage } = require('./images');
const config = require('./config');

const DEMO_DIR = path.join(config.ROOT, 'demo-imagenes');

// Carta 2026 de El Esquinazo. Los alérgenos siguen los iconos de la carta impresa.
const CATEGORIES = [
  ['Barbacoa', 'Carnes a la brasa.'],
  ['Plancha', 'Carnes, pescado y bocadillos a la plancha.'],
  ['Tapas frías', 'Por tapa o media ración.'],
  ['Entrantes', 'Ensaladas, tostas y platos para compartir.'],
  ['Fritos', 'Por tapa o media ración.'],
];

const T = 'tapa';
const M = '½ ración';
const R = 'ración';
const U = 'unidad';

// [categoría, nombre, descripción, precio, unidad, 2º precio, 2ª unidad, alérgenos, ilustración]
const PRODUCTS = [
  ['Barbacoa', 'Parrillada', '', 30, R, null, '', 'gluten', 'bandeja'],
  ['Barbacoa', 'Chuleta hembra gallega', '', 33, R, null, '', 'gluten', 'chuleton'],
  ['Barbacoa', 'Entrecot hembra gallega', '', 28, R, null, '', 'gluten', 'entrecot'],
  ['Barbacoa', 'Solomillo hembra gallega', '', 24, R, null, '', 'gluten', null],
  ['Barbacoa', 'Hamburguesa de ternera completa', '', 14, U, null, '', 'gluten,huevos', 'burger'],
  ['Barbacoa', 'Presa', '', 14, R, null, '', 'gluten', 'secreto'],
  ['Barbacoa', 'Lagartito', '', 14, R, null, '', 'gluten', null],

  ['Plancha', 'Costillas chuleteras de cerdo', '', 12, R, null, '', '', null],
  ['Plancha', 'Pinchitos de pollo', '', 12, R, null, '', '', 'brocheta'],
  ['Plancha', 'Solomillo «El Esquinazo»', '', 15, R, null, '', 'gluten,huevos', null],
  ['Plancha', 'Parrillada de verduras', '', 15, R, null, '', '', null],
  ['Plancha', 'Marrajo', '', 12, R, null, '', 'pescado,sulfitos', null],
  ['Plancha', 'Montadito de pollo o cerdo', '', 3.5, U, null, '', 'gluten', null],
  ['Plancha', 'Serranito de pollo o cerdo', '', 5, U, null, '', 'gluten', null],
  ['Plancha', 'Hamburguesa de pollo simple', '', 3.5, U, null, '', 'gluten,sesamo', null],
  ['Plancha', 'Hamburguesa de pollo completa', '', 6, U, null, '', 'gluten,huevos,sesamo', null],

  ['Tapas frías', 'Papas aliñás con melva', '', 3.5, T, 10, M, 'pescado', null],
  ['Tapas frías', 'Salpicón de marisco', '', 3.5, T, 10, M, 'crustaceos,pescado,sulfitos,moluscos', null],
  ['Tapas frías', 'Chipirones aliñaos', '', 4, T, 11, M, 'sulfitos,moluscos', null],
  ['Tapas frías', 'Huevas con mayonesa', '', 4, T, 11, M, 'huevos,pescado,sulfitos', null],
  ['Tapas frías', 'Ensaladilla de gambas', '', 3.5, T, 10, M, 'crustaceos,huevos,pescado,sulfitos,moluscos', null],
  ['Tapas frías', 'Boquerones en vinagre', '', 4, T, 11, M, 'gluten,huevos,pescado,sulfitos', null],
  ['Tapas frías', 'Salmorejo', '', 4, T, null, '', 'gluten,huevos,sulfitos', null],
  ['Tapas frías', 'Gildas', '', 1.5, U, null, '', 'pescado', null],
  ['Tapas frías', 'Cóctel de marisco', '', 5, T, null, '', 'crustaceos,huevos,pescado,sulfitos,moluscos', null],

  ['Entrantes', 'Ensalada de la casa mixta', '', 10, R, null, '', 'huevos,pescado,sulfitos', null],
  ['Entrantes', 'Ensalada de tomates, mozzarella y salsa verde', '', 12, R, null, '', 'lacteos,sulfitos', null],
  ['Entrantes', 'Tosta de jamón, salmorejo y aceite de oliva', '', 13, R, null, '', 'gluten,sulfitos', null],
  ['Entrantes', 'Tosta de roquefort y chicharrones', '', 12, R, null, '', 'gluten,lacteos', null],
  ['Entrantes', 'Tosta de brie y bacon', '', 12, R, null, '', 'gluten,lacteos', null],
  ['Entrantes', 'Revuelto campero', '', 13, R, null, '', 'gluten,huevos', null],
  ['Entrantes', 'Papas arrieras', '', 13, R, null, '', 'gluten,crustaceos,lacteos,sulfitos', null],
  ['Entrantes', 'Coquinas al ajillo', '', 14, R, null, '', 'sulfitos,moluscos', null],
  ['Entrantes', 'Langostinos con tomate y huevo', '', 14, R, null, '', 'gluten,crustaceos,huevos,sulfitos', null],
  ['Entrantes', 'Tabla de quesos', '', 14, R, null, '', 'lacteos,frutos_cascara', null],

  ['Fritos', 'Alitas de pollo', '', 12, M, null, '', 'gluten', null],
  ['Fritos', 'Croquetas de puchero', '', 3.5, T, 10, M, 'gluten,huevos,lacteos,apio', null],
  ['Fritos', 'Croquetas de gambas al ajillo', '', 3.5, T, 10, M, 'gluten,crustaceos,huevos,lacteos', null],
  ['Fritos', 'Lagrimitas de pollo', '', 4, T, 12, M, 'gluten,huevos', null],
  ['Fritos', 'Papas a la cerveza', '', 4, T, 10, M, 'gluten,huevos', null],
  ['Fritos', 'Capirotes de gambas', '', 4, T, 12, M, 'gluten,crustaceos,lacteos', null],
  ['Fritos', 'Chocos fritos', '', 14, M, null, '', 'gluten,moluscos,sulfitos', null],
  ['Fritos', 'Pavía de merluza', '', 12, M, null, '', 'gluten,huevos,pescado', null],
  ['Fritos', 'Empanadas argentinas', '', 12, M, null, '', 'gluten,huevos', null],
];

async function demoImage(name, preset, ext = 'png') {
  const file = path.join(DEMO_DIR, `${name}.${ext}`);
  if (!fs.existsSync(file)) return null;
  return saveImage(await fs.promises.readFile(file), preset);
}

/** Construye la carta inicial (y guarda sus imágenes). */
async function buildCarta() {
  const images = {};
  for (const name of new Set(PRODUCTS.map((p) => p[8]).filter(Boolean))) images[name] = await demoImage(name, 'product');
  const hero = await demoImage('portada', 'hero');
  const about = await demoImage('terraza', 'photo', 'jpg');

  const t = catalog.now();
  const cat = catalog.empty();
  const catIds = {};
  CATEGORIES.forEach(([name, description], i) => {
    cat.seq.category += 1;
    catIds[name] = cat.seq.category;
    cat.categories.push({ id: cat.seq.category, name, description, sort_order: i + 1, created_at: t });
  });
  PRODUCTS.forEach(([catName, name, description, price, unit, price2, unit2, allergens, img], i) => {
    const image = img ? images[img] : null;
    cat.seq.product += 1;
    cat.products.push({
      id: cat.seq.product, category_id: catIds[catName], name, description,
      price_cents: Math.round(price * 100), unit,
      price2_cents: price2 === null ? null : Math.round(price2 * 100), unit2, allergens,
      image: image?.filename ?? null, image_alpha: image?.hasAlpha ? 1 : 0,
      active: 1, sort_order: i + 1, created_at: t, updated_at: t,
    });
  });
  const imageSettings = {};
  if (hero) imageSettings.hero_image = hero.filename;
  if (about) imageSettings.about_image = about.filename;
  const newImages = [...Object.values(images), hero, about].filter(Boolean).map((i) => i.filename);
  return { cat, imageSettings, newImages };
}

/** Borra el catálogo y vuelve a cargar la carta inicial. */
async function seedDemo({ resetSettings = false } = {}) {
  const old = await catalog.get();
  const current = await settings.getAll();
  const { cat, imageSettings } = await buildCarta();
  await catalog.replace(cat);
  await settings.setMany(imageSettings, { replace: resetSettings });
  const stale = (old?.products || []).map((p) => p.image);
  if (imageSettings.hero_image) stale.push(current.hero_image);
  if (imageSettings.about_image) stale.push(current.about_image);
  if (resetSettings) stale.push(current.logo_image);
  await Promise.all(stale.filter(Boolean).map(deleteImage));
}

/** Carga la carta solo la primera vez que arranca la web. */
async function seedIfEmpty() {
  if (await catalog.exists()) return false;
  const { cat, imageSettings, newImages } = await buildCarta();
  if (!(await catalog.create(cat))) {
    // Otra instancia la ha cargado a la vez: se descartan las imágenes de esta.
    await Promise.all(newImages.map(deleteImage));
    return false;
  }
  await settings.setMany(imageSettings);
  return true;
}

module.exports = { seedDemo, seedIfEmpty };
