'use strict';
// Crea el usuario administrador la primera vez que arranca la web.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const auth = require('./auth');

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 14; i++) out += alphabet[crypto.randomInt(alphabet.length)];
  return `${out}7`; // garantiza al menos un número
}

async function ensureAdmin() {
  if ((await auth.listUsers()).length) return;
  let password = config.adminPassword;
  let generated = false;
  if (password) {
    const problem = auth.validateNewPassword(password);
    if (problem) throw new Error(`ADMIN_PASSWORD no es válida: ${problem}`);
  } else if (config.onNetlify) {
    // En Netlify no hay dónde dejar una contraseña generada: hay que configurarla.
    throw new Error('Falta la variable ADMIN_PASSWORD en Netlify (Site configuration > Environment variables).');
  } else {
    password = generatePassword();
    generated = true;
  }
  if (!(await auth.createFirstUser(config.adminUser, await auth.hashPassword(password)))) return;

  if (generated) {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const file = path.join(config.dataDir, 'CONTRASEÑA-INICIAL.txt');
    fs.writeFileSync(file, [
      'Acceso al panel de El Esquinazo',
      `Usuario: ${config.adminUser}`,
      `Contraseña: ${password}`,
      '',
      'Cambia esta contraseña desde el panel (apartado "Mi cuenta") y después borra este archivo.',
      '',
    ].join('\n'), { mode: 0o600 });
    console.log('\n================ ADMINISTRADOR CREADO ================');
    console.log(`  Usuario:    ${config.adminUser}`);
    console.log(`  Contraseña: ${password}`);
    console.log(`  (También guardada en ${file})`);
    console.log('  Cámbiala desde el panel > Mi cuenta.');
    console.log('======================================================\n');
  } else {
    console.log(`Administrador "${config.adminUser}" creado con la contraseña de ADMIN_PASSWORD.`);
  }
}

module.exports = { ensureAdmin };
