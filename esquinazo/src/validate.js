'use strict';
// Validación y limpieza de datos de formularios (servidor).
const { HttpError } = require('./errors');

function text(value, { field, label, max, required = false, multiline = false }, errors) {
  let v = typeof value === 'string' ? value : value == null ? '' : String(value);
  v = v.replace(/\r\n/g, '\n');
  // Quita caracteres de control (salvo saltos de línea en textos largos).
  v = multiline ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '') : v.replace(/[\u0000-\u001F\u007F]/g, ' ');
  v = v.trim();
  if (required && !v) errors[field] = `${label} es obligatorio.`;
  else if (v.length > max) errors[field] = `${label} no puede superar ${max} caracteres.`;
  return v;
}

/** Convierte "12,50", "12.5" o "12" en céntimos (1250). */
function price(value, field, errors) {
  const raw = String(value ?? '').trim().replace(/\s|€/g, '').replace(',', '.');
  if (!raw) { errors[field] = 'El precio es obligatorio.'; return 0; }
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw)) { errors[field] = 'Precio no válido. Usa un formato como 12,50'; return 0; }
  const cents = Math.round(Number(raw) * 100);
  if (cents > 99999900) errors[field] = 'El precio es demasiado alto.';
  return cents;
}

/** Precio opcional: vacío devuelve null. */
function optionalPrice(value, field, errors) {
  if (String(value ?? '').trim() === '') return null;
  return price(value, field, errors);
}

function id(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Identificador no válido.');
  return n;
}

function bool(value) {
  return value === true || value === 1 || ['1', 'true', 'on', 'si', 'sí'].includes(String(value).toLowerCase());
}

function url(value, field, label, errors) {
  const v = text(value, { field, label, max: 300 }, errors);
  if (!v) return '';
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
    return u.toString();
  } catch {
    errors[field] = `${label} debe ser una dirección web válida (https://...).`;
    return v;
  }
}

function phone(value, field, errors) {
  const v = text(value, { field, label: 'El teléfono', max: 30 }, errors);
  if (v && !/^\+?[\d\s().-]{6,30}$/.test(v)) errors[field] = 'Teléfono no válido.';
  return v;
}

function throwIfErrors(errors) {
  const keys = Object.keys(errors);
  if (keys.length) throw new HttpError(400, 'Revisa los campos marcados.', errors);
}

module.exports = { text, price, optionalPrice, id, bool, url, phone, throwIfErrors };
