import pg from "pg";
import nodemailer from "nodemailer";
import emailDelivery from "../../email-delivery.cjs";
import { normalizeDatabaseUrl } from "./telegram-alerts.mjs";

const { Pool } = pg;
const { entregarNotificacionPendiente } = emailDelivery;
const entregarCorreo = (client, id) =>
  entregarNotificacionPendiente(client, id, (notificacion) =>
    emailDelivery.enviarCorreoTarea(notificacion, nodemailer),
  );

function getEnv(nombre) {
  const valor = globalThis.Netlify?.env?.get(nombre);
  return valor ?? process.env[nombre];
}

function codigoErrorSeguro(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code.slice(0, 50)
    : "SMTP_ERROR";
}

function resumenErrorSeguro(error) {
  return error?.code === "SMTP_CONFIG"
    ? error.message
    : codigoErrorSeguro(error);
}

export async function procesarCorreosPendientes({
  client,
  entregar = entregarCorreo,
  logger = console,
}) {
  const pendientes = await client.query(
    `SELECT id
       FROM email_notificaciones
      WHERE estado = 'pendiente'
      ORDER BY creada, id
      LIMIT 10`,
  );
  let enviadas = 0;
  let fallidas = 0;

  for (const { id } of pendientes.rows) {
    try {
      if (await entregar(client, id)) enviadas += 1;
    } catch (error) {
      fallidas += 1;
      logger.error(
        `No se pudo enviar el aviso de tarea ${id}: ${resumenErrorSeguro(error)}.`,
      );
    }
  }
  return { enviadas, fallidas };
}

export default async function emailNotifications() {
  const databaseUrl = getEnv("DATABASE_URL");
  if (!databaseUrl) throw new Error("Falta DATABASE_URL para la función de correo.");

  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(databaseUrl),
    max: 1,
  });
  let client;
  let lockAdquirido = false;
  try {
    client = await pool.connect();
    const lock = await client.query(
      "SELECT pg_try_advisory_lock(hashtext('controlit-email-notifications')) AS adquirido",
    );
    lockAdquirido = lock.rows[0].adquirido;
    if (!lockAdquirido)
      return Response.json({ omitida: true, motivo: "Ya hay un envío en curso." });

    const resultado = await procesarCorreosPendientes({ client });
    return Response.json(resultado, {
      status: resultado.fallidas ? 502 : 200,
    });
  } finally {
    if (lockAdquirido && client)
      await client
        .query("SELECT pg_advisory_unlock(hashtext('controlit-email-notifications'))")
        .catch(() => {});
    if (client) client.release();
    await pool.end();
  }
}

export const config = {
  schedule: "*/5 * * * *",
};
