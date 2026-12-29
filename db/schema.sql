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
