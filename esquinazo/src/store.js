'use strict';
// Almacenamiento persistente con dos implementaciones intercambiables:
//  - En local (o en un servidor propio): archivos JSON en DATA_DIR e
//    imágenes en UPLOADS_DIR.
//  - En Netlify: Netlify Blobs (documentos JSON + imágenes), porque las
//    funciones de Netlify no tienen un disco que se conserve.
// El resto de la aplicación solo usa las funciones que exporta este módulo.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');

const KEY_RE = /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9_-]+)*$/i;
const IMAGE_RE = /^[a-z]+-[0-9a-f-]{36}\.webp$/;

function checkKey(key) {
  if (!KEY_RE.test(key)) throw new Error(`Clave de almacenamiento no válida: ${key}`);
}

// ---------------------------------------------------------------- archivos
function fileBackend() {
  const docPath = (key) => path.join(config.dataDir, `${key}.json`);
  const imgPath = (name) => path.join(config.uploadsDir, name);
  const etagOf = (text) => crypto.createHash('sha1').update(text).digest('hex');
  let ready = false;
  const ensureDirs = () => {
    if (ready) return;
    fs.mkdirSync(config.dataDir, { recursive: true });
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    ready = true;
  };

  async function writeAtomic(file, data) {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmp, data);
    await fs.promises.rename(tmp, file);
  }

  return {
    name: 'archivos',
    async readDoc(key) {
      ensureDirs();
      try {
        const text = await fs.promises.readFile(docPath(key), 'utf8');
        return { value: JSON.parse(text), etag: etagOf(text) };
      } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
      }
    },
    async writeDoc(key, value, { etag, onlyIfNew } = {}) {
      ensureDirs();
      const file = docPath(key);
      if (etag !== undefined || onlyIfNew) {
        let current = null;
        try { current = await fs.promises.readFile(file, 'utf8'); } catch (err) { if (err.code !== 'ENOENT') throw err; }
        if (onlyIfNew && current !== null) return false;
        if (etag !== undefined && (current === null || etagOf(current) !== etag)) return false;
      }
      await writeAtomic(file, JSON.stringify(value, null, 1));
      return true;
    },
    async deleteDoc(key) {
      try { await fs.promises.unlink(docPath(key)); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    },
    async listDocs(prefix) {
      ensureDirs();
      const dir = path.join(config.dataDir, prefix);
      try {
        return (await fs.promises.readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => `${prefix}/${f.slice(0, -5)}`);
      } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
      }
    },
    async putImage(name, buffer) {
      ensureDirs();
      await writeAtomic(imgPath(name), buffer);
    },
    async getImage(name) {
      try { return await fs.promises.readFile(imgPath(name)); } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
      }
    },
    async deleteImage(name) {
      try { await fs.promises.unlink(imgPath(name)); } catch (err) {
        // En Windows un archivo que se está enviando puede estar bloqueado: se reintenta más tarde.
        if (err.code === 'EBUSY' || err.code === 'EPERM') setTimeout(() => this.deleteImage(name).catch(() => {}), 5000).unref();
        else if (err.code !== 'ENOENT') throw err;
      }
    },
    async listImages() {
      ensureDirs();
      return (await fs.promises.readdir(config.uploadsDir)).filter((f) => IMAGE_RE.test(f));
    },
  };
}

// ---------------------------------------------------------------- Netlify Blobs
function blobsBackend() {
  const { getStore } = require('@netlify/blobs');
  // Lecturas "fuertes": siempre se ve el último cambio guardado.
  const extra = { consistency: 'strong' };
  let stores;
  const get = () => {
    stores ??= {
      docs: getStore({ name: 'esquinazo-datos', ...extra }),
      images: getStore({ name: 'esquinazo-imagenes', ...extra }),
    };
    return stores;
  };

  return {
    name: 'Netlify Blobs',
    async readDoc(key) {
      const r = await get().docs.getWithMetadata(key, { type: 'json' });
      return r ? { value: r.data, etag: r.etag } : null;
    },
    async writeDoc(key, value, { etag, onlyIfNew } = {}) {
      const opts = onlyIfNew ? { onlyIfNew: true } : etag !== undefined ? { onlyIfMatch: etag } : {};
      const r = await get().docs.setJSON(key, value, opts);
      return r?.modified !== false;
    },
    async deleteDoc(key) { await get().docs.delete(key); },
    async listDocs(prefix) {
      const { blobs } = await get().docs.list({ prefix: `${prefix}/` });
      return blobs.map((b) => b.key);
    },
    async putImage(name, buffer) { await get().images.set(name, buffer); },
    async getImage(name) {
      const data = await get().images.get(name, { type: 'arrayBuffer' });
      return data ? Buffer.from(data) : null;
    },
    async deleteImage(name) { await get().images.delete(name); },
    async listImages() {
      const { blobs } = await get().images.list();
      return blobs.map((b) => b.key).filter((k) => IMAGE_RE.test(k));
    },
  };
}

const backend = config.onNetlify ? blobsBackend() : fileBackend();

/** Lee un documento JSON. Devuelve fallback si no existe. */
async function getDoc(key, fallback = null) {
  checkKey(key);
  const r = await backend.readDoc(key);
  return r ? r.value : fallback;
}

async function setDoc(key, value) {
  checkKey(key);
  await backend.writeDoc(key, value);
}

/** Crea el documento solo si no existe todavía. Devuelve true si lo ha creado. */
async function createDoc(key, value) {
  checkKey(key);
  return backend.writeDoc(key, value, { onlyIfNew: true });
}

async function deleteDoc(key) {
  checkKey(key);
  await backend.deleteDoc(key);
}

async function listDocs(prefix) {
  checkKey(prefix);
  return backend.listDocs(prefix);
}

// En un mismo proceso, las actualizaciones de un documento se hacen en fila.
const queues = new Map();

/**
 * Modifica un documento de forma segura: lee, aplica fn y guarda solo si nadie
 * lo ha cambiado entretanto (si no, lo vuelve a intentar). fn recibe una copia
 * y devuelve el nuevo valor; si lanza un error, no se guarda nada.
 */
function updateDoc(key, fallback, fn) {
  checkKey(key);
  const run = async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const current = await backend.readDoc(key);
      const base = structuredClone(current ? current.value : fallback);
      const result = await fn(base);
      const next = result === undefined ? base : result;
      const ok = current
        ? await backend.writeDoc(key, next, { etag: current.etag })
        : await backend.writeDoc(key, next, { onlyIfNew: true });
      if (ok) return next;
      await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
    }
    throw new Error('No se pudo guardar: los datos se estaban modificando a la vez. Inténtalo de nuevo.');
  };
  const previous = queues.get(key) || Promise.resolve();
  const task = previous.catch(() => {}).then(run);
  queues.set(key, task);
  task.finally(() => { if (queues.get(key) === task) queues.delete(key); }).catch(() => {});
  return task;
}

module.exports = {
  backendName: backend.name,
  IMAGE_RE,
  getDoc, setDoc, createDoc, deleteDoc, listDocs, updateDoc,
  putImage: (name, buffer) => backend.putImage(name, buffer),
  getImage: (name) => (IMAGE_RE.test(name) ? backend.getImage(name) : Promise.resolve(null)),
  deleteImage: (name) => (IMAGE_RE.test(String(name)) ? backend.deleteImage(name) : Promise.resolve()),
  listImages: () => backend.listImages(),
};
