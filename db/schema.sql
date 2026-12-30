CREATE TABLE IF NOT EXISTS tareas (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  texto     varchar(400) NOT NULL CHECK (btrim(texto) <> ''),
  n         text NOT NULL CHECK (n IN ('rojo', 'amarillo', 'verde')),
  motivo    text NOT NULL,
  hecha     boolean NOT NULL DEFAULT false,
  creada    timestamptz NOT NULL DEFAULT now(),
  ocurrio   timestamptz NOT NULL DEFAULT now(),
  vence_en  timestamptz,
  resuelta  timestamptz,
  eliminada timestamptz
);

ALTER TABLE tareas ADD COLUMN IF NOT EXISTS vence_en timestamptz;

CREATE TABLE IF NOT EXISTS telegram_alertas (
  tarea_id  bigint NOT NULL REFERENCES tareas (id) ON DELETE CASCADE,
  tipo      text NOT NULL CHECK (tipo IN ('vence_3h')),
  enviada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tarea_id, tipo)
);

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
