'use strict';
// Datos generales del negocio (editables desde el panel).
const store = require('./store');

const DOC = 'ajustes';

const FIELDS = {
  business_name: { label: 'El nombre del negocio', max: 60, required: true, default: 'El Esquinazo' },
  business_tagline: { label: 'El subtítulo de la marca', max: 80, default: 'Chiringuito · Carnes a la brasa' },
  hero_title: { label: 'El título principal', max: 60, required: true, default: 'EL SABOR DEL FUEGO' },
  hero_text: {
    label: 'La descripción breve', max: 300, multiline: true,
    default: 'Carnes a la brasa, tapas y buen ambiente en el corazón de Sanlúcar de Barrameda. Elige tu pieza, nosotros ponemos el fuego.',
  },
  intro_title: { label: 'El título de presentación', max: 80, default: 'Brasa, carne y tradición' },
  intro_text: {
    label: 'El texto de presentación', max: 1500, multiline: true,
    default: 'En El Esquinazo cocinamos como se ha hecho siempre: con brasa de verdad y carne bien escogida. '
      + 'Chuleta, entrecot y solomillo de hembra gallega, presa, lagartito y parrilladas para compartir, '
      + 'junto a tapas frías, fritos y platos de plancha.\n\nY para disfrutarlo, nuestra terraza al aire libre. '
      + 'Pregunten por nuestros platos del día.',
  },
  address: { label: 'La dirección', max: 120, default: 'Calle Fray Isidoro de Sevilla, 5' },
  city: { label: 'La localidad', max: 120, default: 'Sanlúcar de Barrameda (Cádiz)' },
  phone: { label: 'El teléfono', max: 30, type: 'phone', default: '' },
  facebook_url: {
    label: 'El enlace de Facebook', max: 300, type: 'url',
    default: 'https://www.facebook.com/p/Chiringuito-El-Esquinazo-100070103380166/',
  },
  instagram_url: {
    label: 'El enlace de Instagram', max: 300, type: 'url',
    default: 'https://www.instagram.com/elesquinazo_es/',
  },
  catalog_note: {
    label: 'La nota de la carta', max: 300, multiline: true,
    default: 'Pregunten por nuestros platos del día. Servicio de pan y picos: 0,60 € por comensal. Precios en euros, IVA incluido.',
  },
  hours_winter: {
    label: 'El horario de invierno', max: 200, multiline: true,
    default: 'Sábados y domingos a mediodía, de 13:00 a 17:00 aproximadamente.',
  },
  hours_summer: {
    label: 'El horario de verano', max: 200, multiline: true,
    default: 'Noches de martes a domingo, desde las 20:30. Aperturas especiales en fechas señaladas.',
  },
  hours_note: {
    label: 'La nota del horario', max: 250, multiline: true,
    default: 'El horario puede cambiar según la temporada. Antes de venir, consulta nuestro Facebook o llámanos para confirmarlo.',
  },
};
const IMAGE_KEYS = ['hero_image', 'logo_image', 'about_image'];

function withDefaults(saved) {
  const out = {};
  for (const [key, def] of Object.entries(FIELDS)) out[key] = def.default;
  for (const key of IMAGE_KEYS) out[key] = '';
  for (const [key, value] of Object.entries(saved || {})) {
    if (key in out && typeof value === 'string') out[key] = value;
  }
  return out;
}

async function getAll() {
  return withDefaults(await store.getDoc(DOC, {}));
}

/** Guarda varios valores a la vez. replace=true borra antes todo lo guardado. */
async function setMany(values, { replace = false } = {}) {
  const saved = await store.updateDoc(DOC, {}, (current) => ({ ...(replace ? {} : current), ...values }));
  return withDefaults(saved);
}

module.exports = { FIELDS, IMAGE_KEYS, getAll, setMany };
