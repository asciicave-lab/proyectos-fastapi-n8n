// Tienda online: página de una sola página (SPA) con rutas en el "#" de la URL.
"use strict";

// ====================================================================
// Estado y utilidades
// ====================================================================
const S = {
  token: localStorage.getItem("token"),
  usuario: JSON.parse(localStorage.getItem("usuario") || "null"),
  categorias: [],
  numCarrito: 0,
  filtros: { buscar: "", categoria_id: null, precio_min: "", precio_max: "", solo_disponibles: false, orden: "nombre", pagina: 1 },
  volverA: null,  // a dónde ir después de iniciar sesión
};

const ESTADOS = {
  pendiente: "Pendiente de pago", pagado: "Pagado", enviado: "Enviado",
  entregado: "Entregado", cancelado: "Cancelado",
};
// Igual que en el servidor (servicios/pedidos.py)
const TRANSICIONES = {
  pendiente: ["pagado", "cancelado"], pagado: ["enviado", "cancelado"],
  enviado: ["entregado"], entregado: [], cancelado: [],
};

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const esAdmin = () => S.usuario?.rol === "admin";

const formatoEuros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const euros = (centimos) => formatoEuros.format(centimos / 100);
const aCentimos = (texto) => Math.round(parseFloat(String(texto).replace(",", ".")) * 100);
const fecha = (iso) => new Date(iso).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });

/** Crea elementos sin usar innerHTML (así el texto nunca se interpreta como HTML). */
function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(props || {})) {
    if (valor == null || valor === false) continue;
    if (clave.startsWith("on")) el.addEventListener(clave.slice(2).toLowerCase(), valor);
    else if (clave === "class") el.className = valor;
    else if (clave === "style") Object.assign(el.style, valor);
    else if (clave in el) el[clave] = valor;
    else el.setAttribute(clave, valor === true ? "" : valor);
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo == null || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return el;
}

/** Sustituye el contenido de `el`, ignorando null/false (replaceChildren los escribiría como texto). */
function rellenar(el, ...hijos) {
  el.replaceChildren(...hijos.flat(Infinity).filter((x) => x != null && x !== false));
}

function avisar(texto, tipo = "") {
  const el = h("div", { class: `aviso ${tipo}` }, texto);
  $("#avisos").append(el);
  setTimeout(() => el.remove(), tipo === "error" ? 4500 : 2500);
}

/** Ejecuta una acción; si falla, muestra el error. Devuelve true si fue bien. */
async function intentar(fn) {
  try { await fn(); return true; } catch (e) { avisar(e.message, "error"); return false; }
}

// ====================================================================
// API
// ====================================================================
async function api(ruta, { method = "GET", body, form } = {}) {
  const headers = {};
  if (S.token) headers.Authorization = `Bearer ${S.token}`;
  let cuerpo;
  if (form) cuerpo = new URLSearchParams(form);
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; cuerpo = JSON.stringify(body); }

  const resp = await fetch(`/api${ruta}`, { method, headers, body: cuerpo });

  if (resp.status === 401 && S.token) {
    cerrarSesion(false);
    S.volverA = location.hash;
    location.hash = "#/entrar";
    throw new Error("Tu sesión ha caducado. Vuelve a entrar.");
  }
  if (!resp.ok) {
    let mensaje = `Error ${resp.status}`;
    try {
      const datos = await resp.json();
      if (typeof datos.detail === "string") mensaje = datos.detail;
      else if (Array.isArray(datos.detail)) mensaje = "Revisa los datos: " + datos.detail.map((d) => d.loc.at(-1)).join(", ");
    } catch { /* respuesta sin JSON */ }
    throw new Error(mensaje);
  }
  return resp.status === 204 ? null : resp.json();
}

// ====================================================================
// Sesión
// ====================================================================
function guardarSesion(datos) {
  S.token = datos.access_token;
  S.usuario = datos.usuario;
  localStorage.setItem("token", S.token);
  localStorage.setItem("usuario", JSON.stringify(S.usuario));
}

function cerrarSesion(irAInicio = true) {
  S.token = null;
  S.usuario = null;
  S.numCarrito = 0;
  localStorage.removeItem("token");
  localStorage.removeItem("usuario");
  pintarMenu();
  if (irAInicio) { avisar("Has cerrado la sesión"); location.hash = "#/"; }
}

/** Para vistas que necesitan sesión: si no hay, manda a "Entrar". */
function necesitaSesion() {
  if (S.token) return true;
  S.volverA = location.hash;
  location.hash = "#/entrar";
  return false;
}

async function actualizarCarrito(carrito) {
  if (!S.token) { S.numCarrito = 0; return pintarMenu(); }
  if (!carrito) { try { carrito = await api("/carrito"); } catch { return; } }
  S.numCarrito = carrito.num_articulos;
  pintarMenu();
}

