const path = require("node:path");

// Carga .env si existe. El módulo pg toma PGHOST, PGPORT, PGUSER,
// PGPASSWORD y PGDATABASE directamente de las variables de entorno.
try {
  process.loadEnvFile(path.join(__dirname, "..", ".env"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
