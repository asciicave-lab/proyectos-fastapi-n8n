'use strict';
// Subida y optimización de imágenes.
// - Solo se aceptan JPG, PNG y WebP, y se comprueba el contenido real del
//   archivo con sharp (no basta con la extensión o el tipo MIME).
// - Todas se recodifican a WebP: se eliminan metadatos y cualquier contenido
//   extraño, se reduce el tamaño y se CONSERVA la transparencia de los PNG.
const crypto = require('node:crypto');
const multer = require('multer');
const sharp = require('sharp');
const config = require('./config');
const store = require('./store');
const { HttpError } = require('./errors');

// En las funciones de Netlify conviene que sharp no acumule caché entre peticiones.
if (config.onNetlify) sharp.cache(false);

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

const PRESETS = {
  product: { width: 1000, height: 1000, quality: 84 },
  hero: { width: 2200, height: 1400, quality: 80 },
  logo: { width: 600, height: 600, quality: 90 },
  photo: { width: 1600, height: 1600, quality: 80 },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 2, fields: 40, fieldSize: 20000 },
  fileFilter(req, file, cb) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new HttpError(400, 'Formato no permitido. Sube una imagen JPG, PNG o WebP.'));
    }
    cb(null, true);
  },
});

/** Procesa el buffer subido y lo guarda en la carpeta de imágenes. */
async function saveImage(buffer, presetName) {
  const preset = PRESETS[presetName];
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 40e6 }).metadata();
  } catch {
    throw new HttpError(400, 'El archivo no es una imagen válida.');
  }
  if (!ALLOWED_FORMATS.has(meta.format)) {
    throw new HttpError(400, 'Formato no permitido. Sube una imagen JPG, PNG o WebP.');
  }
  const pipeline = sharp(buffer, { limitInputPixels: 40e6 })
    .rotate() // respeta la orientación EXIF de las fotos de móvil
    .resize({ width: preset.width, height: preset.height, fit: 'inside', withoutEnlargement: true });

  // ¿La imagen tiene píxeles realmente transparentes?
  let hasAlpha = false;
  if (meta.hasAlpha) {
    const stats = await sharp(buffer, { limitInputPixels: 40e6 }).stats();
    const alpha = stats.channels[stats.channels.length - 1];
    hasAlpha = alpha.min < 250;
  }

  const output = await pipeline
    .webp({ quality: preset.quality, alphaQuality: 100, effort: 5, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });

  const filename = `${presetName}-${crypto.randomUUID()}.webp`;
  await store.putImage(filename, output.data);
  return { filename, hasAlpha, width: output.info.width, height: output.info.height };
}

/** Borra una imagen guardada (ignora nombres extraños o inexistentes). */
async function deleteImage(filename) {
  if (!filename) return;
  try {
    await store.deleteImage(filename);
  } catch (err) {
    console.warn('No se pudo borrar la imagen', filename, err.message);
  }
}

/** Borra las imágenes guardadas que ya no usa ningún producto ni ajuste. */
async function removeOrphans(inUse) {
  const used = new Set(inUse.filter(Boolean));
  const orphans = (await store.listImages()).filter((f) => !used.has(f));
  await Promise.all(orphans.map(deleteImage));
  return orphans.length;
}

module.exports = { upload, saveImage, deleteImage, removeOrphans };
