require("./db/config");
const path = require("node:path");
const {
  createHash,
  randomBytes,
  scrypt: scryptCallback,
  timingSafeEqual,
} = require("node:crypto");
const { promisify } = require("node:util");
const express = require("express");
const { Pool } = require("pg");
const {
  ROLES,
  ampliacionValida,
  fechaLimitePurgadoValida,
  motivoAmpliacionValido,
  puedeGestionarTareas,
  prioridadNotificable,
  transicionTareaValida,
  vencimientoSupervisorValido,
} = require("./task-rules");

const scrypt = promisify(scryptCallback);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined,
});
pool.on("error", (e) => console.error("PostgreSQL: " + e.message));

const app = express();
app.use(express.json({ limit: "10kb" }));
app.use((req, res, next) => {
  if (!Buffer.isBuffer(req.body)) return next();
  if (req.body.length > 10 * 1024)
    return res.status(413).json({ error: "La solicitud es demasiado grande." });
  try {
    req.body = req.body.length ? JSON.parse(req.body.toString("utf8")) : {};
    next();
  } catch {
    res.status(400).json({ error: "El cuerpo JSON no es válido." });
  }
});

// Solo se publican estos archivos; así .env y el código del servidor no se exponen.
for (const [ruta, archivo] of [
  ["/", "index.html"],
  ["/script.js", "script.js"],
  ["/styles.css", "styles.css"],
])
  app.get(ruta, (req, res) => res.sendFile(path.join(__dirname, archivo)));

const COOKIE_SEGURA =
  process.env.NODE_ENV === "production" || process.env.NETLIFY === "true";
const TOKEN_COOKIE = COOKIE_SEGURA
  ? "__Host-control_it_session"
  : "control_it_session";
const DURACION_SESION = 12 * 60 * 60 * 1000;
const DURACION_DISPOSITIVO = 30 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function leerCookie(req, nombre) {
  const cookies = req.headers.cookie || "";
  for (const parte of cookies.split(";")) {
    const separador = parte.indexOf("=");
    if (separador < 0) continue;
    if (parte.slice(0, separador).trim() === nombre)
      return parte.slice(separador + 1).trim();
  }
  return "";
}

function cookie(token, maxAge) {
  const atributos = [
    `${TOKEN_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(maxAge / 1000)}`,
  ];
  if (COOKIE_SEGURA) atributos.push("Secure");
  return atributos.join("; ");
}

