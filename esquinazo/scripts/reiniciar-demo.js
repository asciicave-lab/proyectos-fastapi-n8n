'use strict';
// Borra TODO el catálogo (productos, categorías y sus fotos) y vuelve a
// cargar la carta inicial. No toca usuarios ni contraseñas.
// Uso:  npm run reiniciar-demo        (pide confirmación)
// Solo afecta a los datos de tu PC, no a la web publicada en Netlify.
const readline = require('node:readline');
const { seedDemo } = require('../src/seed');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Esto BORRA todos los productos, categorías y textos del negocio. Escribe SI para continuar: ', async (answer) => {
  rl.close();
  if (answer.trim().toUpperCase() !== 'SI') { console.log('Cancelado.'); return; }
  await seedDemo({ resetSettings: true });
  console.log('✓ Carta inicial cargada de nuevo.');
});