// ====================================================================
// Cabecera
// ====================================================================
function pintarMenu() {
  const ruta = location.hash || "#/";
  const enlace = (href, texto, ...extra) =>
    h("a", { href, class: (href === "#/" ? ruta === "#/" || ruta.startsWith("#/producto") : ruta.startsWith(href)) ? "activo" : "" }, texto, ...extra);

  const elementos = [enlace("#/", "Tienda")];
  if (S.usuario) {
    elementos.push(enlace("#/pedidos", "Mis pedidos"));
    if (esAdmin()) elementos.push(enlace("#/admin", "Administración"));
    elementos.push(enlace("#/carrito", "Carrito", S.numCarrito ? h("span", { class: "insignia" }, S.numCarrito) : null));
    elementos.push(h("span", { class: "usuario" }, S.usuario.nombre));
    elementos.push(h("button", { class: "enlace", onclick: () => cerrarSesion() }, "Salir"));
  } else {
    elementos.push(enlace("#/carrito", "Carrito"));
    elementos.push(enlace("#/entrar", "Entrar"));
  }
  $("#menu").replaceChildren(...elementos);
}

$("#form-buscar").addEventListener("submit", (ev) => {
  ev.preventDefault();
  S.filtros.buscar = ev.target.q.value.trim();
  S.filtros.pagina = 1;
  if (location.hash === "#/" || location.hash === "") mostrar(); else location.hash = "#/";
});

// ====================================================================
// Componentes
// ====================================================================
function iniciales(nombre) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
}

function imagenProducto(p, clase = "imagen") {
  if (p.imagen_url) return h("div", { class: clase }, h("img", { src: p.imagen_url, alt: p.nombre, loading: "lazy" }));
  const tono = (p.id * 67) % 360;
  return h("div", {
    class: `${clase} sin-imagen`,
    style: { background: `linear-gradient(135deg, hsl(${tono} 65% 78%), hsl(${(tono + 40) % 360} 60% 62%))` },
  }, h("span", {}, iniciales(p.nombre)));
}

function etiquetaStock(p) {
  if (!p.activo) return h("span", { class: "etiqueta retirado" }, "Retirado");
  if (p.stock === 0) return h("span", { class: "etiqueta agotado" }, "Agotado");
  if (p.stock <= 5) return h("span", { class: "etiqueta pocas" }, `Últimas ${p.stock}`);
  return null;
}

const etiquetaEstado = (estado) => h("span", { class: `estado ${estado}` }, ESTADOS[estado]);

function paginacion(datos, irA) {
  if (datos.paginas <= 1) return null;
  return h("div", { class: "paginacion" },
    h("button", { class: "boton", disabled: datos.pagina <= 1, onclick: () => irA(datos.pagina - 1) }, "← Anterior"),
    h("span", {}, `Página ${datos.pagina} de ${datos.paginas}`),
    h("button", { class: "boton", disabled: datos.pagina >= datos.paginas, onclick: () => irA(datos.pagina + 1) }, "Siguiente →"),
  );
}

async function agregarAlCarrito(producto, cantidad = 1) {
  if (!S.token) {
    avisar("Entra en tu cuenta para comprar");
    S.volverA = location.hash;
    location.hash = "#/entrar";
    return;
  }
  await intentar(async () => {
    const carrito = await api("/carrito/items", { method: "POST", body: { producto_id: producto.id, cantidad } });
    await actualizarCarrito(carrito);
    avisar(`"${producto.nombre}" añadido al carrito`, "ok");
  });
}

/** Ventana con formulario. `alGuardar(form)` hace la petición; si falla, la ventana sigue abierta. */
function ventana(titulo, campos, alGuardar, textoBoton = "Guardar") {
  const form = h("form", {},
    h("h2", {}, titulo),
    campos,
    h("div", { class: "botones" },
      h("button", { type: "button", class: "boton", onclick: () => dialogo.close() }, "Cancelar"),
      h("button", { type: "submit", class: "boton primario" }, textoBoton),
    ),
  );
  const dialogo = h("dialog", {}, form);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const boton = form.querySelector("[type=submit]");
    boton.disabled = true;
    if (await intentar(() => alGuardar(form))) dialogo.close();
    boton.disabled = false;
  });
  dialogo.addEventListener("close", () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
}

const campo = (texto, control) => h("label", { class: "campo" }, texto, control);

