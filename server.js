require("./db/config");
const path = require("node:path");
const express = require("express");
const { Pool } = require("pg");

const pool = new Pool();
pool.on("error", (e) => console.error("PostgreSQL: " + e.message));

const app = express();
app.use(express.json({ limit: "10kb" }));

// Solo se publican estos archivos; así .env y el código del servidor no se exponen.
for (const [ruta, archivo] of [
  ["/", "index.html"],
  ["/script.js", "script.js"],
  ["/styles.css", "styles.css"],
])
  app.get(ruta, (req, res) => res.sendFile(path.join(__dirname, archivo)));

// El ciclo de trabajo se reinicia cada día a las 19:00 UTC.
function corte(ahora = Date.now()) {
  const d = new Date(ahora);
  d.setUTCHours(19, 0, 0, 0);
  if (d.getTime() > ahora) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

const aTarea = (f) => ({
  id: f.id,
  texto: f.texto,
  n: f.n,
  motivo: f.motivo,
  hecha: f.hecha,
  creada: f.creada.getTime(),
  ocurrio: f.ocurrio.getTime(),
  resuelta: f.resuelta ? f.resuelta.getTime() : null,
});

const NIVELES = ["rojo", "amarillo", "verde"];
const textoValido = (x, max) =>
  typeof x === "string" && x.trim() !== "" && x.length <= max;

app.get("/api/tareas", async (req, res) => {
  const r = await pool.query(
    "SELECT * FROM tareas WHERE eliminada IS NULL AND creada >= $1 ORDER BY creada, id",
    [corte()],
  );
  res.json(r.rows.map(aTarea));
});

// Último ciclo anterior que tenga registros.
app.get("/api/tareas/anterior", async (req, res) => {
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
    "SELECT * FROM tareas WHERE eliminada IS NULL AND creada >= $1 AND creada < $2 ORDER BY creada, id",
    [desde, hasta],
  );
  res.json(r.rows.map(aTarea));
});

app.post("/api/tareas", async (req, res) => {
  const { texto, n, motivo } = req.body ?? {};
  if (!textoValido(texto, 400) || !NIVELES.includes(n) || !textoValido(motivo, 2000))
    return res.status(400).json({ error: "Datos de la tarea no válidos." });
  const r = await pool.query(
    "INSERT INTO tareas (texto, n, motivo) VALUES ($1, $2, $3) RETURNING *",
    [texto.trim(), n, motivo],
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

// Cambia la prioridad ({ n, motivo }) o el estado ({ hecha }).
app.patch("/api/tareas/:id", async (req, res) => {
  const { n, motivo, hecha } = req.body ?? {};
  if (typeof hecha === "boolean")
    return responder(
      res,
      await pool.query(
        "UPDATE tareas SET hecha = $2, resuelta = CASE WHEN $2 THEN now() END WHERE id = $1 AND eliminada IS NULL RETURNING *",
        [req.params.id, hecha],
      ),
    );
  if (!NIVELES.includes(n) || !textoValido(motivo, 2000))
    return res.status(400).json({ error: "Cambio no válido." });
  responder(
    res,
    await pool.query(
      "UPDATE tareas SET n = $2, motivo = $3 WHERE id = $1 AND eliminada IS NULL RETURNING *",
      [req.params.id, n, motivo],
    ),
  );
});

// El borrado es lógico para poder deshacerlo.
app.delete("/api/tareas/:id", async (req, res) => {
  responder(
    res,
    await pool.query(
      "UPDATE tareas SET eliminada = now() WHERE id = $1 AND eliminada IS NULL RETURNING *",
      [req.params.id],
    ),
  );
});

app.post("/api/tareas/:id/restaurar", async (req, res) => {
  responder(
    res,
    await pool.query(
      "UPDATE tareas SET eliminada = NULL WHERE id = $1 RETURNING *",
      [req.params.id],
    ),
  );
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const estado = err.status || 500;
  if (estado >= 500) console.error(err);
  res.status(estado).json({
    error: estado >= 500 ? "Error en el servidor." : "Solicitud no válida.",
  });
});

const PUERTO = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";
app.listen(PUERTO, HOST, (e) => {
  if (e) throw e;
  console.log(`Control de TI en http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PUERTO}`);
});
