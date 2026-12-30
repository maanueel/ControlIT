CREATE TABLE IF NOT EXISTS tareas (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  texto     varchar(400) NOT NULL CHECK (btrim(texto) <> ''),
  n         text NOT NULL CHECK (n IN ('rojo', 'amarillo', 'verde')),
  motivo    text NOT NULL,
  hecha     boolean NOT NULL DEFAULT false,
  estado    text NOT NULL DEFAULT 'pendiente',
  creada    timestamptz NOT NULL DEFAULT now(),
  ocurrio   timestamptz NOT NULL DEFAULT now(),
  vence_en  timestamptz,
  resuelta  timestamptz,
  eliminada timestamptz
);

ALTER TABLE tareas ADD COLUMN IF NOT EXISTS vence_en timestamptz;
ALTER TABLE tareas ADD COLUMN IF NOT EXISTS solicitante_email text;
ALTER TABLE tareas ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT 'pendiente';

UPDATE tareas
   SET estado = CASE
     WHEN hecha THEN 'completada'
     WHEN estado IN ('pendiente', 'en_proceso', 'pausada') THEN estado
     ELSE 'pendiente'
   END;

ALTER TABLE tareas DROP CONSTRAINT IF EXISTS tareas_estado_coherente_check;
ALTER TABLE tareas
  ADD CONSTRAINT tareas_estado_coherente_check
  CHECK (
    (hecha AND estado = 'completada')
    OR (NOT hecha AND estado IN ('pendiente', 'en_proceso', 'pausada'))
  );

CREATE TABLE IF NOT EXISTS telegram_alertas (
  tarea_id  bigint NOT NULL REFERENCES tareas (id) ON DELETE CASCADE,
  tipo      text NOT NULL CHECK (tipo IN ('vence_3h')),
  enviada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tarea_id, tipo)
);

-- No hay FK a tareas para conservar los correos pendientes tras una purga.
CREATE TABLE IF NOT EXISTS email_notificaciones (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tarea_id      bigint NOT NULL UNIQUE,
  destinatario  text NOT NULL,
  tarea_texto   varchar(400) NOT NULL,
  prioridad     text NOT NULL CHECK (prioridad IN ('rojo', 'amarillo')),
  completada_en timestamptz NOT NULL,
  estado        text NOT NULL DEFAULT 'pendiente'
                CHECK (estado IN ('pendiente', 'enviada')),
  intentos      integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  ultimo_error  text,
  creada        timestamptz NOT NULL DEFAULT now(),
  enviada_en    timestamptz
);

CREATE INDEX IF NOT EXISTS email_notificaciones_pendientes_idx
  ON email_notificaciones (creada, id) WHERE estado = 'pendiente';

CREATE INDEX IF NOT EXISTS tareas_creada_idx
  ON tareas (creada) WHERE eliminada IS NULL;

CREATE TABLE IF NOT EXISTS usuarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  rol           text NOT NULL CHECK (rol IN ('admin', 'tecnico', 'supervisor')),
  creado        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
UPDATE usuarios SET rol = 'tecnico' WHERE rol = 'usuario';
ALTER TABLE usuarios
  ADD CONSTRAINT usuarios_rol_check
  CHECK (rol IN ('admin', 'tecnico', 'supervisor'));

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash text PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira     timestamptz NOT NULL,
  creada     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones (expira);

CREATE TABLE IF NOT EXISTS tarea_extensiones (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tarea_id      bigint NOT NULL REFERENCES tareas (id) ON DELETE CASCADE,
  usuario_id    bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  usuario_email text NOT NULL,
  vence_anterior timestamptz,
  vence_nuevo   timestamptz NOT NULL,
  motivo        text NOT NULL CHECK (btrim(motivo) <> ''),
  creada        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tarea_extensiones_tarea_idx
  ON tarea_extensiones (tarea_id, creada DESC, id DESC);