// ====================================================================
// Vista: catálogo
// ====================================================================
async function vistaCatalogo() {
  const f = S.filtros;
  const rejilla = h("div");

  async function cargar() {
    const params = new URLSearchParams({ orden: f.orden, pagina: f.pagina, por_pagina: 12 });
    if (f.buscar) params.set("buscar", f.buscar);
    if (f.categoria_id) params.set("categoria_id", f.categoria_id);
    if (f.precio_min !== "") params.set("precio_min", aCentimos(f.precio_min));
    if (f.precio_max !== "") params.set("precio_max", aCentimos(f.precio_max));
    if (f.solo_disponibles) params.set("solo_disponibles", "true");

    const datos = await api(`/productos?${params}`);
    const titulo = f.buscar ? `Resultados para "${f.buscar}"`
      : S.categorias.find((c) => c.id === f.categoria_id)?.nombre ?? "Todos los productos";

    rellenar(rejilla, 
      h("div", { class: "barra-resultados" },
        h("div", {}, h("h1", { style: { margin: 0 } }, titulo),
          h("span", { class: "contador" }, `${datos.total} producto${datos.total === 1 ? "" : "s"}`)),
        h("select", {
          "aria-label": "Ordenar", value: f.orden,
          onchange: (ev) => { f.orden = ev.target.value; f.pagina = 1; intentar(cargar); },
        },
          h("option", { value: "nombre" }, "Nombre (A-Z)"),
          h("option", { value: "precio" }, "Precio: más bajo"),
          h("option", { value: "-precio" }, "Precio: más alto"),
          h("option", { value: "-creado_en" }, "Novedades"),
        ),
      ),
      datos.items.length
        ? h("div", { class: "rejilla" }, datos.items.map(tarjetaProducto))
        : h("p", { class: "vacio" }, "No hay productos que coincidan con la búsqueda."),
      paginacion(datos, (n) => { f.pagina = n; intentar(cargar); window.scrollTo(0, 0); }),
    );
    rejilla.querySelector("select").value = f.orden;
  }

  const recargar = () => { f.pagina = 1; pintarFiltros(); intentar(cargar); };
  const filtros = h("aside", { class: "filtros" });

  function pintarFiltros() {
    const botonCat = (id, nombre) => h("li", {}, h("button", {
      class: f.categoria_id === id ? "activo" : "",
      onclick: () => { f.categoria_id = id; recargar(); },
    }, nombre));

    rellenar(filtros, 
      h("h3", {}, "Categorías"),
      h("ul", { class: "lista-cat" }, botonCat(null, "Todas"), S.categorias.map((c) => botonCat(c.id, c.nombre))),
      h("h3", {}, "Precio (€)"),
      h("form", {
        class: "rango",
        onsubmit: (ev) => { ev.preventDefault(); f.precio_min = ev.target.min.value; f.precio_max = ev.target.max.value; recargar(); },
      },
        h("input", { name: "min", type: "number", min: 0, step: "0.01", placeholder: "Mín", value: f.precio_min }),
        h("input", { name: "max", type: "number", min: 0, step: "0.01", placeholder: "Máx", value: f.precio_max }),
        h("button", { class: "boton pequeno", type: "submit" }, "OK"),
      ),
      h("h3", {}, "Disponibilidad"),
      h("label", { class: "check" },
        h("input", { type: "checkbox", checked: f.solo_disponibles, onchange: (ev) => { f.solo_disponibles = ev.target.checked; recargar(); } }),
        "Solo con stock"),
      (f.buscar || f.categoria_id || f.precio_min || f.precio_max || f.solo_disponibles)
        ? h("button", {
          class: "boton pequeno", style: { marginTop: "18px" },
          onclick: () => {
            Object.assign(f, { buscar: "", categoria_id: null, precio_min: "", precio_max: "", solo_disponibles: false });
            $("#form-buscar").q.value = "";
            recargar();
          },
        }, "Quitar filtros")
        : null,
    );
  }

  pintarFiltros();
  await cargar();
  return h("div", { class: "catalogo" }, filtros, rejilla);
}

function tarjetaProducto(p) {
  return h("article", { class: "producto" },
    h("a", { href: `#/producto/${p.id}` }, imagenProducto(p)),
    h("div", { class: "cuerpo" },
      h("span", { class: "categoria" }, p.categoria?.nombre ?? ""),
      h("a", { href: `#/producto/${p.id}`, class: "nombre" }, p.nombre),
      etiquetaStock(p),
      h("div", { class: "pie-producto" },
        h("span", { class: "precio" }, euros(p.precio_centimos)),
        h("button", { class: "boton primario pequeno", disabled: !p.disponible, onclick: () => agregarAlCarrito(p) },
          p.disponible ? "Añadir" : "Agotado"),
      ),
    ),
  );
}

// ====================================================================
// Vista: detalle de producto
// ====================================================================
async function vistaProducto(id) {
  const p = await api(`/productos/${id}`);
  const cantidad = h("input", { type: "number", min: 1, max: Math.max(1, Math.min(p.stock, 99)), value: 1, "aria-label": "Cantidad" });

  return h("div", {},
    h("a", { href: "#/", class: "volver" }, "← Volver a la tienda"),
    h("div", { class: "detalle" },
      imagenProducto(p),
      h("div", {},
        p.categoria ? h("span", { class: "nota" }, p.categoria.nombre) : null,
        h("h1", {}, p.nombre),
        etiquetaStock(p),
        h("div", { class: "precio" }, euros(p.precio_centimos)),
        h("p", { class: "descripcion" }, p.descripcion || "Sin descripción."),
        h("p", { class: "nota" }, p.stock ? `${p.stock} unidades disponibles` : "Sin stock por ahora"),
        h("div", { class: "comprar" },
          cantidad,
          h("button", {
            class: "boton primario", disabled: !p.disponible,
            onclick: () => agregarAlCarrito(p, parseInt(cantidad.value, 10) || 1),
          }, "Añadir al carrito"),
        ),
      ),
    ),
  );
}

