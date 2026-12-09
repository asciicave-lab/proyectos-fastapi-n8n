'use strict';
// Comprueba que el almacenamiento no pierde cambios hechos a la vez.
async function checkConcurrency(t, store) {
  await t.test('Almacenamiento · 20 cambios simultáneos sobre el mismo documento no se pierden', async (tt) => {
    await store.setDoc('prueba-concurrencia', { n: 0 });
    await Promise.all(Array.from({ length: 20 }, () => store.updateDoc('prueba-concurrencia', { n: 0 }, (d) => ({ n: d.n + 1 }))));
    tt.assert.strictEqual((await store.getDoc('prueba-concurrencia')).n, 20);
  });
  await t.test('Almacenamiento · si otra instancia escribe entre medias, se detecta y se reintenta', async (tt) => {
    await store.setDoc('prueba-conflicto', { n: 1 });
    let first = true;
    const out = await store.updateDoc('prueba-conflicto', { n: 0 }, async (d) => {
      if (first) { first = false; await store.setDoc('prueba-conflicto', { n: 100 }); } // "otra instancia"
      return { n: d.n + 1 };
    });
    tt.assert.strictEqual(out.n, 101);
  });
  await t.test('Almacenamiento · createDoc no pisa un documento que ya existe', async (tt) => {
    tt.assert.strictEqual(await store.createDoc('prueba-conflicto', { n: 0 }), false);
  });
}

// Las actualizaciones de datos se aplican una vez y respetan lo escrito por el dueño.
async function checkDataUpdates(t, store) {
  const settings = require('../src/settings');
  await t.test('Actualizaciones de datos · no pisan un teléfono escrito por el dueño y se aplican una sola vez', async (tt) => {
    const oldNote = 'El horario puede cambiar según la temporada. Antes de venir, consulta nuestro Facebook o llámanos para confirmarlo.';
    await store.setDoc('ajustes', { phone: '956 000 000', hours_note: oldNote, hours_winter: 'Solo domingos.' });
    tt.assert.strictEqual(await settings.applyDataUpdates(), 2);
    tt.assert.strictEqual((await settings.getAll()).hours_winter, 'Solo domingos.');
    let s = await settings.getAll();
    tt.assert.strictEqual(s.phone, '956 000 000');
    tt.assert.ok(s.hours_note.startsWith('No se hacen reservas'));
    await settings.setMany({ phone: '' }); // el dueño lo borra a propósito
    tt.assert.strictEqual(await settings.applyDataUpdates(), 0);
    s = await settings.getAll();
    tt.assert.strictEqual(s.phone, '');
  });
}

module.exports = { checkConcurrency, checkDataUpdates };
