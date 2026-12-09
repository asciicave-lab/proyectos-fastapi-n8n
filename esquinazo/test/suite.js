'use strict';
// Batería de pruebas de la API, compartida por los dos modos de almacenamiento
// (archivos en local y Netlify Blobs). La ejecutan test/archivos.test.js y
// test/netlify.test.js.
const sharp = require('sharp');

sharp.cache(false);

/**
 * Ejecuta todas las comprobaciones contra una web ya arrancada en `base` y
 * devuelve la lista de resultados [{ name, ok }].
 */
async function runChecks(base, password) {
  const results = [];
  let current = '';
  const section = (name) => { current = name; };
  const ok = (cond, msg) => { results.push({ name: `${current} · ${msg}`, ok: Boolean(cond) }); };
  const imgExists = async (n) => (await fetch(`${base}/uploads/${n}`)).status === 200;
  const imgBuf = async (n) => Buffer.from(await (await fetch(`${base}/uploads/${n}`)).arrayBuffer());
  let cookie = '';
  let csrf = '';

  async function req(method, url, { json, form, headers = {}, noCsrf } = {}) {
    const h = { Accept: 'application/json', ...headers };
    if (cookie) h.Cookie = cookie;
    if (csrf && !noCsrf && method !== 'GET') h['X-CSRF-Token'] = csrf;
    let body;
    if (json) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    const sc = res.headers.get('set-cookie');
    if (sc) { const m = sc.match(/esq_sid=([^;]*)/); if (m) cookie = m[1] ? `esq_sid=${m[1]}` : ''; }
    let data = null;
    try { data = await res.json(); } catch { /* respuesta HTML */ }
    return { status: res.status, data, res };
  }

  const png = await sharp({ create: { width: 600, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><circle cx="300" cy="200" r="150" fill="#c0392b"/></svg>') }]).png().toBuffer();
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#884422' } }).jpeg().toBuffer();
  const blob = (buf, type, name) => [new Blob([buf], { type }), name];

  section('Acceso sin sesión');
  ok((await req('GET', '/api/admin/stats')).status === 401, 'API privada sin sesión → 401');
  const page = await req('GET', '/admin');
  ok(page.status === 302 && page.res.headers.get('location') === '/admin/login', '/admin sin sesión redirige al login');
  const pub = await req('GET', '/api/catalogo');
  ok(pub.status === 200 && pub.data.products.length === 44, `carta pública con 44 platos (${pub.data.products.length})`);
  const salp = pub.data.products.find((p) => p.name === 'Salpicón de marisco');
  ok(salp.price_cents === 350 && salp.price2_cents === 1000 && salp.unit2 === '½ ración' && salp.allergens === 'crustaceos,pescado,sulfitos,moluscos', 'tapa + media ración y alérgenos');
  ok(pub.data.settings.about_image && pub.data.allergens.gluten === 'Gluten', 'foto de terraza y nombres de alérgenos');
  ok(pub.data.settings.phone === '+34 636 97 17 87' && pub.data.settings.hours_note.startsWith('No se hacen reservas'), 'teléfono de contacto y aviso de que no se hacen reservas');
  ok(pub.data.settings.hours_winter.startsWith('De viernes a domingo'), 'horario de invierno: de viernes a domingo');

  section('Google y vista previa');
  const home = await (await fetch(`${base}/`)).text();
  ok(!home.includes('__SITE_URL__') && home.includes(`<meta property="og:image" content="${base}/img/compartir.jpg">`), 'vista previa con imagen y dirección absoluta');
  const ld = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  ok(ld['@type'] === 'Restaurant' && ld.telephone === '+34636971787' && ld.acceptsReservations === false, 'ficha de restaurante para Google (JSON-LD)');
  ok((await fetch(`${base}/img/compartir.jpg`)).headers.get('content-type') === 'image/jpeg', 'imagen para compartir disponible');
  const robots = await (await fetch(`${base}/robots.txt`)).text();
  const sitemap = await fetch(`${base}/sitemap.xml`);
  ok(robots.includes(`Sitemap: ${base}/sitemap.xml`) && sitemap.status === 200 && (await sitemap.text()).includes(`<loc>${base}/</loc>`), 'robots.txt y sitemap.xml');

  section('Login');
  ok((await req('POST', '/api/admin/login', { json: { username: 'admin', password: 'incorrecta1' } })).status === 401, 'contraseña incorrecta → 401');
  ok((await req('POST', '/api/admin/login', { json: { username: 'admin', password: password }, headers: { Origin: 'http://evil.example' } })).status === 403, 'login desde otro origen → 403');
  const login = await req('POST', '/api/admin/login', { json: { username: 'admin', password: password } });
  ok(login.status === 200 && cookie.startsWith('esq_sid='), 'login correcto crea cookie de sesión');
  ok(/HttpOnly/.test(login.res.headers.get('set-cookie')) && /SameSite=Strict/.test(login.res.headers.get('set-cookie')), 'cookie HttpOnly y SameSite=Strict');
  csrf = login.data.csrf;
  ok((await req('GET', '/admin')).status === 200, '/admin con sesión → 200');

  section('CSRF');
  ok((await req('POST', '/api/admin/categories', { json: { name: 'X' }, noCsrf: true })).status === 403, 'sin token CSRF → 403');
  ok((await req('POST', '/api/admin/categories', { json: { name: 'X' }, headers: { 'X-CSRF-Token': 'falso' }, noCsrf: true })).status === 403, 'token CSRF falso → 403');

  section('Categorías');
  let r = await req('POST', '/api/admin/categories', { json: { name: 'Postres', description: 'Dulces' } });
  ok(r.status === 201, 'crear categoría');
  const catId = r.data.id;
  ok((await req('POST', '/api/admin/categories', { json: { name: 'postres' } })).status === 409, 'nombre repetido → 409');
  ok((await req('POST', '/api/admin/categories', { json: { name: '   ' } })).status === 400, 'nombre vacío → 400');
  ok((await req('PUT', `/api/admin/categories/${catId}`, { json: { name: 'Postres caseros', description: '' } })).status === 200, 'editar categoría');
  let cats = (await req('GET', '/api/admin/categories')).data;
  const ids = cats.map((c) => c.id); ids.unshift(ids.pop());
  ok((await req('POST', '/api/admin/categories/order', { json: { ids } })).status === 200, 'reordenar categorías');
  cats = (await req('GET', '/api/admin/categories')).data;
  ok(cats[0].id === catId && cats[0].name === 'Postres caseros', 'nuevo orden guardado (Postres primero)');
  ok((await req('DELETE', `/api/admin/categories/${cats[1].id}`)).status === 409, 'no deja borrar categoría con productos');

  section('Productos');
  let fd = new FormData();
  fd.set('name', '<img src=x onerror=alert(1)> Tarta'); fd.set('category_id', String(catId)); fd.set('price', '4,5');
  fd.set('unit', 'ración'); fd.set('description', 'Casera'); fd.set('active', '1'); fd.set('image', ...blob(png, 'image/png', 't.png'));
  fd.set('price2', '12'); fd.set('unit2', '½ ración'); fd.set('allergens', 'lacteos,inventado,gluten');
  r = await req('POST', '/api/admin/products', { form: fd });
  ok(r.status === 201, 'crear producto con PNG');
  const pid = r.data.id;
  let prod = (await req('GET', `/api/admin/products/${pid}`)).data;
  ok(prod.price_cents === 450 && prod.image_alpha === 1, 'precio 4,5 → 450 céntimos, PNG detectado con transparencia');
  ok(prod.price2_cents === 1200 && prod.unit2 === '½ ración' && prod.allergens === 'gluten,lacteos', 'segundo precio y alérgenos (se ignora uno inventado)');
  ok(await imgExists(prod.image), 'imagen guardada en el almacenamiento');
  const meta = await sharp(await imgBuf(prod.image)).metadata();
  ok(meta.format === 'webp' && meta.hasAlpha, 'optimizada a WebP conservando el canal alfa');
  const oldImage = prod.image;

  fd = new FormData();
  fd.set('name', 'Tarta de queso'); fd.set('category_id', String(catId)); fd.set('price', '5'); fd.set('unit', 'ración');
  fd.set('description', 'Casera'); fd.set('active', '1'); fd.set('image', ...blob(jpg, 'image/jpeg', 'f.jpg'));
  ok((await req('PUT', `/api/admin/products/${pid}`, { form: fd })).status === 200, 'editar producto y sustituir foto por JPG');
  prod = (await req('GET', `/api/admin/products/${pid}`)).data;
  ok(prod.image !== oldImage && prod.image_alpha === 0 && !(await imgExists(oldImage)), 'foto anterior borrada; JPG marcado sin transparencia');

  fd = new FormData();
  fd.set('name', 'Malo'); fd.set('category_id', String(catId)); fd.set('price', '1'); fd.set('unit', 'kg');
  fd.set('image', ...blob(Buffer.from('<?php echo "hola"; ?>'), 'image/png', 'malo.png'));
  r = await req('POST', '/api/admin/products', { form: fd });
  ok(r.status === 400 && /imagen válida/.test(r.data.error), 'archivo falso con extensión .png → rechazado');
  fd.set('image', ...blob(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml', 'x.svg'));
  ok((await req('POST', '/api/admin/products', { form: fd })).status === 400, 'SVG rechazado');
  fd.delete('image'); fd.set('price', '1'); fd.set('price2', '5');
  r = await req('POST', '/api/admin/products', { form: fd });
  ok(r.status === 400 && r.data.fields?.unit2, 'segundo precio sin unidad → error');
  fd.set('price', 'abc');
  r = await req('POST', '/api/admin/products', { form: fd });
  ok(r.status === 400 && r.data.fields?.price, 'precio no válido → error en el campo price');
  fd.set('price', '2'); fd.set('category_id', '99999');
  r = await req('POST', '/api/admin/products', { form: fd });
  ok(r.status === 400 && r.data.fields?.category_id, 'categoría inexistente → error');

  r = await req('PATCH', `/api/admin/products/${pid}`, { json: { price: '6,25' } });
  ok(r.status === 200 && r.data.price_cents === 625, 'cambio rápido de precio');
  r = await req('PATCH', `/api/admin/products/${pid}`, { json: { active: false } });
  ok(r.status === 200 && r.data.active === 0, 'desactivar producto');
  ok(!(await req('GET', '/api/catalogo')).data.products.some((p) => p.id === pid), 'desactivado no aparece en la web');
  await req('PATCH', `/api/admin/products/${pid}`, { json: { active: true } });
  ok((await req('GET', '/api/catalogo')).data.products.some((p) => p.id === pid), 'reactivado vuelve a aparecer');

  r = await req('GET', `/api/admin/products?q=${encodeURIComponent("' OR 1=1 --")}`);
  ok(r.status === 200 && r.data.length === 0, 'búsqueda con inyección SQL → 0 resultados, sin error');
  r = await req('GET', '/api/admin/products?q=croqueta');
  ok(r.data.length === 2, `buscador encuentra «croqueta» (${r.data.map((p) => p.name).join(', ')})`);
  r = await req('GET', `/api/admin/products?category=${cats[1].id}`);
  ok(r.data.length > 0 && r.data.every((p) => p.category_id === cats[1].id), 'filtro por categoría');

  const img2 = prod.image;
  ok((await req('DELETE', `/api/admin/products/${pid}`)).status === 200 && !(await imgExists(img2)), 'eliminar producto borra su foto');
  ok((await req('DELETE', `/api/admin/categories/${catId}`)).status === 200, 'eliminar categoría vacía');

  section('Datos generales');
  const s0 = (await req('GET', '/api/admin/settings')).data;
  fd = new FormData();
  for (const [k, v] of Object.entries(s0)) if (!k.endsWith('_image')) fd.set(k, v);
  fd.set('phone', '956 123 456'); fd.set('hero_title', 'FUEGO LENTO');
  fd.set('logo_image', ...blob(png, 'image/png', 'logo.png'));
  r = await req('PUT', '/api/admin/settings', { form: fd });
  ok(r.status === 200 && r.data.hero_title === 'FUEGO LENTO' && r.data.logo_image, 'guardar textos y subir logo');
  fd.set('facebook_url', 'javascript:alert(1)');
  r = await req('PUT', '/api/admin/settings', { form: fd });
  ok(r.status === 400 && r.data.fields?.facebook_url, 'enlace javascript: rechazado');
  fd.set('facebook_url', s0.facebook_url); fd.delete('logo_image'); fd.set('remove_logo_image', '1'); fd.set('hero_title', s0.hero_title); fd.set('phone', '');
  const logoFile = r.data?.logo_image || (await req('GET', '/api/admin/settings')).data.logo_image;
  r = await req('PUT', '/api/admin/settings', { form: fd });
  ok(r.status === 200 && r.data.logo_image === '' && !(await imgExists(logoFile)), 'quitar logo borra el archivo');

  section('Copia de seguridad');
  const dl = await fetch(`${base}/api/admin/copia`, { headers: { Cookie: cookie } });
  const copia = await dl.json();
  ok(dl.status === 200 && /attachment; filename="copia-esquinazo-/.test(dl.headers.get('content-disposition'))
    && copia.catalogo.products.length === 44 && typeof copia.ajustes.hours_note === 'string', 'descargar copia con la carta y los datos del negocio');
  ok(!JSON.stringify(copia).includes('password') && !('usuarios' in copia), 'la copia no incluye usuarios ni contraseñas');
  ok((await fetch(`${base}/api/admin/copia`)).status === 401, 'sin sesión no se puede descargar la copia');
  ok((await req('DELETE', `/api/admin/products/${salp.id}`)).status === 200, 'borrar un plato "sin querer"');
  ok((await req('POST', '/api/admin/copia', { json: { formato: 'otro' } })).status === 400, 'archivo que no es una copia → rechazado');
  const roto = JSON.parse(JSON.stringify(copia));
  roto.catalogo.products[0].category_id = 99999;
  ok((await req('POST', '/api/admin/copia', { json: roto })).status === 400, 'copia con un plato de una categoría inexistente → rechazada');
  const malo = JSON.parse(JSON.stringify(copia));
  malo.ajustes.facebook_url = 'javascript:alert(1)';
  ok((await req('POST', '/api/admin/copia', { json: malo })).status === 400, 'copia con un enlace javascript: → rechazada');
  ok((await req('POST', '/api/admin/copia', { json: copia, noCsrf: true })).status === 403, 'restaurar sin token CSRF → 403');
  r = await req('POST', '/api/admin/copia', { json: copia });
  ok(r.status === 200 && r.data.products === 44, 'restaurar la copia');
  const back = (await req('GET', '/api/catalogo')).data.products.find((p) => p.name === 'Salpicón de marisco');
  ok(back && back.price_cents === 350 && back.price2_cents === 1000 && back.allergens === salp.allergens && back.image === null,
    'el plato borrado vuelve con sus precios y alérgenos (sin la foto, que se borró)');

  section('Contraseña y fuerza bruta');
  ok((await req('POST', '/api/admin/password', { json: { current: 'mala', next: 'NuevaClave2026' } })).status === 400, 'contraseña actual incorrecta → 400');
  ok((await req('POST', '/api/admin/password', { json: { current: password, next: 'corta' } })).status === 400, 'contraseña nueva débil → 400');
  ok((await req('POST', '/api/admin/password', { json: { current: password, next: 'NuevaClave2026' } })).status === 200, 'cambiar contraseña');
  ok((await req('POST', '/api/admin/password', { json: { current: 'NuevaClave2026', next: password } })).status === 200, 'volver a la contraseña de prueba');
  ok((await req('POST', '/api/admin/logout')).status === 200, 'cerrar sesión');
  ok((await req('GET', '/api/admin/stats')).status === 401, 'tras cerrar sesión la API vuelve a dar 401');
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await req('POST', '/api/admin/login', { json: { username: 'intruso', password: `clave${i}` } })).status);
  ok(codes.slice(0, 5).every((c) => c === 401) && codes[5] === 429, `bloqueo tras 5 fallos (${codes.join(',')})`);

  section('Cabeceras');
  const head = await fetch(`${base}/`);
  ok(/script-src 'self'/.test(head.headers.get('content-security-policy')), 'Content-Security-Policy activa');
  ok(head.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff');
  ok((await fetch(`${base}/../server.js`)).status === 404 && (await fetch(`${base}/uploads/..%2fserver.js`)).status !== 200, 'no se pueden leer archivos del servidor');

  return results;
}

module.exports = { runChecks };
