const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const REGLAS = [
  [
    "seguridad",
    7,
    "posible incidente de seguridad",
    /\b(ransomware|malware|virus|hacke\w*|phishing|intrusion|brecha|filtracion|suplantacion|acceso no autorizado|secuestr\w+|robo|robaron|perdida de (datos|informacion)|se (perdieron|borraron) (los )?(datos|archivos))\b/,
  ],
  [
    "caida",
    4,
    "algo está fuera de servicio",
    /\b(caid[oa]s?|se cayo|se cayeron|no (funcionan?|responden?|hay (internet|red|sistema|luz)|encienden?|arrancan?|abren?|conectan?|cargan?)|sin (internet|red|sistema|servicio|acceso|conexion|luz)|fuera de (linea|servicio)|detenid[oa]s?|apagad[oa]s?|se (me |le )?apag\w+|pantalla (negra|en negro))\b/,
  ],
  [
    "falla",
    2,
    "hay una falla o bloqueo",
    /\b(error(es)?|falla\w*|fallo|lent[oa]s?|lentitud|intermiten\w+|bloquead[oa]s?|trabad[oa]|congela\w*|no (puede[n]?|imprimen?|sincroniza\w*|deja)|problema\w*|danad[oa]|pantalla azul|contrasena)\b/,
  ],
  [
    "critico",
    2,
    "toca un sistema crítico",
    /\b(servidor(es)?|base de datos|firewall|produccion|erp|facturacion|nomina|respaldos?|backup|copia de seguridad|correos?|vpn|dominio|internet|red|pagos?|ventas)\b/,
  ],
  [
    "alcance",
    3,
    "afecta a muchas personas",
    /\b(todos|todas|nadie|toda la|todo el|empresa|oficina|sucursal|departamento|area|usuarios|clientes|varios|varias)\b/,
  ],
  [
    "jefatura",
    1,
    "involucra a dirección",
    /\b(gerente|gerencia|director\w*|direccion|presidencia)\b/,
  ],
  [
    "urgencia",
    3,
    "se pide con urgencia",
    /\b(urgente|urge|urgencia|inmediat\w+|critic[oa]|emergencia|ya mismo|cuanto antes|lo antes posible)\b/,
  ],
  [
    "plazo",
    2,
    "tiene un plazo cercano",
    /\b(hoy|manana|esta semana|vence\w*|venc\w+|expira\w*|fecha limite|antes del?|auditoria)\b/,
  ],
  [
    "rutina",
    -2,
    "es trabajo programable",
    /\b(instalar|actualizar|solicit\w+|cotizar|comprar|documentar|inventario|limpi\w+|capacit\w+|mejorar|organizar|ordenar|mantenimiento|revisar|nuevo|nueva|cambiar)\b/,
  ],
  [
    "calma",
    -4,
    "indica que puede esperar",
    /\b(sin prisa|sin urgencia|no (es |tan )?urgente|no urge|cuando (se pueda|puedas|haya tiempo)|proximo (mes|trimestre|ano)|a futuro|opcional)\b/,
  ],
];
function clasificar(texto) {
  texto = texto.normalize("NFC");
  let t = norm(texto);
  const hallados = [];
  const calma = REGLAS.find((r) => r[0] === "calma");
  if (calma[3].test(t)) {
    hallados.push(calma);
    t = t.replace(new RegExp(calma[3], "g"), (x) => " ".repeat(x.length));
  }
  for (const r of REGLAS) {
    if (r === calma) continue;
    const m = t.match(r[3]);
    if (m)
      hallados.push([...r, texto.substr(m.index, m[0].length).toLowerCase()]);
  }
  const hay = (k) => hallados.some((h) => h[0] === k);
  let p = hallados.reduce(
    (s, h) =>
      s + (h[0] === "rutina" && (hay("caida") || hay("seguridad")) ? 0 : h[1]),
    0,
  );
  let n = p >= 6 ? "rojo" : p >= 2 ? "amarillo" : "verde";
  const grave = hay("caida") || hay("seguridad"),
    estorba =
      grave ||
      hay("falla") ||
      /\b(se (me |le )?reinicia\w*|no (puedo|puede|podemos|pueden) trabajar)\b/.test(
        t,
      );
  if (n === "verde" && estorba && !hay("calma")) {
    n = "amarillo";
    hallados.push(["estorbo", 0, "dificulta el trabajo"]);
  }
  const compra = /\b(compra\w*|adquirir|adquisicion|cotiza\w*)\b/.test(t);
  const menor =
    /\b(teclados?|mouse|raton(es)?|audifonos?|auriculares|diademas?|cables?|adaptador(es)?|memorias? usb|mousepads?|pilas|baterias? aa)\b/.test(
      t,
    );
  const mayor =
    /\b(ssd|discos?|memorias? ram|ram|monitor(es)?|laptops?|computadoras?|servidor(es)?|licencias?|impresoras?|router|switch|ups)\b/.test(
      t,
    );
  const pago =
    /\b(pag(o|os|ar)\b.*\bproveedor(es)?|proveedor(es)?\b.*\bpag(o|os|ar))\b/.test(t);
  if (pago && !grave) {
    n = "amarillo";
    hallados.push(["pago", 0, "es un pago a proveedor"]);
  } else if (compra && !grave) {
    if (menor && !mayor && !estorba && !hay("urgencia")) {
      n = "verde";
      hallados.push(["menor", 0, "es una compra menor"]);
    } else if (!(menor && !mayor) || estorba || hay("urgencia")) {
      n = "amarillo";
      hallados.push(["compra", 0, "es una compra que requiere prioridad"]);
    }
  }
  const responsablePrioritario =
    /\b(supervis(?:or(?:es)?|ora?s?|ion(?:es)?)|lic\.?\s+(?:armas|juan manuel|jmdd)|licda\.?\s+(?:armas|juan manuel|jmdd)|licenciad[oa]\s+(?:armas|juan manuel|jmdd))\b/.test(
      t,
    );
  const sistemaPrioritario = hay("critico") && !hay("calma");
  if ((responsablePrioritario || sistemaPrioritario) && n === "verde") {
    n = "amarillo";
    hallados.push([
      "prioridad-minima",
      0,
      responsablePrioritario
        ? "involucra a un responsable prioritario"
        : "involucra un sistema prioritario",
    ]);
  }
  const motivo = hallados.length
    ? hallados.map((h) => h[2] + (h[4] ? " («" + h[4] + "»)" : "")).join("; ")
    : "no se identificaron indicios de falla ni de urgencia";
  return { n, motivo: motivo[0].toUpperCase() + motivo.slice(1) + "." };
}

