'use strict';
// Cambia la contraseña de un usuario del panel desde la terminal.
// Uso:  npm run cambiar-password
//       npm run cambiar-password -- otroUsuario
// También sirve para crear un usuario nuevo si no existe.
const readline = require('node:readline');
// Solo cambia la contraseña de la web de tu PC. La de Netlify se cambia desde
// el propio panel publicado (apartado "Mi cuenta").
const auth = require('../src/auth');
const config = require('../src/config');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => { if (text.includes(question)) rl.output.write(text); else rl.output.write('*'); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

(async () => {
  const username = (process.argv[2] || config.adminUser).trim();
  console.log(`Cambiar la contraseña del usuario "${username}"`);
  const first = await askHidden('Nueva contraseña: ');
  const problem = auth.validateNewPassword(first);
  if (problem) { console.error(`✗ ${problem}`); process.exit(1); }
  const second = await askHidden('Repite la contraseña: ');
  if (first !== second) { console.error('✗ Las contraseñas no coinciden.'); process.exit(1); }

  const existed = Boolean(await auth.findUser(username));
  const user = await auth.upsertUserPassword(username, await auth.hashPassword(first));
  if (existed) {
    await auth.purgeSessions({ userId: user.id });
    console.log('✓ Contraseña cambiada. Las sesiones abiertas se han cerrado.');
  } else {
    console.log(`✓ Usuario "${username}" creado.`);
  }
})();
