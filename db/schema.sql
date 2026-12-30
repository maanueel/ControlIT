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
  rol           text NOT NULL CHECK (rol IN ('admin', 'usuario', 'supervisor')),
  creado        timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
  definicion_rol text;
BEGIN
  SELECT pg_get_constraintdef(oid)
    INTO definicion_rol
    FROM pg_constraint
   WHERE conrelid = 'usuarios'::regclass
     AND conname = 'usuarios_rol_check';
  IF definicion_rol IS NULL OR position('supervisor' IN lower(definicion_rol)) = 0 THEN
    ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
    ALTER TABLE usuarios
      ADD CONSTRAINT usuarios_rol_check
      CHECK (rol IN ('admin', 'usuario', 'supervisor'));
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash text PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira     timestamptz NOT NULL,
  creada     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones (expira);