function borrarCookie() {
  const atributos = [
    `${TOKEN_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (COOKIE_SEGURA) atributos.push("Secure");
  return atributos.join("; ");
}

async function emitirSesion(res, usuario, recordar) {
  const token = randomBytes(32).toString("hex");
  const duracion = recordar ? DURACION_DISPOSITIVO : DURACION_SESION;
  await pool.query(
    "INSERT INTO sesiones (token_hash, usuario_id, expira) VALUES ($1, $2, $3)",
    [hashToken(token), usuario.id, new Date(Date.now() + duracion)],
  );
  res.setHeader("Set-Cookie", cookie(token, duracion));
}

async function autenticar(req, res, next) {
  const token = leerCookie(req, TOKEN_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token)) {
    res.status(401).json({ error: "Inicia sesión para continuar." });
    return;
  }
  try {
    const resultado = await pool.query(
      `SELECT u.id, u.email, u.rol, s.token_hash
     FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira > now()`,
      [hashToken(token)],
    );
    if (!resultado.rowCount) {
      res.setHeader("Set-Cookie", borrarCookie());
      res
        .status(401)
        .json({ error: "La sesión venció. Inicia sesión de nuevo." });
      return;
    }
    req.usuario = resultado.rows[0];
    req.tokenHash = resultado.rows[0].token_hash;
    next();
  } catch (e) {
    next(e);
  }
}

function soloAdmin(req, res, next) {
  if (req.usuario.rol !== "admin") {
    res.status(403).json({ error: "Se requiere una cuenta administradora." });
    return;
  }
  next();
}

function soloAdminOTecnico(req, res, next) {
  if (!puedeGestionarTareas(req.usuario.rol)) {
    res.status(403).json({
      error: "El rol supervisor solo puede registrar nuevas solicitudes.",
    });
    return;
  }
  next();
}

function origenValido(req, res, next) {
  const origen = req.get("origin");
  if (!origen) return next();
  try {
    const host = req.get("x-forwarded-host") || req.get("host");
    if (new URL(origen).host === host) return next();
  } catch {
    // Rechaza un Origin inválido sin revelar detalles.
  }
  res.status(403).json({ error: "Origen no permitido." });
}

function emailValido(email) {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

async function crearHashPassword(password) {
  const sal = randomBytes(16);
  const derivada = await scrypt(password, sal, 64);
  return `scrypt$${sal.toString("hex")}$${derivada.toString("hex")}`;
}

async function passwordCorrecta(password, guardada) {
  const partes = guardada.split("$");
  if (partes.length !== 3 || partes[0] !== "scrypt") return false;
  const sal = Buffer.from(partes[1], "hex");
  const esperada = Buffer.from(partes[2], "hex");
  if (sal.length !== 16 || esperada.length !== 64) return false;
  const calculada = await scrypt(password, sal, esperada.length);
  return timingSafeEqual(esperada, calculada);
}

async function registrarUsuario(email, password, rol, db = pool) {
  const hash = await crearHashPassword(password);
  const resultado = await db.query(
    "INSERT INTO usuarios (email, password_hash, rol) VALUES ($1, $2, $3) RETURNING id, email, rol",
    [email.toLowerCase(), hash, rol],
  );
  return resultado.rows[0];
}

app.use("/api", origenValido);

app.get("/api/auth/status", async (req, res, next) => {
  try {
    const resultado = await pool.query(
      "SELECT EXISTS (SELECT 1 FROM usuarios) AS existe",
    );
    const token = leerCookie(req, TOKEN_COOKIE);
    let usuario = null;
    if (/^[a-f0-9]{64}$/.test(token)) {
      const sesion = await pool.query(
        `SELECT u.id, u.email, u.rol
         FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
         WHERE s.token_hash = $1 AND s.expira > now()`,
        [hashToken(token)],
      );
      usuario = sesion.rows[0] || null;
      if (!usuario) res.setHeader("Set-Cookie", borrarCookie());
    }
    res.json({
      setupAvailable:
        !resultado.rows[0].existe && Boolean(process.env.SETUP_TOKEN),
      user: usuario,
    });
  } catch (e) {
    next(e);
  }
});

app.post("/api/auth/setup", async (req, res, next) => {
  const { token, email, password, remember } = req.body ?? {};
  const secreto = process.env.SETUP_TOKEN || "";
  const coincide =
    typeof token === "string" &&
    Boolean(secreto) &&
    timingSafeEqual(
      createHash("sha256").update(token).digest(),
      createHash("sha256").update(secreto).digest(),
    );
  if (!coincide)
    return res
      .status(403)
      .json({ error: "Token de configuración incorrecto." });
  if (
    !emailValido(email) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    return res.status(400).json({
      error: "Usa un correo válido y una contraseña de 12 a 128 caracteres.",
    });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE usuarios IN EXCLUSIVE MODE");
    const existe = await client.query("SELECT 1 FROM usuarios LIMIT 1");
    if (existe.rowCount) {
      await client.query("ROLLBACK");
      return res
        .status(409)
        .json({ error: "La configuración inicial ya se completó." });
    }
    const usuario = await registrarUsuario(email, password, "admin", client);
    await client.query("COMMIT");
    await emitirSesion(res, usuario, Boolean(remember));
    res.status(201).json({ user: usuario });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    next(e);
  } finally {
    client.release();
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  const { email, password, remember } = req.body ?? {};
  if (
    !emailValido(email) ||
    typeof password !== "string" ||
    password.length > 128
  )
    return res.status(400).json({ error: "Correo o contraseña no válidos." });
  try {
    const resultado = await pool.query(
      "SELECT id, email, rol, password_hash FROM usuarios WHERE email = $1",
      [email.toLowerCase()],
    );
    const usuario = resultado.rows[0];
    const valida = usuario
      ? await passwordCorrecta(password, usuario.password_hash)
      : (await scrypt(password, Buffer.alloc(16), 64), false);
    if (!valida)
      return res
        .status(401)
        .json({ error: "Correo o contraseña incorrectos." });
    await emitirSesion(res, usuario, Boolean(remember));
    res.json({
      user: { id: usuario.id, email: usuario.email, rol: usuario.rol },
    });
  } catch (e) {
    next(e);
  }
});

app.post("/api/auth/logout", autenticar, async (req, res, next) => {
  try {
    await pool.query("DELETE FROM sesiones WHERE token_hash = $1", [
      req.tokenHash,
    ]);
    res.setHeader("Set-Cookie", borrarCookie());
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

app.get("/api/auth/me", autenticar, (req, res) => {
  res.json({
    user: {
      id: req.usuario.id,
      email: req.usuario.email,
      rol: req.usuario.rol,
    },
  });
});

app.get("/api/auth/users", autenticar, soloAdmin, async (req, res, next) => {
  try {
    const resultado = await pool.query(
      "SELECT id, email, rol, creado FROM usuarios ORDER BY creado, id",
    );
    res.json(resultado.rows);
  } catch (e) {
    next(e);
  }
});

app.post("/api/auth/users", autenticar, soloAdmin, async (req, res, next) => {
  const { email, password, rol = "tecnico" } = req.body ?? {};
  if (
    !emailValido(email) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    !ROLES.includes(rol)
  )
    return res.status(400).json({
      error:
        "Usa un correo válido, una contraseña de 12 a 128 caracteres y un rol válido.",
    });
  try {
    const usuario = await registrarUsuario(email, password, rol);
    res.status(201).json({ user: usuario });
  } catch (e) {
    if (e.code === "23505")
      return res
        .status(409)
        .json({ error: "Ya existe una cuenta con ese correo." });
    next(e);
  }
});

app.patch(
  "/api/auth/users/:id",
  autenticar,
  soloAdmin,
  async (req, res, next) => {
    const { email, password, rol } = req.body ?? {};
    if (
      (email !== undefined && !emailValido(email)) ||
      (password !== undefined &&
        (typeof password !== "string" ||
          password.length < 12 ||
          password.length > 128)) ||
      (rol !== undefined && !ROLES.includes(rol)) ||
      (email === undefined && password === undefined && rol === undefined)
    )
      return res.status(400).json({ error: "Datos de usuario no válidos." });

    try {
      const passwordHash =
        password === undefined ? null : await crearHashPassword(password);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("LOCK TABLE usuarios IN EXCLUSIVE MODE");
        const actual = await client.query(
          "SELECT id, email, rol, creado FROM usuarios WHERE id = $1 FOR UPDATE",
          [req.params.id],
        );
        if (!actual.rowCount) {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "El usuario no existe." });
        }

        const usuarioActualizado = actual.rows[0];
        const nuevoRol = rol ?? usuarioActualizado.rol;
        if (
          String(usuarioActualizado.id) === String(req.usuario.id) &&
          nuevoRol !== "admin"
        ) {
          await client.query("ROLLBACK");
          return res
            .status(409)
            .json({ error: "No puedes quitarte tu propio rol de administrador." });
        }
        if (usuarioActualizado.rol === "admin" && nuevoRol !== "admin") {
          const otrosAdministradores = await client.query(
            "SELECT count(*)::int AS total FROM usuarios WHERE rol = 'admin' AND id <> $1",
            [req.params.id],
          );
          if (otrosAdministradores.rows[0].total === 0) {
            await client.query("ROLLBACK");
            return res.status(409).json({
              error: "Debe permanecer al menos un administrador.",
            });
          }
        }

        const resultado = await client.query(
          `UPDATE usuarios
           SET email = $2,
               rol = $3,
               password_hash = COALESCE($4, password_hash)
           WHERE id = $1
           RETURNING id, email, rol, creado`,
          [
            req.params.id,
            email === undefined ? usuarioActualizado.email : email.toLowerCase(),
            nuevoRol,
            passwordHash,
          ],
        );
        if (passwordHash) {
          await client.query(
            "DELETE FROM sesiones WHERE usuario_id = $1 AND token_hash <> $2",
            [req.params.id, req.tokenHash],
          );
        }
        await client.query("COMMIT");
        res.json({ user: resultado.rows[0] });
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        if (e.code === "23505")
          return res
            .status(409)
            .json({ error: "Ya existe una cuenta con ese correo." });
        next(e);
      } finally {
        client.release();
      }
    } catch (e) {
      next(e);
    }
  },
);

app.delete(
  "/api/auth/users/:id",
  autenticar,
  soloAdmin,
  async (req, res, next) => {
    if (String(req.params.id) === String(req.usuario.id))
      return res
        .status(409)
        .json({ error: "No puedes eliminar tu propia cuenta." });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("LOCK TABLE usuarios IN EXCLUSIVE MODE");
      const objetivo = await client.query(
        "SELECT id, rol FROM usuarios WHERE id = $1 FOR UPDATE",
        [req.params.id],
      );
      if (!objetivo.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "El usuario no existe." });
      }
      if (objetivo.rows[0].rol === "admin") {
        const otrosAdministradores = await client.query(
          "SELECT count(*)::int AS total FROM usuarios WHERE rol = 'admin' AND id <> $1",
          [req.params.id],
        );
        if (otrosAdministradores.rows[0].total === 0) {
          await client.query("ROLLBACK");
          return res
            .status(409)
            .json({ error: "Debe permanecer al menos un administrador." });
        }
      }
      await client.query("DELETE FROM usuarios WHERE id = $1", [req.params.id]);
      await client.query("COMMIT");
      res.status(204).end();
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      client.release();
    }
  },
);

// El ciclo de trabajo se reinicia cada día a las 19:00 UTC.
function corte(ahora = Date.now()) {
  const d = new Date(ahora);
  d.setUTCHours(19, 0, 0, 0);
  if (d.getTime() > ahora) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

const SELECCION_TAREAS = `SELECT t.*,
  ampliacion.motivo AS ultima_ampliacion_motivo,
  ampliacion.usuario_email AS ultima_ampliacion_por,
  ampliacion.creada AS ultima_ampliacion_fecha
  FROM tareas t
  LEFT JOIN LATERAL (
    SELECT motivo, usuario_email, creada
      FROM tarea_extensiones
     WHERE tarea_id = t.id
     ORDER BY creada DESC, id DESC
     LIMIT 1
  ) ampliacion ON true`;

const aTarea = (f) => {
  const ahora = Date.now();
  const escalada = !f.hecha && ahora - new Date(f.creada).getTime() > 864e5;
  const vencimientoCercano =
    !f.hecha &&
    Boolean(f.vence_en) &&
    new Date(f.vence_en).getTime() - ahora <= 3 * 60 * 60 * 1000;
  const elevacionPorVencimiento = vencimientoCercano && f.n === "verde";
  const n = escalada
    ? "rojo"
    : elevacionPorVencimiento
      ? "amarillo"
      : f.n;
  const motivo = [
    escalada &&
      "Prioridad elevada automáticamente a crítica por más de 24 horas en cola.",
    elevacionPorVencimiento &&
      "Prioridad elevada automáticamente a prioritaria porque el vencimiento está a tres horas o menos.",
    f.motivo,
  ]
    .filter(Boolean)
    .join(" ");
  return {
    id: f.id,
    texto: f.texto,
    n,
    motivo,
    hecha: f.hecha,
    estado: f.estado,
    creadoPor: f.solicitante_email || null,
    creada: new Date(f.creada).getTime(),
    ocurrio: new Date(f.ocurrio).getTime(),
    vencimiento: f.vence_en ? new Date(f.vence_en).getTime() : null,
    escalada,
    vencimientoCercano,
    resuelta: f.resuelta ? new Date(f.resuelta).getTime() : null,
    ultimaAmpliacion: f.ultima_ampliacion_motivo
      ? {
          motivo: f.ultima_ampliacion_motivo,
          por: f.ultima_ampliacion_por,
          fecha: new Date(f.ultima_ampliacion_fecha).getTime(),
        }
      : null,
  };
};

const NIVELES = ["rojo", "amarillo", "verde"];
const textoValido = (x, max) =>
  typeof x === "string" && x.trim() !== "" && x.length <= max;
const fechaHoraValida = (valor) =>
  valor === null ||
  (typeof valor === "string" && Number.isFinite(Date.parse(valor)));

app.get(
  "/api/auth/admin/tareas-purgables",
  autenticar,
  soloAdmin,
  async (req, res) => {
    const { antesDe } = req.query;
    if (!fechaLimitePurgadoValida(antesDe))
      return res.status(400).json({
        error: "Indica una fecha y hora válida que no esté en el futuro.",
      });
    const resultado = await pool.query(
      `SELECT count(*)::int AS total
         FROM tareas
        WHERE creada < $1
          AND (hecha = true OR eliminada IS NOT NULL)`,
      [new Date(antesDe)],
    );
    res.json({
      antesDe: new Date(antesDe).toISOString(),
      total: resultado.rows[0].total,
    });
  },
);

app.delete(
  "/api/auth/admin/tareas-purgables",
  autenticar,
  soloAdmin,
  async (req, res) => {
    const { antesDe } = req.body ?? {};
    if (!fechaLimitePurgadoValida(antesDe))
      return res.status(400).json({
        error: "Indica una fecha y hora válida que no esté en el futuro.",
      });
    const resultado = await pool.query(
      `DELETE FROM tareas
        WHERE creada < $1
          AND (hecha = true OR eliminada IS NOT NULL)
        RETURNING id`,
      [new Date(antesDe)],
    );
    res.json({ eliminadas: resultado.rowCount });
  },
);

app.use("/api/tareas", autenticar);

app.get("/api/tareas", async (req, res) => {
  const r = await pool.query(
    `${SELECCION_TAREAS}
     WHERE t.eliminada IS NULL AND (t.creada >= $1 OR t.hecha = false)
     ORDER BY t.creada, t.id`,
    [corte()],
  );
  res.json(r.rows.map(aTarea));
});

// Último ciclo anterior que tenga registros.
app.get("/api/tareas/anterior", soloAdminOTecnico, async (req, res) => {
  const actual = corte();
  const ultima = await pool.query(
    "SELECT max(creada) AS creada FROM tareas WHERE eliminada IS NULL AND creada < $1",
    [actual],
  );
  const { creada } = ultima.rows[0];
  if (!creada) return res.json([]);
  const desde = corte(creada.getTime());
  const hasta = new Date(desde.getTime() + 864e5);
  const r = await pool.query(
    `${SELECCION_TAREAS}
     WHERE t.eliminada IS NULL AND t.creada >= $1 AND t.creada < $2
     ORDER BY t.creada, t.id`,
    [desde, hasta],
  );
  res.json(r.rows.map(aTarea));
});

app.post("/api/tareas", async (req, res) => {
  const { texto, n, motivo, vencimiento = null } = req.body ?? {};
  if (!vencimientoSupervisorValido(req.usuario.rol, vencimiento))
    return res.status(400).json({
      error: "El supervisor debe indicar un vencimiento futuro para la solicitud.",
    });
  if (
    !textoValido(texto, 400) ||
    !NIVELES.includes(n) ||
    !textoValido(motivo, 2000) ||
    !fechaHoraValida(vencimiento)
  )
    return res.status(400).json({ error: "Datos de la tarea no válidos." });
  const r = await pool.query(
    `INSERT INTO tareas (texto, n, motivo, vence_en, solicitante_email)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [texto.trim(), n, motivo, vencimiento, req.usuario.email],
  );
  res.status(201).json(aTarea(r.rows[0]));
});

