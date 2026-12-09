'use strict';
// Panel de administración de El Esquinazo (sin frameworks).
// Todo el contenido se inserta con textContent/DOM para evitar XSS.
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const view = $('#view');
  const MAX_MB = 25; // tamaño máximo del archivo original (antes de reducirlo)
  const UNITS = ['ración', '½ ración', 'tapa', 'unidad', 'kg', 'bandeja', 'plato', 'copa', 'vaso', 'botella'];
  let csrf = '';
  let renderId = 0;

  // ---------- Utilidades DOM ----------
  function h(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'value') node.value = value;
      else if (key === 'checked' || key === 'disabled' || key === 'selected') node[key] = Boolean(value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }

  const imageUrl = (name) => `/uploads/${encodeURIComponent(name)}`;
  const money = (cents) => (cents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const moneyInput = (cents) => (cents / 100).toFixed(2).replace('.', ',');

  function toast(message, type = 'ok') {
    const t = h('div', { class: `toast ${type === 'error' ? 'toast--error' : ''}`, role: type === 'error' ? 'alert' : 'status', text: message });
    $('#toasts').append(t);
    setTimeout(() => t.remove(), type === 'error' ? 6000 : 3500);
  }

  function confirmBox(text, { title = '¿Seguro?', ok = 'Eliminar' } = {}) {
    const dialog = $('#confirm');
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = ok;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }));
  }

  // ---------- API ----------
  class ApiError extends Error {
    constructor(message, fields) { super(message); this.fields = fields || {}; }
  }

  async function api(method, url, body) {
    const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (method !== 'GET') opts.headers['X-CSRF-Token'] = csrf;
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(url, opts); } catch { throw new ApiError('No hay conexión con el servidor.'); }
    if (res.status === 401) { window.location.replace('/admin/login'); throw new ApiError('Sesión caducada.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || 'Ha ocurrido un error.', data.fields);
    return data;
  }

  // ---------- Formularios ----------
  function field(label, input, { hint, required, name } = {}) {
    const id = input.id || `f-${name || Math.random().toString(36).slice(2)}`;
    input.id = id;
    if (name) input.name = name;
    return h('div', { class: 'field', 'data-field': name || '' }, [
      h('label', { for: id }, [label, required ? h('span', { class: 'req', text: ' *' }) : null]),
      input,
      hint ? h('span', { class: 'field__hint', text: hint }) : null,
    ]);
  }

  function clearErrors(form) {
    form.querySelectorAll('.field__error, .form-error').forEach((n) => n.remove());
    form.querySelectorAll('.has-error').forEach((n) => n.classList.remove('has-error'));
  }

  function showErrors(form, err) {
    clearErrors(form);
    let first = null;
    for (const [name, message] of Object.entries(err.fields || {})) {
      const wrap = form.querySelector(`[data-field="${CSS.escape(name)}"]`);
      if (!wrap) continue;
      wrap.classList.add('has-error');
      wrap.append(h('span', { class: 'field__error', text: message }));
      first = first || wrap.querySelector('input, select, textarea');
    }
    form.prepend(h('p', { class: 'form-error', role: 'alert', text: err.message }));
    (first || form).scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (first) first.focus({ preventScroll: true });
  }

  /** Valida en el navegador antes de enviar (el servidor vuelve a validar). */
  function validate(form, rules) {
    const fields = {};
    for (const [name, check] of Object.entries(rules)) {
      const input = form.elements[name];
      const problem = check(input ? input.value.trim() : '');
      if (problem) fields[name] = problem;
    }
    if (Object.keys(fields).length) { showErrors(form, new ApiError('Revisa los campos marcados.', fields)); return false; }
    return true;
  }

  const PRICE_RE = /^\d{1,6}([.,]\d{1,2})?$/;
  const checkPrice = (v) => (!v ? 'El precio es obligatorio.' : !PRICE_RE.test(v.replace(/\s|€/g, '')) ? 'Usa un formato como 12,50' : null);

  function checkImage(file) {
    if (!file) return null;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Formato no permitido. Usa JPG, PNG o WebP.';
    if (file.size > MAX_MB * 1024 * 1024) return `La imagen pesa demasiado (máximo ${MAX_MB} MB).`;
    return null;
  }

  /**
   * Reduce la foto en el navegador antes de subirla (la web publicada solo
   * acepta envíos de pocos MB). Conserva la transparencia de los PNG.
   * Las fotos que ya son pequeñas se envían tal cual.
   */
  async function shrinkImage(file, maxSide) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { return file; }
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) { bitmap.close(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    let transparent = false;
    if (file.type !== 'image/jpeg') {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4 * 7) { if (data[i] < 250) { transparent = true; break; } }
    }
    const encode = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await encode('image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') blob = await encode(transparent ? 'image/png' : 'image/jpeg', 0.9);
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type.split('/')[1].replace('jpeg', 'jpg');
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: blob.type });
  }

  /** Zona para elegir o arrastrar una imagen, con vista previa. */
  function imagePicker({ name, current, variant = '', label = 'Elegir imagen', onChange, maxSide = 1600 }) {
    const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', name, hidden: true });
    const state = { file: null, remove: false };
    const zone = h('div', { class: `dropzone ${variant}`, role: 'button', tabindex: '0', 'aria-label': label });
    const hint = h('div', { class: 'dropzone__hint' }, [
      h('strong', { text: label }),
      h('span', { text: 'Haz clic o arrastra aquí un archivo' }),
      h('span', { text: `JPG, PNG o WebP · máx. ${MAX_MB} MB` }),
    ]);
    const removeBtn = h('button', { type: 'button', class: 'btn btn--danger-ghost btn--sm', text: 'Quitar imagen' });
    const changeBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Cambiar imagen' });

    function paint(src) {
      zone.replaceChildren(src ? h('img', { src, alt: 'Vista previa' }) : hint);
      removeBtn.hidden = !src;
      changeBtn.hidden = !src;
    }
    async function setFile(original) {
      const problem = checkImage(original);
      if (problem) { toast(problem, 'error'); return; }
      const file = await shrinkImage(original, maxSide);
      state.file = file; state.remove = false;
      const url = URL.createObjectURL(file);
      paint(url);
      onChange?.(url, file);
    }
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    changeBtn.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { if (input.files[0]) setFile(input.files[0]); input.value = ''; });
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault(); zone.classList.remove('is-over');
      if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
    });
    removeBtn.addEventListener('click', () => { state.file = null; state.remove = true; paint(null); onChange?.(null, null); });
    paint(current ? imageUrl(current) : null);

    const node = h('div', {}, [zone, input, h('div', { class: 'image-actions' }, [changeBtn, removeBtn])]);
    return { node, state };
  }

  function thumb(p) {
    if (!p.image) return h('div', { class: 'thumb thumb--empty', text: 'Sin foto' });
    return h('div', { class: `thumb ${p.image_alpha ? '' : 'thumb--photo'}` }, h('img', { src: imageUrl(p.image), alt: '', loading: 'lazy' }));
  }

  function pageHead(title, subtitle, actions = [], back) {
    return h('div', { class: 'page-head' }, [
      h('div', {}, [
        back ? h('a', { class: 'back', href: back[0], text: `← ${back[1]}` }) : null,
        h('h1', { text: title }),
        subtitle ? h('p', { text: subtitle }) : null,
      ]),
      h('div', { class: 'row-actions' }, actions),
    ]);
  }

  // ---------- Vistas ----------
  async function dashboardView() {
    const s = await api('GET', '/api/admin/stats');
    return [
      pageHead('Resumen', 'Estado del catálogo de un vistazo.', [
        h('a', { class: 'btn btn--primary', href: '#/productos/nuevo', text: '+ Añadir producto' }),
      ]),
      h('div', { class: 'stats' }, [
        stat(s.products, 'Productos en total', true),
        stat(s.activeProducts, 'Visibles en la web'),
        stat(s.inactiveProducts, 'Desactivados'),
        stat(s.categories, 'Categorías'),
      ]),
      h('div', { class: 'quick' }, [
        h('section', { class: 'box' }, [
          h('h2', { text: 'Últimos cambios' }),
          s.latest.length
            ? h('div', { class: 'mini-list' }, s.latest.map((p) => h('a', { class: 'mini-item', href: `#/productos/${p.id}` }, [
              thumb(p),
              h('div', {}, [h('div', { class: 'p-name', text: p.name }), h('span', { class: 'p-cat', text: p.category }),
                p.active ? null : h('span', { class: 'badge badge--off', text: ' Oculto' })]),
              h('span', { class: 'mini-item__price', text: `${money(p.price_cents)} €/${p.unit}` }),
            ])))
            : h('p', { class: 'muted', text: 'Todavía no hay productos.' }),
        ]),
        h('section', { class: 'box' }, [
          h('h2', { text: 'Accesos rápidos' }),
          h('div', { class: 'quick-actions' }, [
            h('a', { class: 'btn btn--primary', href: '#/productos/nuevo', text: '+ Añadir un producto' }),
            h('a', { class: 'btn btn--ghost', href: '#/productos', text: 'Ver y buscar productos' }),
            h('a', { class: 'btn btn--ghost', href: '#/categorias', text: 'Ordenar categorías' }),
            h('a', { class: 'btn btn--ghost', href: '#/negocio', text: 'Cambiar horario, textos o imágenes' }),
          ]),
          s.withoutImage ? h('p', { class: 'field__hint', text: `Hay ${s.withoutImage} producto(s) sin foto.` }) : null,
        ]),
      ]),
    ];
  }
  const stat = (value, label, accent) => h('div', { class: `stat ${accent ? 'stat--accent' : ''}` }, [
    h('div', { class: 'stat__value', text: String(value) }), h('div', { class: 'stat__label', text: label }),
  ]);

  async function productsView(params) {
    const categories = await api('GET', '/api/admin/categories');
    const filters = { q: params.get('q') || '', category: params.get('category') || '', status: params.get('status') || '' };
    const search = h('input', { type: 'search', placeholder: 'Buscar por nombre o descripción…', value: filters.q, 'aria-label': 'Buscar productos' });
    const catSelect = h('select', { 'aria-label': 'Filtrar por categoría' }, [
      h('option', { value: '', text: 'Todas las categorías' }),
      ...categories.map((c) => h('option', { value: String(c.id), text: `${c.name} (${c.product_count})`, selected: String(c.id) === filters.category })),
    ]);
    const statusSelect = h('select', { 'aria-label': 'Filtrar por estado' }, [
      h('option', { value: '', text: 'Activos e inactivos' }),
      h('option', { value: 'active', text: 'Solo visibles', selected: filters.status === 'active' }),
      h('option', { value: 'inactive', text: 'Solo desactivados', selected: filters.status === 'inactive' }),
    ]);
    const results = h('div', {});

    async function load() {
      const qs = new URLSearchParams();
      if (search.value.trim()) qs.set('q', search.value.trim());
      if (catSelect.value) qs.set('category', catSelect.value);
      if (statusSelect.value) qs.set('status', statusSelect.value);
      history.replaceState(null, '', `#/productos${qs.toString() ? `?${qs}` : ''}`);
      const list = await api('GET', `/api/admin/products?${qs}`);
      results.replaceChildren(
        h('p', { class: 'count', text: `${list.length} producto(s)` }),
        list.length ? productTable(list, load) : h('div', { class: 'empty-state' }, [
          h('p', { text: 'No hay productos que coincidan.' }),
          h('a', { class: 'btn btn--primary', href: '#/productos/nuevo', text: '+ Añadir producto' }),
        ]),
      );
    }
    let timer;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => load().catch((e) => toast(e.message, 'error')), 250); });
    catSelect.addEventListener('change', () => load().catch((e) => toast(e.message, 'error')));
    statusSelect.addEventListener('change', () => load().catch((e) => toast(e.message, 'error')));
    await load();

    return [
      pageHead('Productos', 'Busca, filtra y edita el catálogo. Puedes cambiar el precio directamente en la lista.', [
        h('a', { class: 'btn btn--primary', href: '#/productos/nuevo', text: '+ Añadir producto' }),
      ]),
      h('div', { class: 'box' }, [h('div', { class: 'toolbar' }, [search, catSelect, statusSelect]), results]),
    ];
  }

  function productTable(list, reload) {
    return h('table', { class: 'table' }, [
      h('thead', {}, h('tr', {}, ['Foto', 'Producto', 'Precio', 'Visible', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, list.map((p) => productRow(p, reload))),
    ]);
  }

  function productRow(p, reload) {
    const row = h('tr', { class: p.active ? '' : 'is-inactive' });
    const price = h('input', { value: moneyInput(p.price_cents), inputmode: 'decimal', 'aria-label': `Precio de ${p.name}` });
    async function savePrice() {
      const value = price.value.trim();
      if (value === moneyInput(p.price_cents)) return;
      const problem = checkPrice(value);
      if (problem) { toast(problem, 'error'); price.value = moneyInput(p.price_cents); return; }
      try {
        const updated = await api('PATCH', `/api/admin/products/${p.id}`, { price: value });
        p.price_cents = updated.price_cents;
        price.value = moneyInput(p.price_cents);
        toast(`Precio de «${p.name}» actualizado: ${money(p.price_cents)} €/${p.unit}`);
      } catch (err) { toast(err.message, 'error'); price.value = moneyInput(p.price_cents); }
    }
    price.addEventListener('keydown', (e) => { if (e.key === 'Enter') price.blur(); if (e.key === 'Escape') { price.value = moneyInput(p.price_cents); price.blur(); } });
    price.addEventListener('blur', savePrice);

    const toggle = h('input', { type: 'checkbox', checked: p.active, 'aria-label': `Mostrar ${p.name} en la web` });
    toggle.addEventListener('change', async () => {
      try {
        await api('PATCH', `/api/admin/products/${p.id}`, { active: toggle.checked });
        p.active = toggle.checked ? 1 : 0;
        row.classList.toggle('is-inactive', !p.active);
        toast(p.active ? `«${p.name}» ya se ve en la web.` : `«${p.name}» se ha ocultado de la web.`);
      } catch (err) { toggle.checked = !toggle.checked; toast(err.message, 'error'); }
    });

    row.append(
      h('td', {}, thumb(p)),
      h('td', {}, [h('div', { class: 'p-name', text: p.name }), h('span', { class: 'p-cat', text: p.category }),
        p.image ? null : h('span', { class: 'badge badge--off', text: ' Sin foto' })]),
      h('td', {}, [h('div', { class: 'price-edit' }, [price, h('span', { text: `€/${p.unit}` })]),
        p.price2_cents !== null ? h('span', { class: 'p-cat', text: `y ${money(p.price2_cents)} €/${p.unit2}` }) : null]),
      h('td', {}, h('label', { class: 'switch' }, [toggle, h('span', { class: 'switch__track' })])),
      h('td', {}, h('div', { class: 'row-actions' }, [
        h('a', { class: 'btn btn--ghost btn--sm', href: `#/productos/${p.id}`, text: 'Editar' }),
        h('button', {
          class: 'icon-btn icon-btn--danger', type: 'button', title: 'Eliminar', 'aria-label': `Eliminar ${p.name}`, text: '🗑',
          onclick: async () => {
            if (!(await confirmBox(`Se eliminará «${p.name}» y su foto. Esta acción no se puede deshacer.`, { title: 'Eliminar producto' }))) return;
            try { await api('DELETE', `/api/admin/products/${p.id}`); toast('Producto eliminado.'); reload(); } catch (err) { toast(err.message, 'error'); }
          },
        }),
      ])),
    );
    return row;
  }

  async function productFormView(id) {
    const [categories, allergenList] = await Promise.all([api('GET', '/api/admin/categories'), api('GET', '/api/admin/allergens')]);
    if (!categories.length) {
      return [pageHead('Nuevo producto', null, [], ['#/productos', 'Productos']),
        h('div', { class: 'box empty-state' }, [h('p', { text: 'Primero crea al menos una categoría.' }),
          h('a', { class: 'btn btn--primary', href: '#/categorias', text: 'Ir a categorías' })])];
    }
    const editing = id !== null;
    const p = editing ? await api('GET', `/api/admin/products/${id}`)
      : { name: '', description: '', price_cents: null, unit: 'ración', price2_cents: null, unit2: '', allergens: '', active: 1, image: null, image_alpha: 1, category_id: Number(new URLSearchParams(location.hash.split('?')[1]).get('category')) || categories[0].id };

    const form = h('form', { novalidate: true });
    const name = h('input', { value: p.name, maxlength: '80', required: true, autocomplete: 'off' });
    const category = h('select', { required: true }, categories.map((c) => h('option', { value: String(c.id), text: c.name, selected: c.id === p.category_id })));
    const price = h('input', { value: p.price_cents === null ? '' : moneyInput(p.price_cents), inputmode: 'decimal', placeholder: '0,00', required: true });
    const unit = h('input', { value: p.unit, maxlength: '20', list: 'units', required: true });
    const units = h('datalist', { id: 'units' }, UNITS.map((u) => h('option', { value: u })));
    const price2 = h('input', { value: p.price2_cents === null ? '' : moneyInput(p.price2_cents), inputmode: 'decimal', placeholder: 'Opcional' });
    const unit2 = h('input', { value: p.unit2 || '', maxlength: '20', list: 'units', placeholder: 'Ej.: ½ ración' });
    const selected = new Set(String(p.allergens || '').split(','));
    const allergenBoxes = allergenList.map((a) => h('input', { type: 'checkbox', value: a.key, checked: selected.has(a.key) }));
    const allergenField = h('fieldset', { class: 'checks' }, [
      h('legend', { text: 'Alérgenos' }),
      ...allergenList.map((a, i) => h('label', { class: 'check' }, [allergenBoxes[i], h('span', { text: a.name })])),
    ]);
    const desc = h('textarea', { maxlength: '1000', rows: '5', placeholder: 'Cuenta cómo es el producto: corte, origen, peso, cómo prepararlo…' }, []);
    desc.value = p.description;
    const counter = h('span', { class: 'field__hint', text: `${desc.value.length}/1000` });
    desc.addEventListener('input', () => { counter.textContent = `${desc.value.length}/1000`; updatePreview(); });
    const active = h('input', { type: 'checkbox', name: 'active', checked: Boolean(p.active) });

    // Vista previa en directo de la tarjeta tal y como se verá en la web
    const pvMedia = h('div', { class: `preview-card__media ${p.image && !p.image_alpha ? 'is-photo' : ''}` });
    const pvImg = h('img', { alt: '' });
    const pvPrice = h('div', { class: 'preview-card__price' });
    const pvName = h('div', { class: 'preview-card__name' });
    const pvDesc = h('p', { class: 'preview-card__desc' });
    const pvAlt = h('p', { class: 'preview-card__alt' });
    pvMedia.append(pvImg, pvPrice);
    function setPreviewImage(src, isPhoto) {
      pvImg.hidden = !src;
      if (src) pvImg.src = src;
      pvMedia.classList.toggle('is-photo', Boolean(isPhoto));
    }
    setPreviewImage(p.image ? imageUrl(p.image) : null, p.image && !p.image_alpha);
    function updatePreview() {
      const raw = price.value.trim().replace(',', '.');
      const n = Number(raw);
      pvPrice.replaceChildren(Number.isFinite(n) && raw ? n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00',
        '€', h('small', { text: `/${unit.value.trim() || 'kg'}` }));
      pvName.textContent = name.value.trim() || 'Nombre del producto';
      pvAlt.textContent = price2.value.trim() ? `También ${unit2.value.trim() || '…'}: ${price2.value.trim()} €` : '';
      pvDesc.textContent = desc.value.trim() || 'Descripción del producto';
    }
    [name, price, unit, price2, unit2].forEach((i) => i.addEventListener('input', updatePreview));
    updatePreview();

    const picker = imagePicker({
      name: 'image', current: p.image, label: 'Foto del producto',
      onChange: async (url, file) => {
        if (!file) { setPreviewImage(null); return; }
        // Comprueba si la imagen tiene transparencia para previsualizarla igual que en la web.
        setPreviewImage(url, file.type === 'image/jpeg' ? true : !(await hasTransparency(url)));
      },
    });

    const submit = h('button', { class: 'btn btn--primary', type: 'submit', text: editing ? 'Guardar cambios' : 'Crear producto' });
    form.append(
      h('div', { class: 'form-grid' }, [
        h('div', { class: 'form-stack' }, [
          h('section', { class: 'box form-stack' }, [
            field('Nombre', name, { name: 'name', required: true }),
            h('div', { class: 'form-cols' }, [
              field('Categoría', category, { name: 'category_id', required: true }),
              h('div', { class: 'field', 'data-field': 'active' }, [
                h('span', { class: 'label', text: 'Visible en la web' }),
                h('label', { class: 'switch' }, [active, h('span', { class: 'switch__track' }), h('span', { text: 'Mostrar a los clientes' })]),
              ]),
            ]),
            h('div', { class: 'form-cols' }, [
              (() => {
                const f = field('Precio', price, { name: 'price', required: true, hint: 'Ejemplo: 12,50' });
                const wrap = h('div', { class: 'input-money' });
                price.replaceWith(wrap);
                wrap.append(price);
                return f;
              })(),
              field('Unidad de venta', unit, { name: 'unit', required: true, hint: 'Ej.: ración, tapa, unidad, kg…' }),
            ]),
            h('div', { class: 'form-cols' }, [
              (() => {
                const f = field('Segundo precio (opcional)', price2, { name: 'price2', hint: 'Por ejemplo, el precio de la media ración.' });
                const wrap = h('div', { class: 'input-money' });
                price2.replaceWith(wrap);
                wrap.append(price2);
                return f;
              })(),
              field('Unidad del segundo precio', unit2, { name: 'unit2' }),
            ]),
            units,
            (() => { const f = field('Descripción', desc, { name: 'description' }); f.append(counter); return f; })(),
            allergenField,
          ]),
        ]),
        h('div', { class: 'form-stack' }, [
          h('section', { class: 'box' }, [
            h('h2', { text: 'Foto' }),
            picker.node,
            h('p', { class: 'field__hint', text: 'Consejo: los PNG con fondo transparente (producto recortado) quedan mejor. Las fotos JPG se recortan para llenar la tarjeta.' }),
          ]),
          h('section', { class: 'box' }, [h('h2', { text: 'Así se verá' }),
            h('div', { class: 'preview-card' }, [pvMedia, h('div', { class: 'preview-card__body' }, [pvName, pvAlt, pvDesc])]),
            h('p', { class: 'field__hint', text: 'Los platos sin foto se muestran en la web como una fila de carta, con el precio a la derecha.' })]),
        ]),
      ]),
      h('div', { class: 'form-actions' }, [
        editing ? h('button', {
          class: 'btn btn--danger-ghost', type: 'button', text: 'Eliminar',
          onclick: async () => {
            if (!(await confirmBox(`Se eliminará «${p.name}» y su foto. Esta acción no se puede deshacer.`, { title: 'Eliminar producto' }))) return;
            try { await api('DELETE', `/api/admin/products/${id}`); toast('Producto eliminado.'); location.hash = '#/productos'; } catch (err) { toast(err.message, 'error'); }
          },
        }) : null,
        h('a', { class: 'btn btn--ghost', href: '#/productos', text: 'Cancelar' }),
        submit,
      ]),
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(form);
      const ok = validate(form, {
        name: (v) => (!v ? 'El nombre es obligatorio.' : v.length > 80 ? 'Máximo 80 caracteres.' : null),
        price: checkPrice,
        unit: (v) => (!v ? 'Indica la unidad de venta.' : null),
        price2: (v) => (v ? checkPrice(v) : null),
        unit2: (v) => (price2.value.trim() && !v ? 'Indica a qué corresponde (por ejemplo, ½ ración).' : null),
      });
      if (!ok) return;
      const fd = new FormData();
      fd.set('name', name.value);
      fd.set('category_id', category.value);
      fd.set('price', price.value);
      fd.set('unit', unit.value);
      fd.set('description', desc.value);
      fd.set('price2', price2.value);
      fd.set('unit2', unit2.value);
      fd.set('allergens', allergenBoxes.filter((b) => b.checked).map((b) => b.value).join(','));
      fd.set('active', active.checked ? '1' : '0');
      if (picker.state.file) fd.set('image', picker.state.file);
      if (picker.state.remove) fd.set('remove_image', '1');
      submit.disabled = true;
      submit.textContent = 'Guardando…';
      try {
        if (editing) await api('PUT', `/api/admin/products/${id}`, fd);
        else await api('POST', '/api/admin/products', fd);
        toast(editing ? 'Cambios guardados.' : 'Producto creado.');
        location.hash = '#/productos';
      } catch (err) {
        showErrors(form, err);
      } finally {
        submit.disabled = false;
        submit.textContent = editing ? 'Guardar cambios' : 'Crear producto';
      }
    });

    return [pageHead(editing ? 'Editar producto' : 'Nuevo producto', editing ? p.name : 'Rellena los datos y sube una foto.', [], ['#/productos', 'Productos']), form];
  }

  function hasTransparency(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 200 / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return resolve(true);
        resolve(false);
      };
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  async function categoriesView() {
    const list = await api('GET', '/api/admin/categories');
    const container = h('div', { class: 'cat-list' });

    async function move(index, delta) {
      const ids = list.map((c) => c.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + delta, 0, moved);
      try { await api('POST', '/api/admin/categories/order', { ids }); toast('Orden actualizado.'); await reload(); } catch (err) { toast(err.message, 'error'); }
    }

    function item(c, i) {
      const node = h('div', { class: 'cat-item' });
      const show = () => node.replaceChildren(
        h('div', { class: 'cat-item__order' }, [
          h('button', { class: 'icon-btn', type: 'button', text: '▲', title: 'Subir', 'aria-label': `Subir ${c.name}`, disabled: i === 0, onclick: () => move(i, -1) }),
          h('button', { class: 'icon-btn', type: 'button', text: '▼', title: 'Bajar', 'aria-label': `Bajar ${c.name}`, disabled: i === list.length - 1, onclick: () => move(i, 1) }),
        ]),
        h('div', {}, [
          h('div', { class: 'cat-item__name', text: c.name }),
          h('div', { class: 'cat-item__desc', text: `${c.product_count} producto(s)${c.description ? ` · ${c.description}` : ''}` }),
        ]),
        h('div', { class: 'row-actions' }, [
          h('a', { class: 'btn btn--ghost btn--sm', href: `#/productos?category=${c.id}`, text: 'Ver productos' }),
          h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Editar', onclick: edit }),
          h('button', {
            class: 'icon-btn icon-btn--danger', type: 'button', text: '🗑', title: 'Eliminar', 'aria-label': `Eliminar ${c.name}`,
            onclick: async () => {
              if (c.product_count > 0) { toast(`«${c.name}» tiene ${c.product_count} producto(s). Muévelos o elimínalos antes.`, 'error'); return; }
              if (!(await confirmBox(`Se eliminará la categoría «${c.name}».`, { title: 'Eliminar categoría' }))) return;
              try { await api('DELETE', `/api/admin/categories/${c.id}`); toast('Categoría eliminada.'); reload(); } catch (err) { toast(err.message, 'error'); }
            },
          }),
        ]),
      );
      function edit() {
        const form = h('form', { novalidate: true, class: 'form-stack' });
        const nameIn = h('input', { value: c.name, maxlength: '50', required: true });
        const descIn = h('input', { value: c.description, maxlength: '200' });
        form.append(
          h('div', { class: 'cat-item__edit' }, [field('Nombre', nameIn, { name: 'name', required: true }), field('Descripción corta', descIn, { name: 'description' })]),
          h('div', { class: 'row-actions' }, [
            h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Cancelar', onclick: show }),
            h('button', { class: 'btn btn--primary btn--sm', type: 'submit', text: 'Guardar' }),
          ]),
        );
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!validate(form, { name: (v) => (!v ? 'El nombre es obligatorio.' : null) })) return;
          try {
            await api('PUT', `/api/admin/categories/${c.id}`, { name: nameIn.value, description: descIn.value });
            toast('Categoría actualizada.'); reload();
          } catch (err) { showErrors(form, err); }
        });
        node.replaceChildren(h('div', {}), form, h('div', {}));
        node.style.gridTemplateColumns = '0 1fr 0';
        nameIn.focus();
      }
      show();
      return node;
    }

    function render() { container.replaceChildren(...list.map(item)); }
    async function reload() { list.splice(0, list.length, ...(await api('GET', '/api/admin/categories'))); render(); }
    render();

    const newForm = h('form', { class: 'new-cat', novalidate: true });
    const nName = h('input', { maxlength: '50', placeholder: 'Ej.: Postres' });
    const nDesc = h('input', { maxlength: '200', placeholder: 'Opcional' });
    newForm.append(field('Nombre', nName, { name: 'name', required: true }), field('Descripción corta', nDesc, { name: 'description' }),
      h('button', { class: 'btn btn--primary', type: 'submit', text: '+ Añadir' }));
    newForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(newForm);
      if (!validate(newForm, { name: (v) => (!v ? 'El nombre es obligatorio.' : null) })) return;
      try {
        await api('POST', '/api/admin/categories', { name: nName.value, description: nDesc.value });
        toast('Categoría creada.'); nName.value = ''; nDesc.value = ''; reload();
      } catch (err) { showErrors(newForm, err); }
    });

    return [
      pageHead('Categorías', 'Usa las flechas para cambiar el orden en el que aparecen en la web.'),
      h('section', { class: 'box' }, [h('h2', { text: 'Nueva categoría' }), newForm]),
      h('section', { class: 'box' }, [h('h2', { text: 'Categorías actuales' }), container]),
    ];
  }

  async function settingsView() {
    const s = await api('GET', '/api/admin/settings');
    const form = h('form', { novalidate: true });
    const inputs = {};
    const text = (key, label, opts = {}) => {
      const input = opts.multiline ? h('textarea', { rows: opts.rows || '3', maxlength: String(opts.max) }) : h('input', { maxlength: String(opts.max), type: opts.type || 'text', placeholder: opts.placeholder || '' });
      input.value = s[key] || '';
      inputs[key] = input;
      return field(label, input, { name: key, required: opts.required, hint: opts.hint });
    };
    const hero = imagePicker({ name: 'hero_image', current: s.hero_image, variant: 'dropzone--wide', label: 'Imagen principal', maxSide: 2400 });
    const logo = imagePicker({ name: 'logo_image', current: s.logo_image, variant: 'dropzone--logo', label: 'Logo', maxSide: 1000 });
    const about = imagePicker({ name: 'about_image', current: s.about_image, variant: 'dropzone--wide', label: 'Foto del local', maxSide: 2000 });
    const submit = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Guardar cambios' });

    form.append(
      h('div', { class: 'form-grid' }, [
        h('div', { class: 'form-stack' }, [
          h('section', { class: 'box form-stack' }, [
            h('h2', { text: 'Marca y portada' }),
            h('div', { class: 'form-cols' }, [
              text('business_name', 'Nombre del negocio', { max: 60, required: true }),
              text('business_tagline', 'Subtítulo de la marca', { max: 80 }),
            ]),
            text('hero_title', 'Título principal de la portada', { max: 60, required: true }),
            text('hero_text', 'Descripción breve (portada)', { max: 300, multiline: true }),
            text('intro_title', 'Título de presentación', { max: 80 }),
            text('intro_text', 'Texto de presentación', { max: 1500, multiline: true, rows: 6, hint: 'Deja una línea en blanco para separar párrafos.' }),
            text('catalog_note', 'Nota bajo el título de la carta', { max: 300, multiline: true, rows: 2, hint: 'Platos del día, servicio de pan, IVA…' }),
          ]),
          h('section', { class: 'box form-stack' }, [
            h('h2', { text: 'Dirección, contacto y horario' }),
            h('div', { class: 'form-cols' }, [
              text('address', 'Dirección', { max: 120 }),
              text('city', 'Localidad', { max: 120 }),
            ]),
            h('div', { class: 'form-cols' }, [
              text('phone', 'Teléfono', { max: 30, type: 'tel', placeholder: 'Ej.: 956 00 00 00', hint: 'Si lo rellenas, aparece un botón «Llamar».' }),
              text('facebook_url', 'Enlace de Facebook', { max: 300, type: 'url' }),
            ]),
            text('instagram_url', 'Enlace de Instagram', { max: 300, type: 'url' }),
            text('hours_winter', 'Horario de invierno', { max: 200, multiline: true, rows: 2 }),
            text('hours_summer', 'Horario de verano', { max: 200, multiline: true, rows: 2 }),
            text('hours_note', 'Aviso sobre el horario', { max: 250, multiline: true, rows: 2 }),
          ]),
        ]),
        h('div', { class: 'form-stack' }, [
          h('section', { class: 'box' }, [h('h2', { text: 'Imagen principal' }), hero.node,
            h('p', { class: 'field__hint', text: 'Foto horizontal de brasas o carne a la parrilla. Recomendado: 1920 × 1080 px o más.' })]),
          h('section', { class: 'box' }, [h('h2', { text: 'Logo' }), logo.node,
            h('p', { class: 'field__hint', text: 'Opcional. Mejor en PNG con fondo transparente. Si no hay logo, se muestra el nombre.' })]),
          h('section', { class: 'box' }, [h('h2', { text: 'Foto del local' }), about.node,
            h('p', { class: 'field__hint', text: 'Aparece junto al texto de presentación (por ejemplo, la terraza).' })]),
        ]),
      ]),
      h('div', { class: 'form-actions' }, [h('a', { class: 'btn btn--ghost', href: '/', target: '_blank', rel: 'noopener', text: 'Ver la web ↗' }), submit]),
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(form);
      if (!validate(form, {
        business_name: (v) => (!v ? 'El nombre es obligatorio.' : null),
        hero_title: (v) => (!v ? 'El título es obligatorio.' : null),
        facebook_url: (v) => (v && !/^https?:\/\/\S+$/i.test(v) ? 'Debe empezar por https://' : null),
        instagram_url: (v) => (v && !/^https?:\/\/\S+$/i.test(v) ? 'Debe empezar por https://' : null),
      })) return;
      const fd = new FormData();
      for (const [key, input] of Object.entries(inputs)) fd.set(key, input.value);
      if (hero.state.file) fd.set('hero_image', hero.state.file);
      if (hero.state.remove) fd.set('remove_hero_image', '1');
      if (logo.state.file) fd.set('logo_image', logo.state.file);
      if (logo.state.remove) fd.set('remove_logo_image', '1');
      if (about.state.file) fd.set('about_image', about.state.file);
      if (about.state.remove) fd.set('remove_about_image', '1');
      submit.disabled = true; submit.textContent = 'Guardando…';
      try {
        await api('PUT', '/api/admin/settings', fd);
        toast('Datos del negocio guardados.');
        route();
      } catch (err) { showErrors(form, err); } finally { submit.disabled = false; submit.textContent = 'Guardar cambios'; }
    });

    return [pageHead('Datos del negocio', 'Textos, horario, dirección e imágenes de la web pública.'), form];
  }

  function accountView() {
    const form = h('form', { novalidate: true, class: 'form-stack' });
    const pw = (auto) => h('input', { type: 'password', autocomplete: auto, maxlength: '72' });
    const current = pw('current-password');
    const next = pw('new-password');
    const repeat = pw('new-password');
    const submit = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Cambiar contraseña' });
    form.append(
      field('Contraseña actual', current, { name: 'current', required: true }),
      field('Nueva contraseña', next, { name: 'next', required: true, hint: 'Mínimo 10 caracteres, con letras y números.' }),
      field('Repite la nueva contraseña', repeat, { name: 'repeat', required: true }),
      h('div', {}, submit),
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors(form);
      if (!validate(form, {
        current: (v) => (!v ? 'Escribe tu contraseña actual.' : null),
        next: (v) => (v.length < 10 ? 'Mínimo 10 caracteres.' : !/[a-z]/i.test(v) || !/\d/.test(v) ? 'Combina letras y números.' : null),
        repeat: (v) => (v !== next.value.trim() ? 'Las contraseñas no coinciden.' : null),
      })) return;
      submit.disabled = true;
      try {
        await api('POST', '/api/admin/password', { current: current.value, next: next.value });
        form.reset();
        toast('Contraseña cambiada. Las demás sesiones abiertas se han cerrado.');
      } catch (err) { showErrors(form, err); } finally { submit.disabled = false; }
    });
    return [
      pageHead('Mi cuenta', 'Cambia la contraseña de acceso al panel y guarda copias de la carta.'),
      h('section', { class: 'box' }, [h('h2', { text: 'Cambiar contraseña' }), form]),
      backupBox(),
    ];
  }

  // Copia de seguridad: descarga y restauración de la carta y los datos del negocio.
  function backupBox() {
    const download = h('a', { class: 'btn btn--primary', href: '/api/admin/copia', download: '', text: 'Descargar copia' });
    const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    const restore = h('button', { class: 'btn btn--ghost', type: 'button', text: 'Restaurar una copia…' });
    restore.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      let data;
      try { data = JSON.parse(await file.text()); } catch { toast('Ese archivo no es una copia de la carta.', 'error'); return; }
      const fecha = data?.fecha ? new Date(data.fecha).toLocaleString('es-ES') : 'fecha desconocida';
      const sure = await confirmBox(`La carta y los datos del negocio volverán a como estaban en la copia (${fecha}). Lo que hayas cambiado después se perderá.`,
        { title: '¿Restaurar esta copia?', ok: 'Restaurar' });
      if (!sure) return;
      restore.disabled = true;
      try {
        const r = await api('POST', '/api/admin/copia', data);
        toast(`Copia restaurada: ${r.categories} categorías y ${r.products} platos.`);
      } catch (err) { toast(err.message, 'error'); } finally { restore.disabled = false; }
    });
    return h('section', { class: 'box' }, [
      h('h2', { text: 'Copia de seguridad' }),
      h('p', { class: 'muted', text: 'Descarga un archivo con la carta (categorías, platos, precios y alérgenos) y los datos del negocio. Guárdalo en el móvil o el ordenador: si algo se borra sin querer, puedes volver a cargarlo. Las fotos no van en el archivo; un plato cuya foto se haya borrado quedará sin foto.' }),
      h('div', { class: 'backup-actions' }, [download, restore, input]),
    ]);
  }

  // ---------- Enrutador ----------
  const ROUTES = [
    [/^\/?$/, 'dashboard', () => dashboardView()],
    [/^\/productos$/, 'products', (m, params) => productsView(params)],
    [/^\/productos\/nuevo$/, 'products', () => productFormView(null)],
    [/^\/productos\/(\d+)$/, 'products', (m) => productFormView(Number(m[1]))],
    [/^\/categorias$/, 'categories', () => categoriesView()],
    [/^\/negocio$/, 'settings', () => settingsView()],
    [/^\/cuenta$/, 'account', () => accountView()],
  ];

  async function route() {
    const id = ++renderId;
    const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
    const params = new URLSearchParams(query);
    const match = ROUTES.map(([re, nav, fn]) => [path.match(re), nav, fn]).find(([m]) => m);
    closeMenu();
    if (!match) { location.hash = '#/'; return; }
    const [m, nav, fn] = match;
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('is-active', a.dataset.nav === nav));
    try {
      const content = await fn(m, params);
      if (id !== renderId) return; // el usuario ya ha navegado a otra vista
      view.replaceChildren(...[].concat(content));
      view.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } catch (err) {
      if (id !== renderId) return;
      view.replaceChildren(h('div', { class: 'box empty-state' }, [h('p', { text: err.message }),
        h('a', { class: 'btn btn--ghost', href: '#/', text: 'Volver al resumen' })]));
    }
  }

  // ---------- Menú móvil y sesión ----------
  function closeMenu() {
    $('#sidebar').classList.remove('is-open');
    $('#scrim').hidden = true;
    $('#menu-toggle').setAttribute('aria-expanded', 'false');
  }
  $('#menu-toggle').addEventListener('click', () => {
    const open = !$('#sidebar').classList.contains('is-open');
    $('#sidebar').classList.toggle('is-open', open);
    $('#scrim').hidden = !open;
    $('#menu-toggle').setAttribute('aria-expanded', String(open));
  });
  $('#scrim').addEventListener('click', closeMenu);

  $('#logout').addEventListener('click', async () => {
    try { await api('POST', '/api/admin/logout'); } catch { /* da igual: salimos */ }
    window.location.replace('/admin/login');
  });

  (async () => {
    try {
      const session = await api('GET', '/api/admin/session');
      csrf = session.csrf;
      $('#current-user').textContent = session.user.username;
      window.addEventListener('hashchange', route);
      route();
    } catch (err) {
      view.replaceChildren(h('p', { class: 'form-error', text: err.message }));
    }
  })();
})();