// ====================================================================
// Vista: carrito
// ====================================================================
async function vistaCarrito() {
  if (!necesitaSesion()) return null;
  const contenedor = h("div");

  async function cambiar(productoId, cantidad) {
    await intentar(async () => {
      const carrito = await api(`/carrito/items/${productoId}`, { method: "PUT", body: { cantidad } });
      await actualizarCarrito(carrito);
      pintar(carrito);
    });
  }

  function pintar(c) {
    if (!c.lineas.length) {
      rellenar(contenedor, 
        h("h1", {}, "Tu carrito"),
        h("div", { class: "tarjeta vacio" }, h("p", {}, "Tu carrito está vacío."), h("a", { href: "#/", class: "boton primario" }, "Ir a la tienda")),
      );
      return;
    }

    const lineas = c.lineas.map((l) => h("div", { class: "linea" },
      imagenProducto(l.producto, "imagen mini"),
      h("div", { class: "info" },
        h("a", { href: `#/producto/${l.producto.id}`, class: "nombre" }, l.producto.nombre),
        h("div", { class: "unitario" }, `${euros(l.producto.precio_centimos)} / unidad`),
        l.problema ? h("div", { class: "problema" }, "⚠ " + l.problema) : null,
      ),
      h("div", { class: "cantidad" },
        h("button", { "aria-label": "Quitar uno", onclick: () => cambiar(l.producto.id, l.cantidad - 1) }, "−"),
        h("span", {}, l.cantidad),
        h("button", { "aria-label": "Añadir uno", onclick: () => cambiar(l.producto.id, l.cantidad + 1) }, "+"),
      ),
      h("div", { class: "subtotal" }, euros(l.subtotal_centimos)),
      h("button", { class: "boton pequeno peligro", title: "Quitar del carrito", onclick: () => cambiar(l.producto.id, 0) }, "✕"),
    ));

    const direccion = h("textarea", {
      rows: 3, minLength: 10, maxLength: 300, required: true,
      placeholder: "Calle, número, código postal y ciudad",
      value: localStorage.getItem("ultima_direccion") || "",
    });

    const confirmar = h("button", {
      class: "boton primario grande", type: "submit", disabled: !c.se_puede_comprar,
    }, "Confirmar pedido");

    const resumen = h("form", {
      class: "tarjeta resumen",
      onsubmit: async (ev) => {
        ev.preventDefault();
        confirmar.disabled = true;
        const ok = await intentar(async () => {
          const pedido = await api("/pedidos", { method: "POST", body: { direccion_envio: direccion.value.trim() } });
          localStorage.setItem("ultima_direccion", direccion.value.trim());
          await actualizarCarrito();
          avisar("¡Pedido creado! Ahora puedes pagarlo.", "ok");
          location.hash = `#/pedido/${pedido.id}`;
        });
        if (!ok) { confirmar.disabled = false; pintar(await api("/carrito")); }
      },
    },
      h("h2", {}, "Resumen"),
      h("div", { class: "fila" }, h("span", {}, `Artículos (${c.num_articulos})`), h("span", {}, euros(c.total_centimos))),
      h("div", { class: "fila" }, h("span", {}, "Envío"), h("span", {}, "Gratis")),
      h("div", { class: "fila total" }, h("span", {}, "Total"), h("span", {}, euros(c.total_centimos))),
      h("label", {}, "Dirección de envío"),
      direccion,
      confirmar,
      c.se_puede_comprar ? null : h("p", { class: "problema" }, "Corrige los avisos del carrito para poder comprar."),
    );

    rellenar(contenedor, 
      h("h1", {}, "Tu carrito"),
      h("div", { class: "carrito" },
        h("div", { class: "tarjeta" }, lineas,
          h("div", { class: "acciones" },
            h("a", { href: "#/", class: "boton" }, "Seguir comprando"),
            h("button", {
              class: "boton peligro",
              onclick: () => confirm("¿Vaciar el carrito?") && intentar(async () => {
                const carrito = await api("/carrito", { method: "DELETE" });
                await actualizarCarrito(carrito);
                pintar(carrito);
              }),
            }, "Vaciar carrito"),
          ),
        ),
        resumen,
      ),
    );
  }

  const carrito = await api("/carrito");
  await actualizarCarrito(carrito);
  pintar(carrito);
  return contenedor;
}

// ====================================================================
// Vista: mis pedidos y detalle de pedido
// ====================================================================
async function vistaPedidos() {
  if (!necesitaSesion()) return null;
  const contenedor = h("div");

  async function cargar(pagina = 1) {
    const datos = await api(`/pedidos?pagina=${pagina}`);
    rellenar(contenedor, 
      h("h1", {}, "Mis pedidos"),
      datos.items.length
        ? h("div", { class: "tarjeta tabla-scroll" }, h("table", { class: "tabla" },
          h("thead", {}, h("tr", {}, h("th", {}, "Pedido"), h("th", {}, "Fecha"), h("th", {}, "Artículos"), h("th", {}, "Estado"), h("th", { class: "num" }, "Total"))),
          h("tbody", {}, datos.items.map((p) => h("tr", { class: "clicable", onclick: () => (location.hash = `#/pedido/${p.id}`) },
            h("td", {}, h("a", { href: `#/pedido/${p.id}` }, `#${p.id}`)),
            h("td", {}, fecha(p.creado_en)),
            h("td", {}, p.lineas.reduce((n, l) => n + l.cantidad, 0)),
            h("td", {}, etiquetaEstado(p.estado)),
            h("td", { class: "num" }, euros(p.total_centimos)),
          ))),
        ))
        : h("div", { class: "tarjeta vacio" }, "Todavía no has hecho ningún pedido."),
      paginacion(datos, (n) => intentar(() => cargar(n))),
    );
  }

  await cargar();
  return contenedor;
}

function progresoPedido(estado) {
  if (estado === "cancelado") return h("p", {}, etiquetaEstado("cancelado"), " Este pedido se canceló y las unidades volvieron al stock.");
  const pasos = ["pendiente", "pagado", "enviado", "entregado"];
  const actual = pasos.indexOf(estado);
  return h("div", { class: "progreso" },
    pasos.map((p, i) => h("div", { class: `paso ${i <= actual ? "hecho" : ""}` }, ESTADOS[p])));
}