app.param("id", (req, res, next, id) => {
  if (/^\d{1,15}$/.test(id)) return next();
  res.status(400).json({ error: "Identificador no válido." });
});

const responder = (res, r) =>
  r.rowCount
    ? res.json(aTarea(r.rows[0]))
    : res.status(404).json({ error: "La tarea no existe." });

// Cambia la prioridad manual o resuelve/reabre una tarea.
app.patch("/api/tareas/:id", async (req, res, next) => {
  if (req.usuario.rol === "supervisor")
    return res.status(403).json({
      error: "El rol supervisor solo puede registrar nuevas solicitudes.",
    });
  const { n, motivo, hecha, vencimiento } = req.body ?? {};
  const cambiaPrioridad = n !== undefined || motivo !== undefined;
  if (vencimiento !== undefined)
    return res.status(400).json({
      error: "El vencimiento solo se puede definir al registrar la tarea.",
    });
  if (typeof hecha === "boolean" && cambiaPrioridad)
    return res.status(400).json({ error: "Cambio no válido." });
  if (typeof hecha === "boolean") {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const actual = await client.query(
        `SELECT * FROM tareas
          WHERE id = $1 AND eliminada IS NULL
          FOR UPDATE`,
        [req.params.id],
      );
      if (!actual.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "La tarea no existe." });
      }

      const tarea = actual.rows[0];
      if (tarea.hecha === hecha) {
        await client.query("COMMIT");
        return res.json(aTarea(tarea));
      }

      const prioridad = hecha ? aTarea({ ...tarea, hecha: false }).n : null;
      const actualizada = await client.query(
        `UPDATE tareas
            SET hecha = $2,
                estado = CASE WHEN $2 THEN 'completada' ELSE 'pendiente' END,
                resuelta = CASE WHEN $2 THEN now() END
          WHERE id = $1
          RETURNING *`,
        [req.params.id, hecha],
      );
      let correoEnCola = false;
      if (
        hecha &&
        prioridadNotificable(prioridad) &&
        emailValido(tarea.solicitante_email)
      ) {
        const notificacion = await client.query(
          `INSERT INTO email_notificaciones
             (tarea_id, destinatario, tarea_texto, prioridad, completada_en)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tarea_id) DO NOTHING
           RETURNING id`,
          [
            tarea.id,
            tarea.solicitante_email,
            tarea.texto,
            prioridad,
            actualizada.rows[0].resuelta,
          ],
        );
        correoEnCola = notificacion.rowCount > 0;
      }

      await client.query("COMMIT");
      return res.json({
        ...aTarea(actualizada.rows[0]),
        ...(correoEnCola ? { correoEnCola: true } : {}),
      });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      client.release();
    }
    return;
  }
  if (
    !cambiaPrioridad ||
    !NIVELES.includes(n) ||
    !textoValido(motivo, 2000)
  )
    return res.status(400).json({ error: "Cambio no válido." });
  return responder(
    res,
    await pool.query(
      "UPDATE tareas SET n = $2, motivo = $3 WHERE id = $1 AND eliminada IS NULL RETURNING *",
      [req.params.id, n, motivo],
    ),
  );
});

