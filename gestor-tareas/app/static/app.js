// Página web que usa la API de tareas (mismo servidor, mismas rutas).

const estado = {
  filtro: "pendientes",   // pendientes | completadas | vencidas | todas
  categoriaId: null,      // null = todas las categorías
  buscar: "",
  prioridad: "",
  orden: "-creada_en",
  pagina: 1,
  porPagina: 15,
  categorias: [],
  tareas: [],
  editandoId: null,
};

const $ = (sel) => document.querySelector(sel);

// ---------- Llamadas a la API ----------
async function api(ruta, opciones = {}) {
  const resp = await fetch(ruta, {
    headers: { "Content-Type": "application/json" },
    ...opciones,
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  if (!resp.ok) {
    let mensaje = `Error ${resp.status}`;
    try {
      const datos = await resp.json();
      mensaje = typeof datos.detail === "string" ? datos.detail : "Datos no válidos";
    } catch {}
    throw new Error(mensaje);
  }
  return resp.status === 204 ? null : resp.json();
}

function avisar(texto, esError = false) {
  const el = $("#aviso");
  el.textContent = texto;
  el.className = "aviso" + (esError ? " error" : "");
  el.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (el.hidden = true), 2500);
}

// Ejecuta una acción y muestra el error si falla
async function intentar(fn) {
  try { await fn(); } catch (e) { avisar(e.message, true); }
}

// ---------- Utilidades ----------
const hoy = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());  // fecha local, no UTC
  return d.toISOString().slice(0, 10);
};

function formatoFecha(iso) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function crear(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  Object.assign(el, props);
  for (const h of hijos) if (h != null) el.append(h);
  return el;
}

// ---------- Estadísticas ----------
async function cargarEstadisticas() {
  const s = await api("/tareas/estadisticas");
  const caja = (valor, texto, clase = "") =>
    crear("div", { className: "stat " + clase }, crear("b", { textContent: valor }), crear("span", { textContent: texto }));

  const progreso = caja(`${s.porcentaje_completado}%`, "completado");
  const barra = crear("div", { className: "barra" }, crear("div"));
  barra.firstChild.style.width = s.porcentaje_completado + "%";
  progreso.append(barra);

  $("#stats").replaceChildren(
    caja(s.pendientes, "pendientes"),
    caja(s.completadas, "hechas"),
    caja(s.vencidas, "vencidas", s.vencidas ? "rojo" : ""),
    progreso,
  );
}

// ---------- Categorías ----------
async function cargarCategorias() {
  estado.categorias = await api("/categorias");
  pintarCategorias();
}

function pintarCategorias() {
  const items = [crear("li", {
    className: estado.categoriaId === null ? "activa" : "",
    onclick: () => elegirCategoria(null),
  }, crear("span", { className: "nombre", textContent: "Todas" }))];

  for (const c of estado.categorias) {
    const punto = crear("span", { className: "punto" });
    punto.style.background = c.color;
    const borrar = crear("button", {
      className: "icono borrar-cat", title: "Borrar categoría", textContent: "✕",
      onclick: (ev) => { ev.stopPropagation(); borrarCategoria(c); },
    });
    items.push(crear("li", {
      className: estado.categoriaId === c.id ? "activa" : "",
      onclick: () => elegirCategoria(c.id),
    }, punto, crear("span", { className: "nombre", textContent: c.nombre }), borrar));
  }
  $("#lista-categorias").replaceChildren(...items);

  // Rellena los desplegables de categoría (formulario nuevo y editar)
  for (const sel of document.querySelectorAll(".select-categorias")) {
    const actual = sel.value;
    sel.replaceChildren(
      crear("option", { value: "", textContent: "Sin categoría" }),
      ...estado.categorias.map((c) => crear("option", { value: c.id, textContent: c.nombre })),
    );
    sel.value = actual;
  }
  // Si estás viendo una categoría, el formulario la propone por defecto
  if (estado.categoriaId !== null) $("#form-tarea [name=categoria_id]").value = estado.categoriaId;
}

function elegirCategoria(id) {
  estado.categoriaId = id;
  estado.pagina = 1;
  pintarCategorias();
  cargarTareas();
}

async function borrarCategoria(c) {
  if (!confirm(`¿Borrar la categoría "${c.nombre}"? Sus tareas se quedarán sin categoría.`)) return;
  await intentar(async () => {
    await api(`/categorias/${c.id}`, { method: "DELETE" });
    if (estado.categoriaId === c.id) estado.categoriaId = null;
    await Promise.all([cargarCategorias(), cargarTareas()]);
    avisar("Categoría borrada");
  });
}

// ---------- Tareas ----------
async function cargarTareas() {
  const p = new URLSearchParams({ orden: estado.orden, pagina: estado.pagina, por_pagina: estado.porPagina });
  if (estado.filtro === "pendientes") p.set("completada", "false");
  if (estado.filtro === "completadas") p.set("completada", "true");
  if (estado.filtro === "vencidas") p.set("vencidas", "true");
  if (estado.categoriaId !== null) p.set("categoria_id", estado.categoriaId);
  if (estado.buscar) p.set("buscar", estado.buscar);
  if (estado.prioridad) p.set("prioridad", estado.prioridad);

  const datos = await api(`/tareas?${p}`);
  // Si borraste la última tarea de una página, vuelve a la anterior
  if (datos.items.length === 0 && estado.pagina > 1) {
    estado.pagina--;
    return cargarTareas();
  }
  estado.tareas = datos.items;
  pintarTareas(datos);
  cargarEstadisticas();
}

