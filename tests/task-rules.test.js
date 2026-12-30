const assert = require("node:assert/strict");
const test = require("node:test");
const {
  ROLES,
  ampliacionValida,
  fechaLimitePurgadoValida,
  motivoAmpliacionValido,
  puedeGestionarTareas,
  prioridadNotificable,
  transicionTareaValida,
  vencimientoSupervisorValido,
} = require("../task-rules");

const AHORA = Date.parse("2026-12-30T18:00:00.000Z");

test("solo administrador, técnico y supervisor son roles válidos", () => {
  assert.deepEqual(ROLES, ["admin", "tecnico", "supervisor"]);
  assert.equal(ROLES.includes("usuario"), false);
});

test("supervisor solo gestiona nuevas solicitudes con vencimiento futuro", () => {
  assert.equal(puedeGestionarTareas("admin"), true);
  assert.equal(puedeGestionarTareas("tecnico"), true);
  assert.equal(puedeGestionarTareas("supervisor"), false);
  assert.equal(
    vencimientoSupervisorValido(
      "supervisor",
      "2026-12-30T20:00:00.000Z",
      AHORA,
    ),
    true,
  );
  assert.equal(vencimientoSupervisorValido("supervisor", null, AHORA), false);
  assert.equal(
    vencimientoSupervisorValido(
      "supervisor",
      "2026-12-30T17:00:00.000Z",
      AHORA,
    ),
    false,
  );
});

test("la ampliación requiere fecha futura posterior a la anterior", () => {
  assert.equal(motivoAmpliacionValido("Atender una dependencia externa."), true);
  assert.equal(motivoAmpliacionValido("   "), false);
  assert.equal(motivoAmpliacionValido("x".repeat(2001)), false);
  assert.equal(
    ampliacionValida(
      "2026-12-30T20:00:00.000Z",
      "2026-12-30T19:00:00.000Z",
      AHORA,
    ),
    true,
  );
  assert.equal(
    ampliacionValida("2026-12-30T20:00:00.000Z", null, AHORA),
    true,
  );
  assert.equal(
    ampliacionValida(
      "2026-12-30T19:00:00.000Z",
      "2026-12-30T19:00:00.000Z",
      AHORA,
    ),
    false,
  );
  assert.equal(
    ampliacionValida(
      "2026-12-30T17:00:00.000Z",
      "2026-12-30T16:00:00.000Z",
      AHORA,
    ),
    false,
  );
});

test("el corte de purga acepta fechas válidas pasadas, no futuras", () => {
  assert.equal(
    fechaLimitePurgadoValida("2026-12-30T17:00:00.000Z", AHORA),
    true,
  );
  assert.equal(
    fechaLimitePurgadoValida("2026-12-30T19:00:00.000Z", AHORA),
    false,
  );
  assert.equal(fechaLimitePurgadoValida("invalid", AHORA), false);
});

test("solo tareas críticas o prioritarias notifican al completar", () => {
  assert.equal(prioridadNotificable("rojo"), true);
  assert.equal(prioridadNotificable("amarillo"), true);
  assert.equal(prioridadNotificable("verde"), false);
});

test("las tareas pueden iniciarse, pausarse y reanudarse", () => {
  assert.equal(transicionTareaValida("pendiente", "en_proceso"), true);
  assert.equal(transicionTareaValida("en_proceso", "pausada"), true);
  assert.equal(transicionTareaValida("pausada", "en_proceso"), true);
  assert.equal(transicionTareaValida("pendiente", "pausada"), true);
  assert.equal(transicionTareaValida("completada", "en_proceso"), false);
  assert.equal(transicionTareaValida("pausada", "pausada"), false);
});
