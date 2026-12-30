import pg from "pg";

const { Pool } = pg;
const ALERT_TYPE = "vence_3h";
const LOCK_NAME = "controlit:telegram:alerts";
const PRIORIDADES = {
  rojo: "Crítica",
  amarillo: "Prioritaria",
  verde: "Programada",
};

function getEnv(name) {
  const netlifyEnv = globalThis.Netlify?.env;
  return typeof netlifyEnv?.get === "function"
    ? netlifyEnv.get(name)
    : process.env[name];
}

export function normalizeDatabaseUrl(databaseUrl) {
  const url = new URL(databaseUrl);
  const sslMode = url.searchParams.get("sslmode")?.toLowerCase();
  if (["prefer", "require", "verify-ca"].includes(sslMode))
    url.searchParams.set("sslmode", "verify-full");
  return url.toString();
}

function mensajeTarea(tarea) {
  const vencimiento = new Intl.DateTimeFormat("es-GT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Guatemala",
  }).format(new Date(tarea.vence_en));

  return [
    "⏰ Tarea pendiente próxima a vencer",
    tarea.texto,
    `Prioridad: ${PRIORIDADES[tarea.n] || tarea.n}`,
    `Vencimiento: ${vencimiento}`,
  ].join("\n");
}

export async function processDueAlerts({
  client,
  botToken,
  chatId,
  fetchImpl = fetch,
  logger = console,
}) {
  const { rows } = await client.query(
    `SELECT t.id, t.texto, t.n, t.vence_en
       FROM public.tareas t
      WHERE t.hecha = false
        AND t.eliminada IS NULL
        AND t.vence_en > now()
        AND t.vence_en <= now() + interval '3 hours'
        AND NOT EXISTS (
          SELECT 1
            FROM public.telegram_alertas a
           WHERE a.tarea_id = t.id
             AND a.tipo = $1
        )
      ORDER BY t.vence_en, t.id
      LIMIT 10`,
    [ALERT_TYPE],
  );

  const resultados = await Promise.all(
    rows.map(async (tarea) => {
      try {
        const response = await fetchImpl(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: mensajeTarea(tarea),
            }),
            signal: AbortSignal.timeout(8000),
          },
        );
        let resultado;
        try {
          resultado = await response.json();
        } catch {
          throw new Error(
            `Telegram devolvió una respuesta no válida (HTTP ${response.status}).`,
          );
        }
        if (!response.ok || resultado?.ok !== true)
          throw new Error(
            `Telegram rechazó el aviso (HTTP ${response.status}): ${
              resultado?.description || "sin detalle"
            }`,
          );

        await client.query(
          `INSERT INTO public.telegram_alertas (tarea_id, tipo)
           VALUES ($1, $2)
           ON CONFLICT (tarea_id, tipo) DO NOTHING`,
          [tarea.id, ALERT_TYPE],
        );
        return true;
      } catch (error) {
        logger.error(
          `No se pudo enviar el aviso de Telegram para la tarea ${tarea.id}: ${
            error instanceof Error ? error.message : "error desconocido"
          }`,
        );
        return false;
      }
    }),
  );
  return {
    enviadas: resultados.filter(Boolean).length,
    fallidas: resultados.filter((enviada) => !enviada).length,
  };
}

export default async function telegramAlerts() {
  const botToken = getEnv("TELEGRAM_BOT_TOKEN");
  const chatId = getEnv("TELEGRAM_CHAT_ID");
  const databaseUrl = getEnv("DATABASE_URL");
  const faltantes = [
    ["TELEGRAM_BOT_TOKEN", botToken],
    ["TELEGRAM_CHAT_ID", chatId],
    ["DATABASE_URL", databaseUrl],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (faltantes.length)
    throw new Error(
      `Faltan variables de entorno requeridas: ${faltantes.join(", ")}`,
    );

  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(databaseUrl),
    max: 1,
  });
  let client;
  let bloqueoAdquirido = false;
  try {
    client = await pool.connect();
    const bloqueo = await client.query(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS adquirido",
      [LOCK_NAME],
    );
    bloqueoAdquirido = bloqueo.rows[0].adquirido;
    if (!bloqueoAdquirido)
      return Response.json({ estado: "ya_en_ejecucion", enviadas: 0 });

    const resultado = await processDueAlerts({
      client,
      botToken,
      chatId,
    });
    if (resultado.fallidas)
      return Response.json(resultado, { status: 502 });
    return Response.json(resultado);
  } finally {
    try {
      if (client && bloqueoAdquirido)
        await client.query(
          "SELECT pg_advisory_unlock(hashtext($1))",
          [LOCK_NAME],
        );
    } finally {
      if (client) client.release();
      await pool.end();
    }
  }
}

export const config = {
  schedule: "*/5 * * * *",
};
