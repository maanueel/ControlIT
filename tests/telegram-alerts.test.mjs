import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeDatabaseUrl,
  processDueAlerts,
} from "../netlify/functions/telegram-alerts.mjs";

function fakeClient(tareas) {
  const alertadas = new Set();
  return {
    alertadas,
    async query(sql, values) {
      if (sql.includes("SELECT t.id, t.texto, t.n, t.vence_en"))
        return {
          rows: tareas.filter((tarea) => !alertadas.has(String(tarea.id))),
        };
      if (sql.includes("INSERT INTO public.telegram_alertas")) {
        alertadas.add(String(values[0]));
        return { rowCount: 1 };
      }
      throw new Error("Consulta inesperada en la prueba.");
    },
  };
}

const tarea = {
  id: "42",
  texto: "Revisar el correo",
  n: "amarillo",
  vence_en: "2026-12-30T18:00:00.000Z",
};

test("usa verificación SSL completa para los modos heredados", () => {
  const databaseUrl =
    "postgresql://user:password@ep-example.neon.tech/neondb?sslmode=require";
  const normalized = new URL(normalizeDatabaseUrl(databaseUrl));

  assert.equal(normalized.searchParams.get("sslmode"), "verify-full");
});

test("envía una alerta a Telegram y registra el aviso para no repetirlo", async () => {
  const client = fakeClient([tarea]);
  const mensajes = [];
  const fetchImpl = async (url, options) => {
    mensajes.push({ url, body: JSON.parse(options.body) });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const primera = await processDueAlerts({
    client,
    botToken: "test-token",
    chatId: "12345",
    fetchImpl,
    logger: { error() {} },
  });
  const segunda = await processDueAlerts({
    client,
    botToken: "test-token",
    chatId: "12345",
    fetchImpl,
    logger: { error() {} },
  });

  assert.deepEqual(primera, { enviadas: 1, fallidas: 0 });
  assert.deepEqual(segunda, { enviadas: 0, fallidas: 0 });
  assert.equal(mensajes.length, 1);
  assert.equal(mensajes[0].body.chat_id, "12345");
  assert.match(mensajes[0].body.text, /Revisar el correo/);
});

test("un fallo de Telegram no marca la tarea como avisada", async () => {
  const client = fakeClient([tarea]);
  const errores = [];
  const resultado = await processDueAlerts({
    client,
    botToken: "test-token",
    chatId: "12345",
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ ok: false, description: "Unauthorized" }),
    }),
    logger: { error: (mensaje) => errores.push(mensaje) },
  });

  assert.deepEqual(resultado, { enviadas: 0, fallidas: 1 });
  assert.equal(client.alertadas.size, 0);
  assert.match(errores[0], /HTTP 401/);
});