function tablaLineas(pedido) {
  return h("table", { class: "tabla" },
    h("thead", {}, h("tr", {}, h("th", {}, "Producto"), h("th", { class: "num" }, "Precio"), h("th", { class: "num" }, "Cantidad"), h("th", { class: "num" }, "Subtotal"))),
    h("tbody", {}, pedido.lineas.map((l) => h("tr", {},
      h("td", {}, l.producto_id ? h("a", { href: `#/producto/${l.producto_id}` }, l.nombre_producto) : l.nombre_producto),
      h("td", { class: "num" }, euros(l.precio_unitario_centimos)),
      h("td", { class: "num" }, l.cantidad),
      h("td", { class: "num" }, euros(l.subtotal_centimos)),
    ))),
    h("tfoot", {}, h("tr", {}, h("td", { colSpan: 3 }, h("b", {}, "Total")), h("td", { class: "num" }, h("b", {}, euros(pedido.total_centimos))))),
  );
}

async function vistaPedido(id) {
  if (!necesitaSesion()) return null;
  const contenedor = h("div");

  async function accion(ruta, mensaje) {
    await intentar(async () => {
      await api(`/pedidos/${id}/${ruta}`, { method: "POST" });
      avisar(mensaje, "ok");
      await pintar();
    });
  }

  async function pintar() {
    const p = await api(`/pedidos/${id}`);
    rellenar(contenedor, 
      h("a", { href: "#/pedidos", class: "volver" }, "← Mis pedidos"),
      h("h1", {}, `Pedido #${p.id} `, etiquetaEstado(p.estado)),
      progresoPedido(p.estado),
      h("div", { class: "dos-columnas" },
        h("div", { class: "tarjeta" }, tablaLineas(p)),
        h("div", { class: "tarjeta" },
          h("h2", {}, "Envío"),
          h("p", {}, p.direccion_envio),
          h("p", { class: "nota" }, `Pedido el ${fecha(p.creado_en)}`),
          p.pagado_en ? h("p", { class: "nota" }, `Pagado el ${fecha(p.pagado_en)}`) : null,
          p.estado === "pendiente" ? h("div", {},
            h("div", { class: "acciones" },
              h("button", { class: "boton primario grande", onclick: () => accion("pagar", "Pago realizado (simulado)") },
                `Pagar ${euros(p.total_centimos)}`),
              h("button", {
                class: "boton peligro grande",
                onclick: () => confirm("¿Seguro que quieres cancelar este pedido?") && accion("cancelar", "Pedido cancelado"),
              }, "Cancelar pedido"),
            ),
            h("p", { class: "nota" }, "Pago simulado: no se pide ninguna tarjeta ni se cobra nada."),
          ) : null,
        ),
      ),
    );
  }

  await pintar();
  return contenedor;
}

// ====================================================================
// Vista: entrar y registro
// ====================================================================
function despuesDeEntrar() {
  const destino = S.volverA && !S.volverA.startsWith("#/entrar") && !S.volverA.startsWith("#/registro") ? S.volverA : "#/";
  S.volverA = null;
  actualizarCarrito();
  location.hash = destino;
}

function vistaEntrar() {
  if (S.token) { location.hash = "#/"; return null; }
  return h("form", {
    class: "tarjeta formulario-cuenta",
    onsubmit: (ev) => {
      ev.preventDefault();
      const f = ev.target;
      intentar(async () => {
        guardarSesion(await api("/auth/login", { method: "POST", form: { username: f.email.value, password: f.password.value } }));
        avisar(`¡Hola, ${S.usuario.nombre}!`, "ok");
        despuesDeEntrar();
      });
    },
  },
    h("h1", {}, "Entrar"),
    h("div", { class: "cuentas-prueba" },
      h("b", {}, "Cuentas de prueba"), h("br"),
      "Cliente: cliente@tienda.local / cliente1234", h("br"),
      "Admin: admin@tienda.local / admin1234"),
    h("label", {}, "Email", h("input", { name: "email", type: "email", required: true, autocomplete: "username" })),
    h("label", {}, "Contraseña", h("input", { name: "password", type: "password", required: true, autocomplete: "current-password" })),
    h("button", { class: "boton primario", type: "submit" }, "Entrar"),
    h("p", { class: "pista" }, "¿No tienes cuenta? ", h("a", { href: "#/registro" }, "Regístrate")),
  );
}

function vistaRegistro() {
  if (S.token) { location.hash = "#/"; return null; }
  return h("form", {
    class: "tarjeta formulario-cuenta",
    onsubmit: (ev) => {
      ev.preventDefault();
      const f = ev.target;
      intentar(async () => {
        guardarSesion(await api("/auth/registro", {
          method: "POST", body: { nombre: f.nombre.value.trim(), email: f.email.value.trim(), password: f.password.value },
        }));
        avisar("Cuenta creada. ¡Bienvenido/a!", "ok");
        despuesDeEntrar();
      });
    },
  },
    h("h1", {}, "Crear cuenta"),
    h("label", {}, "Nombre", h("input", { name: "nombre", required: true, minLength: 2, maxLength: 100, autocomplete: "name" })),
    h("label", {}, "Email", h("input", { name: "email", type: "email", required: true, autocomplete: "email" })),
    h("label", {}, "Contraseña (mínimo 8 caracteres)", h("input", { name: "password", type: "password", required: true, minLength: 8, autocomplete: "new-password" })),
    h("button", { class: "boton primario", type: "submit" }, "Crear cuenta"),
    h("p", { class: "pista" }, "¿Ya tienes cuenta? ", h("a", { href: "#/entrar" }, "Entra")),
  );
}