app.patch(
  "/api/tareas/:id/estado",
  soloAdminOTecnico,
  async (req, res, next) => {
    const { estado } = req.body ?? {};
    if (!["en_proceso", "pausada"].includes(estado))
      return res.status(400).json({ error: "Estado de tarea no válido." });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const actual = await client.query(
        `SELECT * FROM tareas
          WHERE id = $1 AND eliminada IS NULL
          FOR UPDATE`,
        [req.params.id],
      );
      if (!actual.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "La tarea no existe." });
      }

      const tarea = actual.rows[0];
      if (tarea.hecha) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "No se puede cambiar el estado de una tarea completada.",
        });
      }
      if (tarea.estado === estado) {
        await client.query("COMMIT");
        return res.json(aTarea(tarea));
      }
      if (!transicionTareaValida(tarea.estado, estado)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error:
            estado === "pausada"
              ? "Solo se puede pausar una tarea en proceso."
              : "La tarea no se puede poner en proceso desde su estado actual.",
        });
      }

      const actualizada = await client.query(
        `UPDATE tareas
            SET estado = $2
          WHERE id = $1
          RETURNING *`,
        [req.params.id, estado],
      );
      await client.query("COMMIT");
      return res.json(aTarea(actualizada.rows[0]));
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      client.release();
    }
  },
);

