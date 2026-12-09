'use strict';
// Web pública de El Esquinazo: carga el catálogo desde la API y lo pinta.
// Todo el texto se inserta con textContent (nunca innerHTML) para evitar XSS.
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const state = { data: null, filter: 'all' };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of [].concat(children)) if (child) node.append(child);
    return node;
  }

  const imageUrl = (name) => `/uploads/${encodeURIComponent(name)}`;
  const safeHttpUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch { return null; }
  };

  const euros = (cents) => (cents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /** Etiquetas de alérgenos (nombre completo o abreviado). */
  function allergenList(product, { compact = false } = {}) {
    const keys = String(product.allergens || '').split(',').filter((k) => state.data.allergens[k]);
    if (!keys.length) return null;
    return el('ul', { class: `allergens ${compact ? 'allergens--compact' : ''}`, 'aria-label': 'Alérgenos' },
      keys.map((k) => el('li', { class: 'alg', 'data-a': k, text: state.data.allergens[k], title: state.data.allergens[k] })));
  }

  /** Lista de precios de un producto: [{ cents, unit }]. */
  const pricesOf = (p) => [{ cents: p.price_cents, unit: p.unit }]
    .concat(p.price2_cents !== null && p.price2_cents !== undefined ? [{ cents: p.price2_cents, unit: p.unit2 }] : []);

  function priceParts(cents) {
    const euros = Math.floor(cents / 100);
    return { int: euros.toLocaleString('es-ES'), dec: String(cents % 100).padStart(2, '0') };
  }

  // ---------- Datos generales ----------
  function applySettings(s) {
    $$('[data-setting]').forEach((node) => { node.textContent = s[node.dataset.setting] || ''; });
    document.title = `${s.business_name} · Carnes a la brasa en Sanlúcar de Barrameda`;

    const intro = $('#intro-text');
    intro.replaceChildren(...String(s.intro_text || '').split(/\n{2,}/).filter(Boolean).map((p) => el('p', { text: p })));

    if (s.hero_image) $('#hero-bg').style.backgroundImage = `url("${imageUrl(s.hero_image)}")`;
    if (s.logo_image) {
      const logo = $('#brand-logo');
      logo.src = imageUrl(s.logo_image);
      logo.alt = s.business_name;
      logo.hidden = false;
      $('#brand-icon').hidden = true;
      $('.brand__text').hidden = true;
    }

    $$('[data-link]').forEach((a) => {
      const url = safeHttpUrl(s[a.dataset.link]);
      if (url) a.href = url; else a.hidden = true;
    });

    if (s.about_image) {
      $('#about-img').src = imageUrl(s.about_image);
      $('#about-photo').hidden = false;
      $('#about-mark').hidden = true;
      $('.about__inner').classList.add('about__inner--photo');
    }

    const address = [s.address, s.city].filter(Boolean).join(', ');
    $('#maps-link').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

    const phone = String(s.phone || '').trim();
    if (phone) {
      const tel = `tel:${phone.replace(/[^\d+]/g, '')}`;
      const call = $('#phone-link');
      call.href = tel; call.textContent = `Llamar · ${phone}`; call.hidden = false;
      const fp = $('#footer-phone');
      fp.href = tel; fp.textContent = phone; fp.hidden = false;
    }
  }

  // ---------- Catálogo ----------
  function media(product, extraClass = '') {
    const kind = !product.image ? 'card__media--empty' : product.image_alpha ? 'card__media--cutout' : 'card__media--photo';
    const box = el('div', { class: `card__media ${kind} ${extraClass}`.trim() });
    if (product.image) {
      box.append(el('img', {
        src: imageUrl(product.image), alt: product.name, loading: 'lazy', decoding: 'async',
      }));
    }
    return box;
  }

  function priceTag(product) {
    const { int, dec } = priceParts(product.price_cents);
    return el('div', { class: 'price', 'aria-label': `${int},${dec} euros por ${product.unit}` }, [
      el('span', { class: 'price__int', text: int, 'aria-hidden': 'true' }),
      el('span', { class: 'price__side', 'aria-hidden': 'true' }, [
        el('span', { class: 'price__dec', text: `,${dec}€` }),
        el('span', { class: 'price__unit', text: `/${product.unit}` }),
      ]),
    ]);
  }

  function card(product, index) {
    const category = state.data.categories.find((c) => c.id === product.category_id);
    const m = media(product);
    m.append(priceTag(product));
    const node = el('article', { class: 'card' }, [
      m,
      el('div', { class: 'card__body' }, [
        el('span', { class: 'card__cat', text: category ? category.name : '' }),
        el('h4', { class: 'card__name', text: product.name }),
        product.price2_cents !== null ? el('p', { class: 'card__alt', text: `También ${product.unit2}: ${euros(product.price2_cents)} €` }) : null,
        product.description ? el('p', { class: 'card__desc', text: product.description }) : null,
        allergenList(product, { compact: true }),
        el('button', { class: 'card__more', type: 'button', 'data-product': product.id, text: 'Ver detalles', 'aria-label': `Ver detalles de ${product.name}` }),
      ]),
    ]);
    node.style.animationDelay = `${Math.min(index, 8) * 45}ms`;
    return node;
  }

  /** Plato sin foto: fila compacta de carta con precio(s) a la derecha. */
  function row(product, index) {
    const node = el('article', { class: 'dish' }, [
      el('div', { class: 'dish__main' }, [
        el('h4', { class: 'dish__name', text: product.name }),
        product.description ? el('p', { class: 'dish__desc', text: product.description }) : null,
        allergenList(product, { compact: true }),
      ]),
      el('div', { class: 'dish__prices' }, pricesOf(product).map((pr) => el('div', { class: 'dish__price' }, [
        el('span', { class: 'dish__amount', text: `${euros(pr.cents)} €` }),
        el('span', { class: 'dish__unit', text: pr.unit }),
      ]))),
      el('button', { class: 'dish__more', type: 'button', 'data-product': product.id, 'aria-label': `Ver detalles de ${product.name}` }),
    ]);
    node.style.animationDelay = `${Math.min(index, 10) * 30}ms`;
    return node;
  }

  function renderFilters() {
    const { categories, products } = state.data;
    const chips = [{ id: 'all', name: 'Todo', count: products.length }]
      .concat(categories.map((c) => ({ id: String(c.id), name: c.name, count: products.filter((p) => p.category_id === c.id).length })));
    $('#filters').replaceChildren(...chips.map((c) => el('button', {
      class: 'chip', type: 'button', role: 'tab', 'data-filter': c.id, 'aria-selected': String(state.filter === c.id),
    }, [c.name, el('span', { class: 'chip__count', text: String(c.count) })])));
  }

  function renderCatalog() {
    const { categories, products } = state.data;
    const body = $('#catalog-body');
    if (!products.length) {
      body.replaceChildren(el('p', { class: 'empty', text: 'Estamos preparando el catálogo. ¡Vuelve pronto!' }));
      return;
    }
    const visible = state.filter === 'all' ? categories : categories.filter((c) => String(c.id) === state.filter);
    body.replaceChildren(...visible.map((cat) => {
      const items = products.filter((p) => p.category_id === cat.id);
      const withImage = items.filter((p) => p.image);
      const withoutImage = items.filter((p) => !p.image);
      return el('section', { class: 'cat-section', 'aria-label': cat.name }, [
        el('div', { class: 'cat-section__head' }, [
          el('div', {}, [el('h3', { text: cat.name }), cat.description ? el('p', { text: cat.description }) : null]),
          el('span', { class: 'cat-section__line', 'aria-hidden': 'true' }),
        ]),
        withImage.length ? el('div', { class: 'grid' }, withImage.map(card)) : null,
        withoutImage.length ? el('div', { class: 'dish-list' }, withoutImage.map(row)) : null,
      ]);
    }));
  }

  // ---------- Ficha de producto ----------
  function openProduct(id) {
    const product = state.data.products.find((p) => p.id === id);
    if (!product) return;
    const category = state.data.categories.find((c) => c.id === product.category_id);
    const modal = $('#product-modal');
    const box = media(product, 'modal__media');
    box.id = 'modal-media';
    $('#modal-media').replaceWith(box);
    $('#modal-category').textContent = category ? category.name : '';
    $('#modal-name').textContent = product.name;
    $('#modal-price').replaceChildren(...pricesOf(product).map((pr) => el('p', { class: 'modal__price' }, [
      `${euros(pr.cents)} €`, el('small', { text: pr.unit }),
    ])));
    $('#modal-desc').textContent = product.description || '';
    $('#modal-desc').hidden = !product.description;
    const algs = allergenList(product);
    $('#modal-allergens').replaceChildren(...(algs
      ? [el('p', { class: 'modal__label', text: 'Alérgenos' }), algs]
      : [el('p', { class: 'modal__label', text: 'Sin alérgenos declarados' })]));
    $('#product-modal').classList.toggle('modal--noimg', !product.image);
    modal.showModal();
  }

  // ---------- Eventos ----------
  function bindEvents() {
    $('#filters').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      state.filter = chip.dataset.filter;
      $$('.chip').forEach((c) => c.setAttribute('aria-selected', String(c === chip)));
      chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      renderCatalog();
      const top = $('#catalogo').getBoundingClientRect().top;
      if (top < 0) $('#catalogo').scrollIntoView({ behavior: 'smooth' });
    });

    $('#catalog-body').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-product]');
      if (btn) openProduct(Number(btn.dataset.product));
    });

    const modal = $('#product-modal');
    $('#modal-close').addEventListener('click', () => modal.close());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

    const menuBtn = $('#menu-btn');
    const nav = $('#nav');
    const setMenu = (open) => {
      nav.classList.toggle('is-open', open);
      $('#topbar').classList.toggle('menu-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    };
    menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });

    const topbar = $('#topbar');
    const onScroll = () => topbar.classList.toggle('is-solid', window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  async function init() {
    $('#year').textContent = new Date().getFullYear();
    bindEvents();
    try {
      const res = await fetch('/api/catalogo', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(res.statusText);
      state.data = await res.json();
      applySettings(state.data.settings);
      renderFilters();
      renderCatalog();
    } catch {
      $('#catalog-body').replaceChildren(el('p', { class: 'empty', text: 'No se pudo cargar el catálogo. Recarga la página en unos segundos.' }));
    }
  }

  init();
})();