// ====================================================================
// Vista: administración
// ====================================================================
async function vistaAdmin(seccion = "resumen") {
  if (!necesitaSesion()) return null;
  if (!esAdmin()) return h("p", { class: "error-vista" }, "Esta sección es solo para administradores.");

  const secciones = { resumen: "Resumen", productos: "Productos", pedidos: "Pedidos", categorias: "Categorías" };
  const vistas = { resumen: adminResumen, productos: adminProductos, pedidos: adminPedidos, categorias: adminCategorias };
  if (!vistas[seccion]) seccion = "resumen";

  return h("div", {},
    h("h1", {}, "Administración"),
    h("nav", { class: "pestanas" }, Object.entries(secciones).map(([clave, texto]) =>
      h("a", { href: `#/admin/${clave}`, class: clave === seccion ? "activo" : "" }, texto))),
    await vistas[seccion](),
  );
}

async function adminResumen() {
  const e = await api("/admin/estadisticas");
  const kpi = (valor, texto) => h("div", { class: "tarjeta kpi" }, h("div", { class: "valor" }, valor), h("div", { class: "texto" }, texto));
  const maximo = Math.max(1, ...e.ventas_ultimos_dias.map((d) => d.total_centimos));
  const nombreDia = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric" });

  return h("div", {},
    h("div", { class: "kpis" },
      kpi(euros(e.ventas_totales_centimos), "Ventas totales"),
      kpi(e.pedidos_por_estado.pagado, "Pedidos por enviar"),
      kpi(e.pedidos_por_estado.pendiente, "Pendientes de pago"),
      kpi(e.num_clientes, "Clientes"),
      kpi(e.num_productos_activos, "Productos a la venta"),
    ),
    h("div", { class: "dos-columnas" },
      h("div", { class: "tarjeta" },
        h("h2", {}, "Ventas de los últimos 7 días"),
        h("div", { class: "grafico" }, e.ventas_ultimos_dias.map((d) => h("div", { class: "columna", title: `${d.pedidos} pedidos · ${euros(d.total_centimos)}` },
          h("span", { class: "valor-barra" }, d.total_centimos ? euros(d.total_centimos) : ""),
          h("div", { class: "barra", style: { height: `${(d.total_centimos / maximo) * 100}%` } }),
          h("span", { class: "dia" }, nombreDia(d.fecha)),
        ))),
      ),
      h("div", { class: "tarjeta" },
        h("h2", {}, "Más vendidos"),
        e.mas_vendidos.length
          ? h("table", { class: "tabla" }, h("tbody", {}, e.mas_vendidos.map((m) => h("tr", {},
            h("td", {}, m.nombre), h("td", { class: "num" }, `${m.unidades} ud.`), h("td", { class: "num" }, euros(m.ingresos_centimos))))))
          : h("p", { class: "nota" }, "Aún no hay ventas pagadas."),
      ),
    ),
    h("div", { class: "tarjeta", style: { marginTop: "24px" } },
      h("h2", {}, "Stock bajo"),
      e.stock_bajo.length
        ? h("table", { class: "tabla" }, h("tbody", {}, e.stock_bajo.map((p) => h("tr", {},
          h("td", {}, p.nombre), h("td", {}, etiquetaStock(p) ?? `${p.stock} ud.`),
          h("td", { class: "num" }, h("button", { class: "boton pequeno", onclick: () => editarProducto(p, mostrar) }, "Reponer"))))))
        : h("p", { class: "nota" }, "Todo el stock está bien."),
    ),
  );
}

function editarProducto(p, alTerminar) {
  const nuevo = !p;
  p = p ?? { nombre: "", descripcion: "", precio_centimos: "", stock: 0, imagen_url: "", categoria_id: null };
  const selectCat = h("select", { name: "categoria_id" },
    h("option", { value: "" }, "Sin categoría"),
    S.categorias.map((c) => h("option", { value: c.id }, c.nombre)));
  selectCat.value = p.categoria_id ?? "";

  ventana(nuevo ? "Nuevo producto" : "Editar producto", [
    campo("Nombre", h("input", { name: "nombre", required: true, maxLength: 150, value: p.nombre })),
    campo("Descripción", h("textarea", { name: "descripcion", rows: 3, maxLength: 5000, value: p.descripcion })),
    h("div", { class: "fila-campos" },
      campo("Precio (€)", h("input", { name: "precio", type: "number", min: "0.01", step: "0.01", required: true, value: p.precio_centimos === "" ? "" : (p.precio_centimos / 100).toFixed(2) })),
      campo("Stock", h("input", { name: "stock", type: "number", min: 0, step: 1, required: true, value: p.stock })),
    ),
    campo("Categoría", selectCat),
    campo("URL de la imagen (opcional)", h("input", { name: "imagen_url", type: "url", placeholder: "https://…", value: p.imagen_url ?? "" })),
  ], async (f) => {
    const datos = {
      nombre: f.nombre.value.trim(),
      descripcion: f.descripcion.value.trim(),
      precio_centimos: aCentimos(f.precio.value),
      stock: parseInt(f.stock.value, 10),
      categoria_id: f.categoria_id.value ? Number(f.categoria_id.value) : null,
      imagen_url: f.imagen_url.value.trim() || null,
    };
    if (nuevo) await api("/admin/productos", { method: "POST", body: datos });
    else await api(`/admin/productos/${p.id}`, { method: "PATCH", body: datos });
    avisar(nuevo ? "Producto creado" : "Producto guardado", "ok");
    await alTerminar();
  });
}

