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
    /\b(servidor(es)?|base de datos|firewall|produccion|erp|facturacion|nomina|respaldos?|backup|copia de seguridad|correo|vpn|dominio|internet|red|pagos?|ventas)\b/,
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
  const motivo = hallados.length
    ? hallados.map((h) => h[2] + (h[4] ? " («" + h[4] + "»)" : "")).join("; ")
    : "no se identificaron indicios de falla ni de urgencia";
  return { n, motivo: motivo[0].toUpperCase() + motivo.slice(1) + "." };
}

const NOMBRE = {
    rojo: "Atención inmediata",
    amarillo: "Atención prioritaria",
    verde: "Atención programada",
  },
  ORDEN = { rojo: 0, amarillo: 1, verde: 2 };
const $ = (i) => document.getElementById(i),
  luces = [...document.querySelectorAll(".luz")];
const leer = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch (e) {
    return null;
  }
};
const guardar = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    return false;
  }
};
// Las tareas viven en PostgreSQL; el navegador solo guarda el borrador.
async function api(ruta, metodo = "GET", datos) {
  const r = await fetch("/api/tareas" + ruta, {
    method: metodo,
    headers: datos ? { "Content-Type": "application/json" } : {},
    body: datos ? JSON.stringify(datos) : undefined,
  });
  if (r.status === 401) {
    mostrarAcceso("La sesión venció. Inicia sesión de nuevo.");
    throw new Error("AUTH_REQUIRED");
  }
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function authRequest(ruta, metodo = "GET", datos) {
  const r = await fetch("/api/auth" + ruta, {
    method: metodo,
    headers: datos ? { "Content-Type": "application/json" } : {},
    body: datos ? JSON.stringify(datos) : undefined,
  });
  const contenido = r.status === 204 ? null : await r.json();
  if (!r.ok) {
    const error = new Error(contenido?.error || "No se pudo completar la solicitud.");
    error.status = r.status;
    throw error;
  }
  return contenido;
}
const reclasificar = (t) =>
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
  usuarioEditandoId = null;
const SIN_CONEXION =
  "No se pudo conectar con el servidor. Los cambios no se están guardando.";
async function cargar() {
  const v = ++version;
  try {
    const lista = (await api("")).map(reclasificar);
    if (v !== version) return true;
    if ($("aviso").textContent === SIN_CONEXION) $("aviso").textContent = "";
    const nueva = JSON.stringify(lista);
    if (nueva !== firma) {
      firma = nueva;
      tareas = lista;
      pintar(vistaPrevia);
    }
    return true;
  } catch (e) {
    $("aviso").textContent = SIN_CONEXION;
    return false;
  }
}
// Ejecuta un cambio en el servidor y vuelve a leer la lista.
async function cambiar(ruta, metodo, datos) {
  try {
    await api(ruta, metodo, datos);
  } catch (e) {
    await cargar();
    $("aviso").textContent = "No se guardó el cambio. Vuelva a intentarlo.";
    return false;
  }
  await cargar();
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
function pintar(vista) {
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
    .filter((t) => !filtro || t.n === filtro)
    .sort((a, b) => a.hecha - b.hecha || ORDEN[a.n] - ORDEN[b.n]);
  $("encabezado").textContent = filtro
    ? "Filtro: " + NOMBRE[filtro]
    : "Registro de pendientes";
  if (!ver.length)
    ul.append(
      el(
        "li",
        "vacio",
        filtro
          ? "No hay registros en este nivel."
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
    );
    const a = el("div", "acciones"),
      g = el("div", "puntos");
    g.setAttribute("aria-label", "Cambiar prioridad");
    g.setAttribute("role", "group");
    for (const n in NOMBRE) {
      const b = boton(
        n[0].toUpperCase() + n.slice(1),
        () => {
          if (t.n !== n)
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
  // Si falla el guardado, el texto se conserva en el formulario.
  if (await cambiar("", "POST", { texto: x, ...clasificar(x) })) {
    if ($("nueva").value.trim() === x) $("nueva").value = "";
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
    "La lista se reinicia todos los días a las 19:00 UTC. Próximo reinicio: " +
    fecha(corte(Date.now()) + 864e5) +
    " (hora local). Los registros anteriores se conservan en la base de datos.";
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
      "Prioridad",
      "Estado",
      "Fecha y hora en que ocurrió",
      "Fecha y hora de solución",
      "Motivo de la prioridad",
    ],
    ...lista.map((t) => [
      t.texto,
      NOMBRE[t.n],
      t.hecha ? "Solucionada" : "Pendiente",
      serie(t.ocurrio || t.creada),
      t.hecha ? serie(t.resuelta) : "",
      t.motivo,
    ]),
  ];
  const h = XLSX.utils.aoa_to_sheet(filas);
  h["!cols"] = [60, 22, 13, 28, 26, 70].map((wch) => ({ wch }));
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
    v.textContent =
      "No se pudo cargar la librería de Excel. Verifique su conexión a internet.";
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
  }
}
$("exportar").onclick = async () => {
  if (await cargar()) exportar(tareas, Date.now());
};
$("anterior").onclick = async () => {
  try {
    const a = (await api("/anterior")).map(reclasificar);
    exportar(a, a[0] ? a[0].creada : Date.now());
  } catch (e) {
    $("aviso").textContent = SIN_CONEXION;
  }
};
const revisar = () => {
  reloj();
  cargar();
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
    rolCelda.append(
      el(
        "span",
        "insignia-rol" + (usuario.rol === "admin" ? " admin" : ""),
        usuario.rol === "admin" ? "Administrador" : "Usuario",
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
  $("usuarioRol").value = usuario ? usuario.rol : "usuario";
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
  }
}
function mostrarVista(nombre) {
  const verUsuarios = nombre === "usuarios";
  $("vistaTareas").hidden = verUsuarios;
  $("vistaUsuarios").hidden = !verUsuarios;
  $("tabTareas").setAttribute("aria-current", String(!verUsuarios));
  $("tabUsuarios").setAttribute("aria-current", String(verUsuarios));
  if (verUsuarios) cargarUsuarios();
}
async function mostrarAplicacion(usuario) {
  $("auth").hidden = true;
  $("app").hidden = false;
  sesionActual = usuario;
  $("usuarioActual").textContent = usuario.email;
  $("tabUsuarios").hidden = usuario.rol !== "admin";
  $("usuariosAviso").textContent = "";
  mostrarVista("tareas");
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
    mostrarAcceso("No se pudo conectar con el servidor.");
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
  }
};

$("tabTareas").onclick = () => mostrarVista("tareas");
$("tabUsuarios").onclick = () => mostrarVista("usuarios");
$("buscarUsuario").oninput = pintarUsuarios;
$("filtrarRol").onchange = pintarUsuarios;
$("nuevoUsuario").onclick = () => abrirDialogoUsuario();
$("cancelarUsuario").onclick = () => $("dialogoUsuario").close();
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
  }
};

$("cerrarSesion").onclick = async () => {
  try {
    await authRequest("/logout", "POST", {});
    mostrarAcceso("Sesión cerrada.");
  } catch (error) {
    $("aviso").textContent = error.message;
  }
};

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("app").hidden) revisar();
});
iniciarAcceso();