function pintarTareas({ total, pagina, por_pagina, items }) {
  $("#lista-tareas").replaceChildren(...items.map(pintarTarea));
  $("#vacio").hidden = items.length > 0;

  const paginas = Math.max(1, Math.ceil(total / por_pagina));
  $("#paginacion").hidden = paginas <= 1;
  $("#info-pagina").textContent = `Página ${pagina} de ${paginas} · ${total} tareas`;
  $("#anterior").disabled = pagina <= 1;
  $("#siguiente").disabled = pagina >= paginas;
}

function pintarTarea(t) {
  const vencida = !t.completada && t.fecha_limite && t.fecha_limite < hoy();

  const check = crear("input", {
    type: "checkbox", checked: t.completada, title: t.completada ? "Marcar como pendiente" : "Marcar como hecha",
    onchange: () => intentar(async () => {
      await api(`/tareas/${t.id}`, { method: "PATCH", body: { completada: check.checked } });
      avisar(check.checked ? "¡Tarea hecha!" : "Tarea pendiente otra vez");
      await cargarTareas();
    }),
  });

  const etiquetas = crear("div", { className: "etiquetas" },
    crear("span", { className: "etiqueta", textContent: `Prioridad ${t.prioridad}` }));
  if (t.fecha_limite) {
    etiquetas.append(crear("span", {
      className: "etiqueta" + (vencida ? " vencida" : ""),
      textContent: (vencida ? "Vencida · " : "Para el ") + formatoFecha(t.fecha_limite),
    }));
  }
  if (t.categoria) {
    const punto = crear("span", { className: "punto" });
    punto.style.background = t.categoria.color;
    etiquetas.append(crear("span", { className: "etiqueta" }, punto, t.categoria.nombre));
  }

  const cuerpo = crear("div", { className: "cuerpo", title: "Editar", onclick: () => abrirEdicion(t) },
    crear("div", { className: "titulo", textContent: t.titulo }),
    t.descripcion ? crear("div", { className: "desc", textContent: t.descripcion }) : null,
    etiquetas);

  const borrar = crear("button", {
    className: "icono", title: "Borrar tarea", textContent: "🗑",
    onclick: () => {
      if (!confirm(`¿Borrar "${t.titulo}"?`)) return;
      intentar(async () => {
        await api(`/tareas/${t.id}`, { method: "DELETE" });
        avisar("Tarea borrada");
        await cargarTareas();
      });
    },
  });

  return crear("li", { className: `tarjeta tarea ${t.prioridad}${t.completada ? " hecha" : ""}` }, check, cuerpo, borrar);
}

// ---------- Editar ----------
function abrirEdicion(t) {
  estado.editandoId = t.id;
  const f = $("#form-editar");
  f.titulo.value = t.titulo;
  f.descripcion.value = t.descripcion ?? "";
  f.prioridad.value = t.prioridad;
  f.fecha_limite.value = t.fecha_limite ?? "";
  f.categoria_id.value = t.categoria_id ?? "";
  $("#dialogo").showModal();
}

$("#form-editar").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target;
  intentar(async () => {
    await api(`/tareas/${estado.editandoId}`, {
      method: "PATCH",
      body: {
        titulo: f.titulo.value.trim(),
        descripcion: f.descripcion.value.trim() || null,
        prioridad: f.prioridad.value,
        fecha_limite: f.fecha_limite.value || null,
        categoria_id: f.categoria_id.value ? Number(f.categoria_id.value) : null,
      },
    });
    $("#dialogo").close();
    avisar("Cambios guardados");
    await cargarTareas();
  });
});
$("#cancelar").onclick = () => $("#dialogo").close();

// ---------- Formularios ----------
$("#form-tarea").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target;
  intentar(async () => {
    await api("/tareas", {
      method: "POST",
      body: {
        titulo: f.titulo.value.trim(),
        prioridad: f.prioridad.value,
        fecha_limite: f.fecha_limite.value || null,
        categoria_id: f.categoria_id.value ? Number(f.categoria_id.value) : null,
      },
    });
    f.titulo.value = "";
    f.fecha_limite.value = "";
    f.titulo.focus();
    avisar("Tarea añadida");
    await cargarTareas();
  });
});

$("#form-categoria").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target;
  intentar(async () => {
    await api("/categorias", { method: "POST", body: { nombre: f.nombre.value.trim(), color: f.color.value } });
    f.nombre.value = "";
    avisar("Categoría creada");
    await cargarCategorias();
  });
});

// ---------- Filtros y paginación ----------
$("#pestanas").addEventListener("click", (ev) => {
  const boton = ev.target.closest("button");
  if (!boton) return;
  for (const b of $("#pestanas").children) b.classList.toggle("activa", b === boton);
  estado.filtro = boton.dataset.estado;
  estado.pagina = 1;
  intentar(cargarTareas);
});

let temporizador;
$("#buscar").addEventListener("input", (ev) => {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => {   // espera a que dejes de escribir
    estado.buscar = ev.target.value.trim();
    estado.pagina = 1;
    intentar(cargarTareas);
  }, 300);
});

$("#filtro-prioridad").onchange = (ev) => { estado.prioridad = ev.target.value; estado.pagina = 1; intentar(cargarTareas); };
$("#orden").onchange = (ev) => { estado.orden = ev.target.value; estado.pagina = 1; intentar(cargarTareas); };
$("#anterior").onclick = () => { estado.pagina--; intentar(cargarTareas); };
$("#siguiente").onclick = () => { estado.pagina++; intentar(cargarTareas); };

// ---------- Inicio ----------
intentar(async () => {
  await cargarCategorias();
  await cargarTareas();
});