async function adminProductos() {
  const contenedor = h("div");
  const estado = { buscar: "", pagina: 1 };

  async function cargar() {
    const params = new URLSearchParams({ pagina: estado.pagina, por_pagina: 20 });
    if (estado.buscar) params.set("buscar", estado.buscar);
    const datos = await api(`/admin/productos?${params}`);

    const cambiarActivo = (p) => intentar(async () => {
      if (p.activo) await api(`/admin/productos/${p.id}`, { method: "DELETE" });
      else await api(`/admin/productos/${p.id}`, { method: "PATCH", body: { activo: true } });
      avisar(p.activo ? "Producto retirado de la venta" : "Producto a la venta otra vez", "ok");
      await cargar();
    });

    rellenar(contenedor, 
      h("div", { class: "barra-herramientas" },
        h("input", {
          type: "search", placeholder: "Buscar producto…", value: estado.buscar,
          onchange: (ev) => { estado.buscar = ev.target.value.trim(); estado.pagina = 1; intentar(cargar); },
        }),
        h("button", { class: "boton primario", onclick: () => editarProducto(null, cargar) }, "+ Nuevo producto"),
      ),
      h("div", { class: "tarjeta tabla-scroll" }, h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, h("th", {}, "Producto"), h("th", {}, "Categoría"), h("th", { class: "num" }, "Precio"), h("th", { class: "num" }, "Stock"), h("th", {}, ""), h("th", {}))),
        h("tbody", {}, datos.items.map((p) => h("tr", {},
          h("td", {}, h("div", { style: { display: "flex", gap: "10px", alignItems: "center" } }, imagenProducto(p, "imagen mini"), p.nombre)),
          h("td", {}, p.categoria?.nombre ?? "—"),
          h("td", { class: "num" }, euros(p.precio_centimos)),
          h("td", { class: "num" }, p.stock),
          h("td", {}, etiquetaStock(p)),
          h("td", { class: "num" },
            h("div", { style: { display: "flex", gap: "6px", justifyContent: "flex-end" } },
              h("button", { class: "boton pequeno", onclick: () => editarProducto(p, cargar) }, "Editar"),
              h("button", { class: `boton pequeno ${p.activo ? "peligro" : ""}`, onclick: () => cambiarActivo(p) }, p.activo ? "Retirar" : "Reactivar"),
            )),
        ))),
      )),
      datos.items.length ? null : h("p", { class: "vacio" }, "No hay productos."),
      paginacion(datos, (n) => { estado.pagina = n; intentar(cargar); }),
    );
  }

  await cargar();
  return contenedor;
}

async function adminPedidos() {
  const contenedor = h("div");
  const estado = { filtro: "", pagina: 1 };

  async function cambiarEstado(p, nuevo) {
    const aviso = nuevo === "cancelado" ? " Las unidades volverán al stock." : "";
    if (!confirm(`¿Pasar el pedido #${p.id} a "${ESTADOS[nuevo]}"?${aviso}`)) return;
    await intentar(async () => {
      await api(`/admin/pedidos/${p.id}/estado`, { method: "PATCH", body: { estado: nuevo } });
      avisar(`Pedido #${p.id}: ${ESTADOS[nuevo]}`, "ok");
      await cargar();
    });
  }

  function verPedido(p) {
    const dialogo = h("dialog", { style: { width: "min(640px, 94vw)" } },
      h("h2", {}, `Pedido #${p.id} `, etiquetaEstado(p.estado)),
      h("p", {}, h("b", {}, p.usuario.nombre), ` (${p.usuario.email})`, h("br"), p.direccion_envio),
      tablaLineas(p),
      h("div", { class: "botones" }, h("button", { class: "boton", onclick: () => dialogo.close() }, "Cerrar")),
    );
    dialogo.addEventListener("close", () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
  }

  async function cargar() {
    const params = new URLSearchParams({ pagina: estado.pagina, por_pagina: 20 });
    if (estado.filtro) params.set("estado", estado.filtro);
    const datos = await api(`/admin/pedidos?${params}`);

    const filtro = h("select", { onchange: (ev) => { estado.filtro = ev.target.value; estado.pagina = 1; intentar(cargar); } },
      h("option", { value: "" }, "Todos los estados"),
      Object.entries(ESTADOS).map(([v, t]) => h("option", { value: v }, t)));
    filtro.value = estado.filtro;

    rellenar(contenedor, 
      h("div", { class: "barra-herramientas" }, filtro),
      h("div", { class: "tarjeta tabla-scroll" }, h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, h("th", {}, "Pedido"), h("th", {}, "Fecha"), h("th", {}, "Cliente"), h("th", { class: "num" }, "Total"), h("th", {}, "Estado"), h("th", {}, "Cambiar a"))),
        h("tbody", {}, datos.items.map((p) => {
          const siguientes = TRANSICIONES[p.estado];
          return h("tr", {},
            h("td", {}, h("button", { class: "enlace", style: { color: "var(--acento)" }, onclick: () => verPedido(p) }, `#${p.id}`)),
            h("td", {}, fecha(p.creado_en)),
            h("td", {}, p.usuario.nombre, h("div", { class: "nota" }, p.usuario.email)),
            h("td", { class: "num" }, euros(p.total_centimos)),
            h("td", {}, etiquetaEstado(p.estado)),
            h("td", {}, siguientes.length
              ? h("div", { style: { display: "flex", gap: "6px" } }, siguientes.map((s) =>
                h("button", { class: `boton pequeno ${s === "cancelado" ? "peligro" : ""}`, onclick: () => cambiarEstado(p, s) }, ESTADOS[s])))
              : h("span", { class: "nota" }, "—")),
          );
        })),
      )),
      datos.items.length ? null : h("p", { class: "vacio" }, "No hay pedidos con ese estado."),
      paginacion(datos, (n) => { estado.pagina = n; intentar(cargar); }),
    );
  }

  await cargar();
  return contenedor;
}

