'use strict';
// Los 14 alérgenos de declaración obligatoria (Reglamento UE 1169/2011).
const ALLERGENS = [
  ['gluten', 'Gluten'],
  ['crustaceos', 'Crustáceos'],
  ['huevos', 'Huevos'],
  ['pescado', 'Pescado'],
  ['cacahuetes', 'Cacahuetes'],
  ['soja', 'Soja'],
  ['lacteos', 'Lácteos'],
  ['frutos_cascara', 'Frutos de cáscara'],
  ['apio', 'Apio'],
  ['mostaza', 'Mostaza'],
  ['sesamo', 'Sésamo'],
  ['sulfitos', 'Sulfitos'],
  ['altramuces', 'Altramuces'],
  ['moluscos', 'Moluscos'],
];
const KEYS = new Set(ALLERGENS.map(([k]) => k));

/** Acepta una lista o un texto "gluten,huevos" y devuelve solo claves válidas, en orden. */
function normalize(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  const wanted = new Set(list.map((v) => String(v).trim()).filter((v) => KEYS.has(v)));
  return ALLERGENS.map(([k]) => k).filter((k) => wanted.has(k)).join(',');
}

module.exports = { ALLERGENS, normalize };