const NOMBRE = {
    rojo: "Crítica",
    amarillo: "Atención prioritaria",
    verde: "Atención programada",
  },
  ORDEN = { rojo: 0, amarillo: 1, verde: 2 },
  ETIQUETA_PRIORIDAD = {
    rojo: "Crítica",
    amarillo: "Prioritaria",
    verde: "Programada",
  };
const $ = (i) => document.getElementById(i),
  luces = [...document.querySelectorAll(".luz")];
let ultimoErrorPopup = "",
  falloCargaAvisado = false;
function notificarError(mensaje) {
  const dialogo = $("dialogoError");
  const texto = String(mensaje || "Ocurrió un error inesperado.");
  if (
    !dialogo ||
    !$("mensajeError") ||
    typeof dialogo.showModal !== "function"
  ) {
    window.alert(texto);
    return;
  }
  if (dialogo.open) {
    if (ultimoErrorPopup !== texto) $("mensajeError").textContent = texto;
    ultimoErrorPopup = texto;
    return;
  }
  $("mensajeError").textContent = texto;
  ultimoErrorPopup = texto;
  dialogo.showModal();
}
const cerrarDialogoError = $("cerrarDialogoError");
if (cerrarDialogoError)
  cerrarDialogoError.onclick = () => $("dialogoError").close();
window.addEventListener("error", (evento) => {
  notificarError(evento.message || "Ocurrió un error inesperado en la aplicación.");
});
window.addEventListener("unhandledrejection", (evento) => {
  const razon = evento.reason;
  notificarError(
    razon instanceof Error
      ? razon.message
      : String(razon || "Ocurrió un error inesperado en la aplicación."),
  );
});
const leer = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch (e) {
    notificarError("No se pudo leer el borrador guardado en este dispositivo.");
    return null;
  }
};
const guardar = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    notificarError("No se pudo guardar el borrador en este dispositivo.");
    return false;
  }
};
// Las tareas viven en PostgreSQL; el navegador solo guarda el borrador.
async function api(ruta, metodo = "GET", datos, reportarError = true) {
  let r;
  try {
    r = await fetch("/api/tareas" + ruta, {
      method: metodo,
      headers: datos ? { "Content-Type": "application/json" } : {},
      body: datos ? JSON.stringify(datos) : undefined,
    });
  } catch (e) {
    const error = new Error(SIN_CONEXION);
    if (reportarError) notificarError(error.message);
    throw error;
  }
  if (r.status === 401) {
    const mensaje = "La sesión venció. Inicia sesión de nuevo.";
    mostrarAcceso(mensaje);
    if (reportarError) notificarError(mensaje);
    throw new Error(mensaje);
  }
  let contenido;
  try {
    contenido = r.status === 204 ? null : await r.json();
  } catch (e) {
    if (r.ok) {
      const error = new Error("El servidor devolvió una respuesta no válida.");
      if (reportarError) notificarError(error.message);
      throw error;
    }
    contenido = null;
  }
  if (!r.ok) {
    const error = new Error(
      contenido?.error || `No se pudo completar la solicitud (HTTP ${r.status}).`,
    );
    error.status = r.status;
    if (reportarError) notificarError(error.message);
    throw error;
  }
  ultimoErrorPopup = "";
  return contenido;
}
async function authRequest(ruta, metodo = "GET", datos) {
  let r;
  try {
    r = await fetch("/api/auth" + ruta, {
      method: metodo,
      headers: datos ? { "Content-Type": "application/json" } : {},
      body: datos ? JSON.stringify(datos) : undefined,
    });
  } catch (e) {
    const error = new Error(SIN_CONEXION);
    notificarError(error.message);
    throw error;
  }
  let contenido;
  try {
    contenido = r.status === 204 ? null : await r.json();
  } catch (e) {
    if (r.ok) {
      const error = new Error("El servidor devolvió una respuesta no válida.");
      notificarError(error.message);
      throw error;
    }
    contenido = null;
  }
  if (!r.ok) {
    const error = new Error(
      contenido?.error || `No se pudo completar la solicitud (HTTP ${r.status}).`,
    );
    error.status = r.status;
    notificarError(error.message);
    throw error;
  }
  ultimoErrorPopup = "";
  return contenido;
}
const reclasificar = (t) =>
  t.escalada ||
  t.vencimientoCercano ||
  t.motivo === "Prioridad asignada manualmente."
    ? t
    : { ...t, ...clasificar(t.texto) };