app.post(
  "/api/tareas/:id/ampliar",
  soloAdminOTecnico,
  async (req, res, next) => {
    const { vencimiento, motivo } = req.body ?? {};
    if (
      !fechaHoraValida(vencimiento) ||
      !vencimiento ||
      !motivoAmpliacionValido(motivo)
    )
      return res.status(400).json({
        error: "Indica un vencimiento nuevo y una explicación de hasta 2000 caracteres.",
      });
    if (!ampliacionValida(vencimiento, null))
      return res.status(400).json({
        error: "El nuevo vencimiento debe estar en el futuro.",
      });

    const nuevoVencimiento = new Date(vencimiento);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const actual = await client.query(
        `SELECT id, hecha, vence_en
           FROM tareas
          WHERE id = $1 AND eliminada IS NULL
          FOR UPDATE`,
        [req.params.id],
      );
      if (!actual.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "La tarea no existe." });
      }
      const tarea = actual.rows[0];
      if (tarea.hecha) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "No se puede ampliar el vencimiento de una tarea resuelta.",
        });
      }
      if (!ampliacionValida(vencimiento, tarea.vence_en)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "El nuevo vencimiento debe ser posterior al vencimiento actual.",
        });
      }

      const actualizada = await client.query(
        `UPDATE tareas
            SET vence_en = $2
          WHERE id = $1
          RETURNING *`,
        [req.params.id, nuevoVencimiento],
      );
      const ampliacion = await client.query(
        `INSERT INTO tarea_extensiones
           (tarea_id, usuario_id, usuario_email, vence_anterior, vence_nuevo, motivo)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING creada`,
        [
          req.params.id,
          req.usuario.id,
          req.usuario.email,
          tarea.vence_en,
          nuevoVencimiento,
          motivo.trim(),
        ],
      );
      await client.query("COMMIT");
      res.json({
        ...aTarea(actualizada.rows[0]),
        ultimaAmpliacion: {
          motivo: motivo.trim(),
          por: req.usuario.email,
          fecha: new Date(ampliacion.rows[0].creada).getTime(),
        },
      });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      client.release();
    }
  },
);

// El borrado es lógico para poder deshacerlo.
app.delete("/api/tareas/:id", soloAdminOTecnico, async (req, res) => {
  responder(
    res,
    await pool.query(
      "UPDATE tareas SET eliminada = now() WHERE id = $1 AND eliminada IS NULL RETURNING *",
      [req.params.id],
    ),
  );
});

app.post(
  "/api/tareas/:id/restaurar",
  soloAdminOTecnico,
  async (req, res) => {
    responder(
      res,
      await pool.query(
        "UPDATE tareas SET eliminada = NULL WHERE id = $1 RETURNING *",
        [req.params.id],
      ),
    );
  },
);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const estado = err.status || 500;
  if (estado >= 500) console.error(err);
  res.status(estado).json({
    error: estado >= 500 ? "Error en el servidor." : "Solicitud no válida.",
  });
});

if (require.main === module) {
  const PUERTO = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || "127.0.0.1";
  app.listen(PUERTO, HOST, (e) => {
    if (e) throw e;
    console.log(
      `Control de TI en http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PUERTO}`,
    );
  });
}

module.exports = app;
