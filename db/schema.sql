CREATE TABLE IF NOT EXISTS tareas (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  texto     varchar(400) NOT NULL CHECK (btrim(texto) <> ''),
  n         text NOT NULL CHECK (n IN ('rojo', 'amarillo', 'verde')),
  motivo    text NOT NULL,
  hecha     boolean NOT NULL DEFAULT false,
  creada    timestamptz NOT NULL DEFAULT now(),
  ocurrio   timestamptz NOT NULL DEFAULT now(),
  resuelta  timestamptz,
  eliminada timestamptz
);

CREATE INDEX IF NOT EXISTS tareas_creada_idx
  ON tareas (creada) WHERE eliminada IS NULL;

CREATE TABLE IF NOT EXISTS usuarios (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  rol           text NOT NULL CHECK (rol IN ('admin', 'usuario')),
  creado        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash text PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira     timestamptz NOT NULL,
  creada     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones (expira);