let tareas = [],
  filtro = null,
  vistaPrevia = null,
  firma = "",
  version = 0,
  sesionActual = null,
  usuarios = [],
  usuarioEditandoId = null,
  tareaAmpliando = null;
const SIN_CONEXION =
  "No se pudo conectar con el servidor. Los cambios no se están guardando.";
async function cargar(reportarError = true) {
  const v = ++version;
  try {
    const lista = (await api("", "GET", undefined, reportarError)).map(
      reclasificar,
    );
    if (v !== version) return true;
    falloCargaAvisado = false;
    if ($("aviso").textContent === SIN_CONEXION) $("aviso").textContent = "";
    const nueva = JSON.stringify(lista);
    if (nueva !== firma) {
      firma = nueva;
      tareas = lista;
      pintar(vistaPrevia);
    }
    return true;
  } catch (e) {
    $("aviso").textContent = e.message || SIN_CONEXION;
    if (reportarError && !falloCargaAvisado)
      notificarError(e.message || SIN_CONEXION);
    falloCargaAvisado = true;
    return false;
  }
}
// Ejecuta un cambio en el servidor y vuelve a leer la lista.
async function cambiar(ruta, metodo, datos) {
  let resultado;
  try {
    resultado = await api(ruta, metodo, datos);
  } catch (e) {
    await cargar(false);
    $("aviso").textContent = "No se guardó el cambio. Vuelva a intentarlo.";
    notificarError(e.message || $("aviso").textContent);
    return false;
  }
  await cargar();
  if (resultado?.correoEnCola)
    $("aviso").textContent =
      "Tarea resuelta. El correo al solicitante quedó en cola.";
  return true;
}
function el(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function boton(txt, fn, cls = "enlace") {
  const b = el("button", cls, txt);
  b.type = "button";
  b.onclick = fn;
  return b;
}
// Iconos de fondo de las tarjetas (trazos SVG en una rejilla de 24×24).
const ICONOS = {
  rojo: "M12 3 2 21h20L12 3Zm0 7v5m0 3v.01",
  amarillo: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3.5 2",
  verde: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
  hecha: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM7.5 12.5l3 3 6-6.5",
};
function svg(tag, atributos) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in atributos) e.setAttribute(k, atributos[k]);
  return e;
}
function icono(nombre) {
  const s = svg("svg", {
    class: "marca",
    viewBox: "0 0 24 24",
    "aria-hidden": "true",
  });
  s.append(svg("path", { d: ICONOS[nombre] }));
  return s;
}
function pintarPastel(hechas, pendientes) {
  const total = hechas + pendientes;
  const partes = [
    ["completadas", "Completadas", hechas],
    ["pendientes", "Pendientes", pendientes],
  ].map(([clase, nombre, valor]) => ({
    clase,
    nombre,
    valor,
    pct: total ? Math.round((valor * 100) / total) : 0,
  }));
  const grafica = $("pastel"),
    leyenda = $("leyenda");
  grafica.textContent = "";
  leyenda.textContent = "";
  grafica.setAttribute(
    "aria-label",
    total
      ? partes.map((p) => p.nombre + ": " + p.valor).join(", ")
      : "Sin actividades registradas",
  );
  const punto = (f) =>
    100 * Math.sin(2 * Math.PI * f) + " " + -100 * Math.cos(2 * Math.PI * f);
  let inicio = 0;
  for (const p of partes) {
    if (p.valor) {
      const fin = inicio + p.valor / total;
      // Un arco de 360° no se dibuja: con una sola parte se usa un círculo.
      const trozo =
        p.valor === total
          ? svg("circle", { r: 100 })
          : svg("path", {
              d: `M0 0 L${punto(inicio)} A100 100 0 ${fin - inicio > 0.5 ? 1 : 0} 1 ${punto(fin)} Z`,
            });
      trozo.setAttribute("class", p.clase);
      const ayuda = svg("title", {});
      ayuda.textContent = `${p.nombre}: ${p.valor} (${p.pct} %)`;
      trozo.append(ayuda);
      grafica.append(trozo);
      inicio = fin;
    }
    const li = el("li");
    li.append(
      el("span", "muestra " + p.clase),
      el("span", "", p.nombre),
      el("strong", "", p.valor + " (" + p.pct + " %)"),
    );
    leyenda.append(li);
  }
  if (!total) grafica.append(svg("circle", { r: 100, class: "sin-datos" }));
}
function etiquetaVencimiento(t) {
  if (!t.vencimiento) return el("p", "motivo", "Vencimiento: sin asignar");
  const restante = t.vencimiento - Date.now();
  const vencida = !t.hecha && restante < 0;
  const cercana = !t.hecha && restante <= 3 * 60 * 60 * 1000;
  return el(
    "p",
    vencida
      ? "motivo vencimiento-vencido"
      : cercana
        ? "motivo vencimiento-proximo"
        : "motivo",
    "Vencimiento: " +
      fecha(t.vencimiento) +
      (vencida ? " · vencida" : cercana ? " · próxima" : ""),
  );
}
function etiquetaCreador(t) {
  return el(
    "p",
    "motivo",
    "Creada por: " + (t.creadoPor || "no disponible (tarea anterior)"),
  );
}
function etiquetaEstado(t) {
  if (t.estado === "en_proceso")
    return el("span", "estado-etiqueta en-proceso", "En proceso");
  if (t.estado === "pausada")
    return el("span", "estado-etiqueta pausada", "Pausada");
  return null;
}
function etiquetaAmpliacion(t) {
  if (!t.ultimaAmpliacion) return null;
  return el(
    "p",
    "motivo",
    `Vencimiento ampliado por ${t.ultimaAmpliacion.por} (${fecha(t.ultimaAmpliacion.fecha)}): ${t.ultimaAmpliacion.motivo}`,
  );
}
function pintarInicio() {
  const pendientes = tareas
    .filter((t) => !t.hecha)
    .sort((a, b) => ORDEN[a.n] - ORDEN[b.n] || a.creada - b.creada);
  pintarPastel(tareas.length - pendientes.length, pendientes.length);
  const ol = $("registro");
  ol.textContent = "";
  if (!pendientes.length)
    ol.append(el("li", "vacio", "No hay tareas pendientes."));
  for (const t of pendientes) {
    const li = el("li");
    li.dataset.n = t.n;
    const detalle = el("div");
    detalle.append(
      el("p", "tarea", t.texto),
      el("p", "motivo", NOMBRE[t.n] + " · " + fecha(t.ocurrio || t.creada)),
      etiquetaCreador(t),
    );
    const estado = etiquetaEstado(t);
    if (estado) detalle.append(estado);
    const vencimiento = etiquetaVencimiento(t);
    if (vencimiento) detalle.append(vencimiento);
    const ampliacion = etiquetaAmpliacion(t);
    if (ampliacion) detalle.append(ampliacion);
    li.append(icono(t.n), detalle);
    ol.append(li);
  }
  const completadas = tareas
    .filter((t) => t.hecha)
    .sort((a, b) => (b.resuelta || 0) - (a.resuelta || 0));
  const listaCompletadas = $("registroCompletadas");
  listaCompletadas.textContent = "";
  if (!completadas.length)
    listaCompletadas.append(
      el("li", "vacio", "No hay tareas completadas en este ciclo."),
    );
  for (const t of completadas) {
    const li = el("li");
    li.dataset.n = t.n;
    const detalle = el("div");
    detalle.append(
      el("p", "tarea", t.texto),
      el(
        "p",
        "motivo",
        NOMBRE[t.n] + " · Completada: " + fecha(t.resuelta),
      ),
      etiquetaCreador(t),
    );
    const vencimiento = etiquetaVencimiento(t);
    if (vencimiento) detalle.append(vencimiento);
    const ampliacion = etiquetaAmpliacion(t);
    if (ampliacion) detalle.append(ampliacion);
    li.append(icono("hecha"), detalle);
    listaCompletadas.append(li);
  }
}
function pintar(vista) {
  pintarInicio();
  for (const l of luces) {
    const n = l.dataset.n;
    l.querySelector("b").textContent = tareas.filter(
      (t) => t.n === n && !t.hecha,
    ).length;
    l.classList.toggle("on", vista ? vista === n : filtro === n);
    l.setAttribute("aria-pressed", filtro === n);
  }
  const ul = $("lista");
  ul.textContent = "";
  const ver = tareas
    .filter((t) => !t.hecha && (!filtro || t.n === filtro))
    .sort((a, b) => ORDEN[a.n] - ORDEN[b.n]);
  $("encabezado").textContent = filtro
    ? "Filtro: " + NOMBRE[filtro]
    : "Registro de pendientes";
  if (!ver.length)
    ul.append(
      el(
        "li",
        "vacio",
        filtro
          ? "No hay pendientes en este nivel."
          : "No hay pendientes registrados.",
      ),
    );
  for (const t of ver) {
    const li = el("li", t.hecha ? "hecha" : "");
    li.dataset.n = t.n;
    li.append(
      el("p", "tarea", t.texto),
      el(
        "p",
        "motivo",
        "Ocurrió: " +
          fecha(t.ocurrio || t.creada) +
          ". Solucionada: " +
          (t.hecha ? fecha(t.resuelta) : "pendiente") +
          ".",
      ),
      el(
        "p",
        "motivo",
        (t.hecha ? "Resuelta. " : NOMBRE[t.n] + ". ") + t.motivo,
      ),
      etiquetaCreador(t),
    );
    const estado = etiquetaEstado(t);
    if (estado) li.append(estado);
    const vencimiento = etiquetaVencimiento(t);
    if (vencimiento) li.append(vencimiento);
    const ampliacion = etiquetaAmpliacion(t);
    if (ampliacion) li.append(ampliacion);
    if (sesionActual.rol !== "supervisor") {
      const a = el("div", "acciones");
      const g = el("div", "puntos");
      g.setAttribute("aria-label", "Cambiar prioridad");
      g.setAttribute("role", "group");
      for (const n in NOMBRE) {
        const b = boton(
          ETIQUETA_PRIORIDAD[n],
          () => {
            if (t.n === n) return;
            cambiar("/" + t.id, "PATCH", {
              n,
              motivo: "Prioridad asignada manualmente.",
            });
          },
          "",
        );
        b.setAttribute("aria-pressed", t.n === n);
        g.append(b);
      }
      a.append(
        g,
        boton(
          t.estado === "en_proceso" ? "Pausar" : "Trabajar",
          async () => {
            if (t.estado !== "en_proceso") {
              await cambiar("/" + t.id + "/estado", "PATCH", {
                estado: "en_proceso",
              });
              return;
            }
            if (
              !(await cambiar("/" + t.id + "/estado", "PATCH", {
                estado: "pausada",
              }))
            )
              return;
            if (window.confirm("Tarea pausada. ¿Deseas ampliar su vencimiento?"))
              abrirDialogoAmpliacion({ ...t, estado: "pausada" });
          },
        ),
        boton("Ampliar vencimiento", () => abrirDialogoAmpliacion(t)),
        boton(t.hecha ? "Reabrir" : "Marcar resuelta", () =>
          cambiar("/" + t.id, "PATCH", { hecha: !t.hecha }),
        ),
        boton("Eliminar", async () => {
          if (!(await cambiar("/" + t.id, "DELETE"))) return;
          const v = $("aviso");
          v.textContent = "Registro eliminado. ";
          v.append(
            boton("Deshacer", async () => {
              if (await cambiar("/" + t.id + "/restaurar", "POST"))
                v.textContent = "";
            }),
          );
        }),
      );
      li.append(a);
    }
    li.append(icono(t.hecha ? "hecha" : t.n));
    ul.append(li);
  }
}
function previa() {
  const x = $("nueva").value.trim(),
    L = $("lectura");
  guardar("semaforo-borrador", x ? $("nueva").value : "");
  if (!x) {
    L.textContent = "La evaluación aparecerá mientras escribe.";
    $("forma").style.removeProperty("--c");
    vistaPrevia = null;
    pintar();
    return;
  }
  const r = clasificar(x);
  $("forma").style.setProperty("--c", "var(--" + r.n + ")");
  L.textContent = "";
  L.append(el("strong", "", "Evaluación: " + NOMBRE[r.n] + ". "), r.motivo);
  vistaPrevia = r.n;
  pintar(r.n);
}
$("nueva").oninput = previa;
let registrando = false;
$("forma").onsubmit = async (e) => {
  e.preventDefault();
  const x = $("nueva").value.trim();
  if (!x) {
    $("lectura").textContent = "Escriba la descripción antes de registrarla.";
    return;
  }
  if (registrando) return;
  registrando = true;
  filtro = null;
  const vencimiento = $("vencimiento").value;
  // Si falla el guardado, el texto se conserva en el formulario.
  if (
    await cambiar("", "POST", {
      texto: x,
      ...clasificar(x),
      vencimiento: vencimiento ? new Date(vencimiento).toISOString() : null,
    })
  ) {
    if ($("nueva").value.trim() === x) $("nueva").value = "";
    $("vencimiento").value = "";
    previa();
  }
  registrando = false;
};
for (const l of luces)
  l.onclick = () => {
    filtro = filtro === l.dataset.n ? null : l.dataset.n;
    pintar();
  };
