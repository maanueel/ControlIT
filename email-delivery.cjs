const NOMBRE_PRIORIDAD = {
  rojo: "Crítica",
  amarillo: "Prioritaria",
};

function obtenerVariable(nombre) {
  const netlifyEnv = globalThis.Netlify?.env;
  return netlifyEnv?.get ? netlifyEnv.get(nombre) : process.env[nombre];
}

function errorConfiguracion(mensaje) {
  const error = new Error(mensaje);
  error.code = "SMTP_CONFIG";
  return error;
}

function crearTransportador(nodemailer) {
  if (typeof nodemailer?.createTransport !== "function")
    throw new Error("No se cargó el módulo de correo SMTP.");
  const host = obtenerVariable("SMTP_HOST");
  const puertoTexto = obtenerVariable("SMTP_PORT");
  const usuario = obtenerVariable("SMTP_USER");
  const contrasena = obtenerVariable("SMTP_PASS");
  const faltantes = [
    ["SMTP_HOST", host],
    ["SMTP_PORT", puertoTexto],
    ["SMTP_USER", usuario],
    ["SMTP_PASS", contrasena],
  ]
    .filter(([, valor]) => !valor)
    .map(([nombre]) => nombre);

  if (faltantes.length)
    throw errorConfiguracion(
      `Faltan variables SMTP: ${faltantes.join(", ")}.`,
    );

  const puerto = Number(puertoTexto);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535)
    throw errorConfiguracion("SMTP_PORT debe ser un puerto válido.");

  const seguroTexto = obtenerVariable("SMTP_SECURE");
  if (
    seguroTexto !== undefined &&
    seguroTexto !== "" &&
    !["true", "false"].includes(seguroTexto.toLowerCase())
  )
    throw errorConfiguracion("SMTP_SECURE debe ser true o false.");

  const seguro =
    seguroTexto === undefined || seguroTexto === ""
      ? puerto === 465
      : seguroTexto.toLowerCase() === "true";
  const remitente = obtenerVariable("SMTP_FROM") || usuario;

  return {
    transportador: nodemailer.createTransport({
      host,
      port: puerto,
      secure: seguro,
      auth: { user: usuario, pass: contrasena },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    }),
    remitente,
  };
}

async function enviarCorreoTarea(notificacion, nodemailer) {
  const prioridad = NOMBRE_PRIORIDAD[notificacion.prioridad];
  if (!prioridad) throw new Error("La prioridad del correo no es válida.");
  const { transportador, remitente } = crearTransportador(nodemailer);

  try {
    const completada = new Intl.DateTimeFormat("es", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/Guatemala",
    }).format(new Date(notificacion.completada_en));
    const resultado = await transportador.sendMail({
      from: remitente,
      to: notificacion.destinatario,
      subject: `Tarea completada: ${prioridad}`,
      text: [
        "Se completó una solicitud de ControlIT.",
        "",
        `Solicitud: ${notificacion.tarea_texto}`,
        `Prioridad: ${prioridad}`,
        `Completada: ${completada} (hora de Guatemala)`,
      ].join("\n"),
    });

    if (
      resultado.rejected.includes(notificacion.destinatario) ||
      !resultado.accepted.includes(notificacion.destinatario)
    )
      throw new Error("El servidor SMTP no aceptó el destinatario.");
  } finally {
    transportador.close();
  }
}

function codigoErrorSeguro(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code.slice(0, 50)
    : "SMTP_ERROR";
}

async function entregarNotificacionPendiente(
  client,
  notificacionId,
  enviarCorreo,
) {
  if (typeof enviarCorreo !== "function")
    throw new TypeError("Falta la función de entrega de correo.");
  const resultado = await client.query(
    `SELECT id, destinatario, tarea_texto, prioridad, completada_en
       FROM email_notificaciones
      WHERE id = $1 AND estado = 'pendiente'`,
    [notificacionId],
  );
  const notificacion = resultado.rows[0];
  if (!notificacion) return false;

  try {
    await enviarCorreo(notificacion);
  } catch (error) {
    await client.query(
      `UPDATE email_notificaciones
          SET intentos = intentos + 1, ultimo_error = $2
        WHERE id = $1 AND estado = 'pendiente'`,
      [notificacion.id, codigoErrorSeguro(error)],
    );
    throw error;
  }

  await client.query(
    `UPDATE email_notificaciones
        SET estado = 'enviada',
            enviada_en = now(),
            intentos = intentos + 1,
            ultimo_error = NULL
      WHERE id = $1 AND estado = 'pendiente'`,
    [notificacion.id],
  );
  return true;
}

module.exports = {
  entregarNotificacionPendiente,
  enviarCorreoTarea,
};
