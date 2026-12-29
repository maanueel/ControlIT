# Control de prioridades de TI

## Puesta en marcha

Requiere Node.js 22 o superior y PostgreSQL.

1. `npm install`
2. Copie `.env.example` como `.env` y escriba la contraseña de PostgreSQL.
3. `npm run db:init` (crea la base `control_it` y la tabla `tareas`).
4. `npm start` y abra http://localhost:3000

La página ya no funciona abriendo `index.html` directamente: necesita el servidor.

## Datos

- La lista muestra el ciclo actual, que se reinicia a las 19:00 UTC.
- No se borra nada de la base: los ciclos anteriores quedan guardados y
  «Eliminar» solo marca la columna `eliminada`.
- No hay inicio de sesión. Con `HOST=0.0.0.0` cualquier equipo de la red puede
  ver y modificar las tareas.
