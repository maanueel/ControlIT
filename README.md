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
   Después, el administrador puede abrir «Usuarios» para consultar, crear,
   editar y eliminar cuentas y cambiar sus roles. El sistema protege la cuenta
   de la sesión actual y evita quitar o eliminar al último administrador.
   Los roles disponibles son «Administrador», «Técnico» y «Supervisor».
   Administrador tiene acceso total; Técnico conserva los permisos operativos
   del antiguo rol Usuario. Supervisor puede consultar tareas y registrar
   solicitudes con vencimiento, pero no puede cambiar prioridad, ampliar
   vencimientos, resolver, eliminar ni exportar tareas.
   En el dashboard, el administrador puede purgar tareas completadas o ya
   eliminadas anteriores a una fecha y hora; las pendientes se conservan.

La página no funciona abriendo `index.html` directamente: necesita el servidor.

## Datos

- El ciclo cambia a las 19:00 UTC. Las tareas pendientes permanecen visibles
  entre ciclos; una tarea pendiente con más de 24 horas en cola sube
  automáticamente a prioridad crítica. Las tareas resueltas no escalan.
- Cuando faltan tres horas o menos para el vencimiento, una tarea pendiente
  sube automáticamente a prioritaria, salvo que ya tenga prioridad crítica.
- El dashboard muestra por separado las tareas pendientes y las completadas
  durante el ciclo actual.
- Al registrar una tarea se puede indicar manualmente una fecha y hora de
  vencimiento. El vencimiento se muestra en el registro y en la exportación.
- Cada tarea muestra el correo de la cuenta que la creó. Administradores y
  técnicos pueden marcarla «En proceso» y pausarla; al pausar, se pregunta si
  desean ampliar el vencimiento. Al terminar una ampliación, se pregunta si
  desean pausar. Si la tarea ya estaba pausada, responder «No» la reanuda.
- El supervisor debe indicar un vencimiento futuro al registrar una solicitud.
  Administradores y técnicos pueden ampliar el vencimiento de una tarea
  pendiente indicando una nueva fecha posterior y una explicación obligatoria.
  Cada ampliación queda registrada con la cuenta, la fecha y el motivo.
- Si Telegram está configurado, una función programada revisa cada cinco
  minutos las tareas pendientes y avisa una sola vez cuando faltan tres horas
  o menos para su vencimiento. Las tareas resueltas o eliminadas no generan
  avisos.
- Al completar una tarea crítica o prioritaria, se encola un correo para la
  dirección de la cuenta que registró la solicitud. Una función intenta enviar
  los avisos pendientes cada cinco minutos y conserva los fallidos para reintento.
  Las tareas anteriores a esta actualización no incluyen el correo del solicitante.
- «Eliminar» solo marca la columna `eliminada`. La purga del administrador
  borra permanentemente tareas completadas o ya eliminadas creadas antes del
  corte indicado; también elimina sus alertas de Telegram e historial de
  ampliaciones. Los correos pendientes se conservan. No se incluyen tareas
  pendientes y la purga no se puede deshacer.
- Las cuentas requieren contraseña de al menos 12 caracteres. Las tareas son
  compartidas entre cuentas.
- «Confiar en este dispositivo» conserva la sesión hasta 30 días con una cookie
  segura; no usa la dirección MAC.

## Publicar en Netlify

Netlify publica la página y ejecuta el backend mediante una Netlify Function.
La base debe estar alojada en Neon; la base instalada en una computadora local
no es accesible desde Netlify.

1. Ejecuta `neon init` para enlazar el proyecto y obtener `DATABASE_URL` y
   `DATABASE_URL_UNPOOLED` en `.env`.
2. Ejecuta `npm run db:init`; usa la URL sin pool para preparar las tablas.
   La actualización convierte las cuentas con rol `usuario` a `tecnico`, crea
   el historial de ampliaciones, guarda el correo del solicitante y prepara la
   cola de avisos; aplícala antes de desplegar.
3. En Netlify configura `DATABASE_URL` con la URL pooled de Neon y un
   `SETUP_TOKEN` privado. Para los avisos, agrega `TELEGRAM_BOT_TOKEN` y
   `TELEGRAM_CHAT_ID` con alcance **Functions** en Production. Para los correos,
   configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS`; usa
   `SMTP_SECURE=true` para TLS implícito (normalmente puerto 465) o `false` para
   STARTTLS (normalmente puerto 587). `SMTP_FROM` es opcional y, si se omite,
   usa `SMTP_USER`. POP no es necesario para enviar. Guarda los secretos con
   alcance **Functions** y no los subas a Git; después de cambiarlos, vuelve a
   desplegar.
4. Conecta en Netlify el repositorio de GitHub. `netlify.toml` define
   `npm run build`, la carpeta `public` y la función de API.
5. Abre la URL de Netlify y crea la primera cuenta administradora con
   `SETUP_TOKEN`. Luego elimina esa variable en Netlify y vuelve a desplegar.