const fecha = (ms) =>
  ms
    ? new Date(ms).toLocaleString("es-GT", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : "sin dato";
function abrirDialogoAmpliacion(tarea) {
  tareaAmpliando = tarea;
  $("vencimientoActual").textContent = tarea.vencimiento
    ? "Vencimiento actual: " + fecha(tarea.vencimiento)
    : "Esta tarea no tiene vencimiento asignado; indica uno nuevo.";
  $("nuevoVencimiento").value = "";
  $("motivoAmpliacion").value = "";
  $("dialogoAmpliacionAviso").textContent = "";
  $("dialogoAmpliacion").showModal();
  $("nuevoVencimiento").focus();
}
function corte(ahora) {
  const d = new Date(ahora);
  d.setUTCHours(19, 0, 0, 0);
  if (d.getTime() > ahora) d.setUTCDate(d.getUTCDate() - 1);
  return d.getTime();
}
function reloj() {
  const hoy = new Date().toLocaleDateString("es-GT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  $("hoy").textContent = hoy[0].toUpperCase() + hoy.slice(1);
  document.title =
    "Control de prioridades de TI, " + new Date().toLocaleDateString("es-GT");
  $("borrado").textContent =
    "El ciclo cambia todos los días a las 19:00 UTC; las tareas pendientes de ciclos anteriores permanecen visibles. Próximo ciclo: " +
    fecha(corte(Date.now()) + 864e5) +
    " (hora local).";
}
const serie = (ms) =>
  ms
    ? {
        t: "n",
        v: (ms - new Date(ms).getTimezoneOffset() * 6e4) / 864e5 + 25569,
        z: "dd/mm/yyyy hh:mm",
      }
    : "";
function libro(lista) {
  const filas = [
    [
      "Tarea",
      "Creada por",
      "Prioridad",
      "Estado",
      "Fecha y hora en que ocurrió",
      "Fecha y hora de solución",
      "Fecha y hora de vencimiento",
      "Motivo de la prioridad",
      "Última ampliación del vencimiento",
    ],
    ...lista.map((t) => [
      t.texto,
      t.creadoPor || "",
      NOMBRE[t.n],
      t.hecha
        ? "Completada"
        : t.estado === "en_proceso"
          ? "En proceso"
          : t.estado === "pausada"
            ? "Pausada"
            : "Pendiente",
      serie(t.ocurrio || t.creada),
      t.hecha ? serie(t.resuelta) : "",
      serie(t.vencimiento),
      t.motivo,
      t.ultimaAmpliacion
        ? `${t.ultimaAmpliacion.por} (${fecha(t.ultimaAmpliacion.fecha)}): ${t.ultimaAmpliacion.motivo}`
        : "",
    ]),
  ];
  const h = XLSX.utils.aoa_to_sheet(filas);
  h["!cols"] = [60, 32, 22, 16, 28, 26, 28, 70, 80].map((wch) => ({ wch }));
  h["!autofilter"] = { ref: h["!ref"] };
  const l = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(l, h, "Registro");
  return XLSX.write(l, { bookType: "xlsx", type: "array" });
}
function exportar(lista, dia) {
  const v = $("aviso");
  if (!lista.length) {
    v.textContent = "No hay registros para exportar.";
    return;
  }
  if (typeof XLSX === "undefined") {
    const mensaje =
      "No se pudo cargar la librería de Excel. Verifique su conexión a internet.";
    v.textContent = mensaje;
    notificarError(mensaje);
    return;
  }
  try {
    const nombre =
      "registro-ti-" + new Date(dia).toISOString().slice(0, 10) + ".xlsx";
    const blob = new Blob([libro(lista)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    v.textContent = "Archivo Excel descargado: " + nombre;
  } catch (e) {
    v.textContent = "No se descargó el archivo. Vuelva a intentarlo.";
    notificarError(e.message || v.textContent);
  }
}
$("exportar").onclick = async () => {
  if (sesionActual?.rol === "supervisor") return;
  if (await cargar()) exportar(tareas, Date.now());
};
$("anterior").onclick = async () => {
  if (sesionActual?.rol === "supervisor") return;
  try {
    const a = (await api("/anterior")).map(reclasificar);
    exportar(a, a[0] ? a[0].creada : Date.now());
  } catch (e) {
    $("aviso").textContent = e.message || SIN_CONEXION;
    notificarError(e.message || SIN_CONEXION);
  }
};
const revisar = () => {
  reloj();
  cargar(!falloCargaAvisado);
};
$("nueva").value = leer("semaforo-borrador") || "";
previa();

let timerRevision = null;
function mostrarAcceso(mensaje = "") {
  $("app").hidden = true;
  $("auth").hidden = false;
  sesionActual = null;
  $("loginForm").hidden = false;
  $("setupForm").hidden = true;
  $("authAviso").textContent = mensaje;
  if (timerRevision) {
    clearInterval(timerRevision);
    timerRevision = null;
  }
}
async function cargarUsuarios() {
  if (!sesionActual || sesionActual.rol !== "admin") return;
  try {
    usuarios = await authRequest("/users");
    pintarUsuarios();
  } catch (e) {
    $("usuariosAviso").textContent = e.message;
    notificarError(e.message);
  }
}
function iniciales(email) {
  return email
    .split("@")[0]
    .split(/[._-]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join("");
}
function fechaUsuario(valor) {
  const fechaCreacion = new Date(valor);
  return Number.isNaN(fechaCreacion.getTime())
    ? "Sin dato"
    : fechaCreacion.toLocaleDateString("es-GT", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}
function pintarUsuarios() {
  const busqueda = $("buscarUsuario").value.trim().toLowerCase();
  const rol = $("filtrarRol").value;
  const visibles = usuarios.filter(
    (usuario) =>
      usuario.email.toLowerCase().includes(busqueda) &&
      (!rol || usuario.rol === rol),
  );
  const lista = $("usuarios");
  lista.textContent = "";
  $("usuariosResumen").textContent =
    visibles.length === usuarios.length
      ? `${usuarios.length} ${usuarios.length === 1 ? "cuenta" : "cuentas"}`
      : `${visibles.length} de ${usuarios.length} cuentas`;
  $("usuariosTablaContenedor").hidden = visibles.length === 0;
  $("usuariosVacio").hidden = visibles.length !== 0;
  for (const usuario of visibles) {
    const fila = el("tr");
    const cuenta = el("td");
    const identidad = el("div", "cuenta-usuario");
    identidad.append(
      el("span", "avatar-usuario", iniciales(usuario.email)),
      el("span", "correo-usuario", usuario.email),
    );
    cuenta.append(identidad);
    const rolCelda = el("td");
    const nombresRol = {
      admin: "Administrador",
      tecnico: "Técnico",
      supervisor: "Supervisor",
    };
    rolCelda.append(
      el(
        "span",
        "insignia-rol " + usuario.rol,
        nombresRol[usuario.rol] || usuario.rol,
      ),
    );
    const fechaCelda = el("td", "", fechaUsuario(usuario.creado));
    const acciones = el("td");
    const grupo = el("div", "acciones-usuario");
    grupo.append(
      boton("Editar", () => abrirDialogoUsuario(usuario)),
      boton(
        "Eliminar",
        () => eliminarUsuario(usuario),
      ),
    );
    const eliminar = grupo.lastElementChild;
    const esMiCuenta = String(usuario.id) === String(sesionActual.id);
    if (esMiCuenta) {
      eliminar.disabled = true;
      eliminar.title = "No puedes eliminar tu propia cuenta.";
    }
    acciones.append(grupo);
    fila.append(cuenta, rolCelda, fechaCelda, acciones);
    lista.append(fila);
  }
}
function abrirDialogoUsuario(usuario = null) {
  usuarioEditandoId = usuario ? usuario.id : null;
  $("dialogoUsuarioTitulo").textContent = usuario
    ? "Editar usuario"
    : "Crear usuario";
  $("dialogoUsuarioDescripcion").textContent = usuario
    ? "Actualiza el correo, el acceso o el rol de esta cuenta."
    : "Crea una cuenta para que alguien pueda acceder al control de TI.";
  $("usuarioCorreo").value = usuario ? usuario.email : "";
  $("usuarioPassword").value = "";
  $("usuarioPassword").required = !usuario;
  $("usuarioPasswordAyuda").textContent = usuario
    ? "Déjala vacía para conservar la contraseña actual."
    : "Usa de 12 a 128 caracteres.";
  $("usuarioRol").value = usuario ? usuario.rol : "tecnico";
  $("guardarUsuario").textContent = usuario ? "Guardar cambios" : "Crear usuario";
  $("dialogoUsuarioAviso").textContent = "";
  $("dialogoUsuario").showModal();
  $("usuarioCorreo").focus();
}
async function eliminarUsuario(usuario) {
  if (String(usuario.id) === String(sesionActual.id)) {
    $("usuariosAviso").textContent = "No puedes eliminar tu propia cuenta.";
    return;
  }
  if (
    !window.confirm(
      `¿Eliminar la cuenta de ${usuario.email}? También se cerrarán sus sesiones.`,
    )
  )
    return;
  $("usuariosAviso").textContent = "";
  try {
    await authRequest("/users/" + usuario.id, "DELETE");
    $("usuariosAviso").textContent = "Cuenta eliminada.";
    await cargarUsuarios();
  } catch (e) {
    $("usuariosAviso").textContent = e.message;
    notificarError(e.message);
  }
}
function mostrarVista(nombre) {
  for (const [vista, seccion, pestana] of [
    ["inicio", "vistaInicio", "tabInicio"],
    ["tareas", "vistaTareas", "tabTareas"],
    ["usuarios", "vistaUsuarios", "tabUsuarios"],
  ]) {
    $(seccion).hidden = vista !== nombre;
    $(pestana).setAttribute(
      "aria-current",
      vista === nombre ? "page" : "false",
    );
  }
  if (nombre === "usuarios") cargarUsuarios();
}
async function mostrarAplicacion(usuario) {
  $("auth").hidden = true;
  $("app").hidden = false;
  sesionActual = usuario;
  reloj();
  $("usuarioActual").textContent = usuario.email;
  const esSupervisor = usuario.rol === "supervisor";
  $("vencimiento").required = esSupervisor;
  $("vencimiento").parentElement.querySelector("label").textContent =
    esSupervisor
      ? "Fecha y hora de vencimiento (obligatoria)"
      : "Fecha y hora de vencimiento (opcional)";
  $("exportaciones").hidden = usuario.rol === "supervisor";
  $("tabInicio").hidden = usuario.rol !== "admin";
  $("tabUsuarios").hidden = usuario.rol !== "admin";
  $("usuariosAviso").textContent = "";
  mostrarVista(usuario.rol === "admin" ? "inicio" : "tareas");
  await cargar();
  await cargarUsuarios();
  if (!timerRevision) timerRevision = setInterval(revisar, 15000);
}
async function iniciarAcceso() {
  try {
    const estado = await authRequest("/status");
    $("setupForm").hidden = !estado.setupAvailable;
    $("loginForm").hidden = estado.setupAvailable;
    $("authAviso").textContent = estado.setupAvailable
      ? "Crea la cuenta administradora inicial para comenzar."
      : "";
    if (estado.user) {
      await mostrarAplicacion(estado.user);
    }
  } catch {
    const mensaje = "No se pudo conectar con el servidor.";
    mostrarAcceso(mensaje);
    notificarError(mensaje);
  }
}

$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  $("authAviso").textContent = "";
  try {
    const resultado = await authRequest("/login", "POST", {
      email: $("loginEmail").value.trim(),
      password: $("loginPassword").value,
      remember: $("rememberDevice").checked,
    });
    $("loginPassword").value = "";
    await mostrarAplicacion(resultado.user);
  } catch (error) {
    $("authAviso").textContent = error.message;
    notificarError(error.message);
  }
};

$("tabInicio").onclick = () => mostrarVista("inicio");
$("tabTareas").onclick = () => mostrarVista("tareas");
$("tabUsuarios").onclick = () => mostrarVista("usuarios");
$("buscarUsuario").oninput = pintarUsuarios;
$("filtrarRol").onchange = pintarUsuarios;
$("nuevoUsuario").onclick = () => abrirDialogoUsuario();
$("cancelarUsuario").onclick = () => $("dialogoUsuario").close();
$("cancelarAmpliacion").onclick = () => {
  tareaAmpliando = null;
  $("dialogoAmpliacion").close();
};
$("formUsuario").onsubmit = async (e) => {
  e.preventDefault();
  $("dialogoUsuarioAviso").textContent = "";
  const datos = {
    email: $("usuarioCorreo").value.trim(),
    rol: $("usuarioRol").value,
  };
  if ($("usuarioPassword").value)
    datos.password = $("usuarioPassword").value;
  try {
    const ruta = usuarioEditandoId
      ? "/users/" + usuarioEditandoId
      : "/users";
    const resultado = await authRequest(
      ruta,
      usuarioEditandoId ? "PATCH" : "POST",
      datos,
    );
    if (
      usuarioEditandoId &&
      String(resultado.user.id) === String(sesionActual.id)
    ) {
      sesionActual = resultado.user;
      $("usuarioActual").textContent = resultado.user.email;
    }
    $("dialogoUsuario").close();
    $("usuariosAviso").textContent = usuarioEditandoId
      ? "Cambios guardados."
      : "Cuenta creada.";
    usuarioEditandoId = null;
    await cargarUsuarios();
  } catch (error) {
    $("dialogoUsuarioAviso").textContent = error.message;
    notificarError(error.message);
  }
};
$("formaAmpliacion").onsubmit = async (e) => {
  e.preventDefault();
  if (!tareaAmpliando) return;
  $("dialogoAmpliacionAviso").textContent = "";
  const nuevoVencimiento = new Date($("nuevoVencimiento").value).getTime();
  if (
    !Number.isFinite(nuevoVencimiento) ||
    nuevoVencimiento <= Date.now() ||
    (tareaAmpliando.vencimiento &&
      nuevoVencimiento <= tareaAmpliando.vencimiento)
  ) {
    $("dialogoAmpliacionAviso").textContent =
      "El nuevo vencimiento debe ser futuro y posterior al vencimiento actual.";
    return;
  }
  const tarea = tareaAmpliando;
  const guardada = await cambiar(
    "/" + tarea.id + "/ampliar",
    "POST",
    {
      vencimiento: new Date(nuevoVencimiento).toISOString(),
      motivo: $("motivoAmpliacion").value.trim(),
    },
  );
  if (guardada) {
    $("dialogoAmpliacion").close();
    tareaAmpliando = null;
    const yaPausada = tarea.estado === "pausada";
    const pausar = window.confirm(
      yaPausada
        ? "La tarea está pausada. ¿Deseas mantenerla pausada? Si eliges No, se reanudará en proceso."
        : "Vencimiento ampliado. ¿Deseas pausar la tarea?",
    );
    if (yaPausada && !pausar)
      await cambiar("/" + tarea.id + "/estado", "PATCH", {
        estado: "en_proceso",
      });
    else if (!yaPausada && pausar)
      await cambiar("/" + tarea.id + "/estado", "PATCH", {
        estado: "pausada",
      });
  }
};
$("formaPurgado").onsubmit = async (e) => {
  e.preventDefault();
  const fechaLimite = new Date($("purgarAntesDe").value);
  if (
    !Number.isFinite(fechaLimite.getTime()) ||
    fechaLimite.getTime() > Date.now()
  ) {
    $("avisoPurgado").textContent =
      "Selecciona una fecha y hora válida que no esté en el futuro.";
    return;
  }

  const antesDe = fechaLimite.toISOString();
  const botonPurgado = $("formaPurgado").querySelector("button[type=submit]");
  botonPurgado.disabled = true;
  $("avisoPurgado").textContent = "Revisando registros elegibles...";
  try {
    const consulta = await authRequest(
      "/admin/tareas-purgables?antesDe=" + encodeURIComponent(antesDe),
    );
    if (!consulta.total) {
      $("avisoPurgado").textContent =
        "No hay tareas completadas o eliminadas anteriores a esa fecha.";
      return;
    }

    const cantidad = new Intl.NumberFormat("es-GT").format(consulta.total);
    if (
      !window.confirm(
        `Se eliminarán permanentemente ${cantidad} tareas completadas o ya eliminadas, creadas antes de ${fecha(
          Date.parse(consulta.antesDe),
        )}.\n\nLas tareas pendientes se conservarán. También se eliminarán sus alertas de Telegram e historial de ampliaciones. Esta acción no se puede deshacer. ¿Continuar?`,
      )
    ) {
      $("avisoPurgado").textContent = "No se eliminó ningún registro.";
      return;
    }

    const resultado = await authRequest(
      "/admin/tareas-purgables",
      "DELETE",
      { antesDe },
    );
    $("avisoPurgado").textContent =
      "Se eliminaron permanentemente " +
      new Intl.NumberFormat("es-GT").format(resultado.eliminadas) +
      " tareas.";
    await cargar(false);
  } catch (error) {
    $("avisoPurgado").textContent = error.message;
    notificarError(error.message);
  } finally {
    botonPurgado.disabled = false;
  }
};

$("setupForm").onsubmit = async (e) => {
  e.preventDefault();
  $("authAviso").textContent = "";
  try {
    const resultado = await authRequest("/setup", "POST", {
      token: $("setupToken").value,
      email: $("setupEmail").value.trim(),
      password: $("setupPassword").value,
      remember: $("setupRemember").checked,
    });
    $("setupToken").value = "";
    $("setupPassword").value = "";
    await mostrarAplicacion(resultado.user);
  } catch (error) {
    $("authAviso").textContent = error.message;
    notificarError(error.message);
  }
};

$("cerrarSesion").onclick = async () => {
  try {
    await authRequest("/logout", "POST", {});
    mostrarAcceso("Sesión cerrada.");
  } catch (error) {
    $("aviso").textContent = error.message;
    notificarError(error.message);
  }
};

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("app").hidden) revisar();
});
iniciarAcceso();