async function adminCategorias() {
  const contenedor = h("div");

  async function cargar() {
    await cargarCategorias();
    rellenar(contenedor, 
      h("form", {
        class: "barra-herramientas",
        onsubmit: (ev) => {
          ev.preventDefault();
          const nombre = ev.target.nombre.value.trim();
          intentar(async () => {
            await api("/admin/categorias", { method: "POST", body: { nombre } });
            avisar("Categoría creada", "ok");
            await cargar();
          });
        },
      },
        h("input", { name: "nombre", placeholder: "Nueva categoría", required: true, maxLength: 60 }),
        h("button", { class: "boton primario", type: "submit" }, "Añadir"),
      ),
      h("div", { class: "tarjeta" }, S.categorias.length
        ? h("table", { class: "tabla" }, h("tbody", {}, S.categorias.map((c) => h("tr", {},
          h("td", {}, c.nombre),
          h("td", { class: "num" },
            h("div", { style: { display: "flex", gap: "6px", justifyContent: "flex-end" } },
              h("button", {
                class: "boton pequeno",
                onclick: () => {
                  const nombre = prompt("Nuevo nombre:", c.nombre);
                  if (nombre && nombre.trim() !== c.nombre) intentar(async () => {
                    await api(`/admin/categorias/${c.id}`, { method: "PATCH", body: { nombre: nombre.trim() } });
                    await cargar();
                  });
                },
              }, "Renombrar"),
              h("button", {
                class: "boton pequeno peligro",
                onclick: () => confirm(`¿Borrar "${c.nombre}"? Sus productos quedarán sin categoría.`) && intentar(async () => {
                  await api(`/admin/categorias/${c.id}`, { method: "DELETE" });
                  avisar("Categoría borrada", "ok");
                  await cargar();
                }),
              }, "Borrar"),
            )),
        ))))
        : h("p", { class: "nota" }, "No hay categorías.")),
    );
  }

  await cargar();
  return contenedor;
}

// ====================================================================
// Rutas
// ====================================================================
const RUTAS = [
  [/^#?\/?$/, vistaCatalogo],
  [/^#\/producto\/(\d+)$/, vistaProducto],
  [/^#\/carrito$/, vistaCarrito],
  [/^#\/pedidos$/, vistaPedidos],
  [/^#\/pedido\/(\d+)$/, vistaPedido],
  [/^#\/entrar$/, vistaEntrar],
  [/^#\/registro$/, vistaRegistro],
  [/^#\/admin(?:\/(\w+))?$/, vistaAdmin],
];

let turno = 0;  // evita que una vista lenta pise a otra más nueva

async function mostrar() {
  const miTurno = ++turno;
  pintarMenu();
  const hash = location.hash || "#/";
  const ruta = RUTAS.find(([patron]) => patron.test(hash));
  const vista = $("#vista");
  try {
    if (!ruta) throw new Error("Esta página no existe.");
    const [patron, fn] = ruta;
    const nodo = await fn(...hash.match(patron).slice(1));
    if (miTurno !== turno || nodo == null) return;
    rellenar(vista, nodo);
  } catch (e) {
    if (miTurno !== turno) return;
    rellenar(vista, h("div", { class: "tarjeta" },
      h("p", { class: "error-vista" }, e.message),
      h("a", { href: "#/" }, "Volver a la tienda")));
  }
}

async function cargarCategorias() {
  S.categorias = await api("/categorias");
}

window.addEventListener("hashchange", () => { mostrar(); window.scrollTo(0, 0); });

(async function iniciar() {
  try {
    const estado = await api("/estado");
    $("#nombre-tienda").textContent = estado.tienda;
    document.title = estado.tienda;
    await cargarCategorias();
    if (S.token) {
      S.usuario = await api("/auth/yo");  // comprueba que la sesión sigue siendo válida
      localStorage.setItem("usuario", JSON.stringify(S.usuario));
      await actualizarCarrito();
    }
  } catch (e) {
    avisar(e.message, "error");
  }
  mostrar();
})();
