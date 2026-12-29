# Control de prioridades de TI

## Puesta en marcha

Requiere Node.js 22 o superior y una base de datos PostgreSQL ya creada.

1. Ejecute `npm install`.
2. Copie `.env.example` como `.env` y complete la conexión a PostgreSQL.
3. Configure `SETUP_TOKEN` con un valor privado y aleatorio. Puede generarlo con:
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
4. Ejecute `npm run db:init` para preparar las tablas.
5. Ejecute `npm start` y abra http://localhost:3000.
6. La primera persona crea la cuenta administradora con el token de configuración.
   Después, el administrador puede crear cuentas individuales desde la página.

La página no funciona abriendo `index.html` directamente: necesita el servidor.

## Datos

- La lista muestra el ciclo actual, que se reinicia a las 19:00 UTC.
- No se borra nada de la base: los ciclos anteriores quedan guardados y
  «Eliminar» solo marca la columna `eliminada`.
- Las cuentas requieren contraseña de al menos 12 caracteres. Las tareas son
  compartidas entre cuentas.
- «Confiar en este dispositivo» conserva la sesión hasta 30 días con una cookie
  segura; no usa la dirección MAC.

## Publicar en Netlify

Netlify publica la página y ejecuta el backend mediante una Netlify Function.
La base PostgreSQL debe estar alojada en un proveedor accesible desde Internet;
la base instalada en una computadora local no sirve para producción.

1. Crea una base PostgreSQL administrada y configura en Netlify las variables
   `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSL=true` y
   `SETUP_TOKEN`. Usa secretos distintos de los locales y no los subas a Git.
2. Con esos datos en un `.env` local, ejecuta `npm run db:init` para preparar
   las tablas de la base en la nube.
3. Conecta en Netlify el repositorio de GitHub. `netlify.toml` define
   `npm run build`, la carpeta `public` y la función de API.
4. Abre la URL de Netlify y crea la primera cuenta administradora con
   `SETUP_TOKEN`. Luego elimina esa variable en Netlify y vuelve a desplegar.
