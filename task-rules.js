const ROLES = ["admin", "tecnico", "supervisor"];

function puedeGestionarTareas(rol) {
  return rol === "admin" || rol === "tecnico";
}

function vencimientoSupervisorValido(rol, vencimiento, ahora = Date.now()) {
  return (
    rol !== "supervisor" ||
    (typeof vencimiento === "string" &&
      Number.isFinite(Date.parse(vencimiento)) &&
      Date.parse(vencimiento) > ahora)
  );
}

function ampliacionValida(vencimiento, anterior, ahora = Date.now()) {
  if (
    typeof vencimiento !== "string" ||
    !Number.isFinite(Date.parse(vencimiento)) ||
    Date.parse(vencimiento) <= ahora
  )
    return false;
  return !anterior || Date.parse(vencimiento) > Date.parse(anterior);
}

function motivoAmpliacionValido(motivo) {
  return (
    typeof motivo === "string" &&
    motivo.trim() !== "" &&
    motivo.length <= 2000
  );
}

function fechaLimitePurgadoValida(antesDe, ahora = Date.now()) {
  return (
    typeof antesDe === "string" &&
    Number.isFinite(Date.parse(antesDe)) &&
    Date.parse(antesDe) <= ahora
  );
}

function prioridadNotificable(prioridad) {
  return prioridad === "rojo" || prioridad === "amarillo";
}

function transicionTareaValida(actual, siguiente) {
  return (
    (siguiente === "en_proceso" &&
      (actual === "pendiente" || actual === "pausada")) ||
    (siguiente === "pausada" &&
      (actual === "pendiente" || actual === "en_proceso"))
  );
}

module.exports = {
  ROLES,
  ampliacionValida,
  fechaLimitePurgadoValida,
  motivoAmpliacionValido,
  puedeGestionarTareas,
  prioridadNotificable,
  transicionTareaValida,
  vencimientoSupervisorValido,
};
