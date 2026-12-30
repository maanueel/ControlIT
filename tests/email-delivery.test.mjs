import assert from "node:assert/strict";
import test from "node:test";
import emailDelivery from "../email-delivery.cjs";
import { procesarCorreosPendientes } from "../netlify/functions/email-notifications.mjs";

const notificacion = {
  id: "7",
  destinatario: "solicitante@example.com",
  tarea_texto: "Revisar el servidor",
  prioridad: "rojo",
  completada_en: "2026-12-30T18:00:00.000Z",
};

function fakeClient() {
  const actualizaciones = [];
  return {
    actualizaciones,
    async query(sql, values) {
      if (sql.includes("SELECT id, destinatario, tarea_texto"))
        return { rows: [notificacion] };
      if (sql.includes("UPDATE email_notificaciones")) {
        actualizaciones.push({ sql, values });
        return { rowCount: 1 };
      }
      throw new Error("Consulta inesperada en la prueba.");
    },
  };
}

test("marca el aviso enviado solo después de la entrega SMTP", async () => {
  const client = fakeClient();
  const enviados = [];
  const resultado = await emailDelivery.entregarNotificacionPendiente(
    client,
    notificacion.id,
    async (registro) => enviados.push(registro),
  );

  assert.equal(resultado, true);
  assert.deepEqual(enviados, [notificacion]);
  assert.match(client.actualizaciones[0].sql, /estado = 'enviada'/);
});

test("un fallo queda pendiente para reintento y no guarda el mensaje del error", async () => {
  const client = fakeClient();
  const error = Object.assign(new Error("detalle sensible del servidor"), {
    code: "EAUTH",
  });

  await assert.rejects(
    emailDelivery.entregarNotificacionPendiente(
      client,
      notificacion.id,
      async () => {
        throw error;
      },
    ),
    error,
  );

  assert.match(client.actualizaciones[0].sql, /ultimo_error = \$2/);
  assert.deepEqual(client.actualizaciones[0].values, [notificacion.id, "EAUTH"]);
  assert.doesNotMatch(
    JSON.stringify(client.actualizaciones),
    /detalle sensible del servidor/,
  );
});

test("el proceso programado continúa y reporta errores de entrega", async () => {
  const errores = [];
  const resultado = await procesarCorreosPendientes({
    client: {
      async query() {
        return { rows: [{ id: "7" }, { id: "8" }] };
      },
    },
    entregar: async (_client, id) => {
      if (id === "8")
        throw Object.assign(new Error("falló"), { code: "ETIMEDOUT" });
      return true;
    },
    logger: { error: (mensaje) => errores.push(mensaje) },
  });

  assert.deepEqual(resultado, { enviadas: 1, fallidas: 1 });
  assert.match(errores[0], /tarea 8: ETIMEDOUT/);
});
