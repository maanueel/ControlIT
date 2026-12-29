const path = require("node:path");

// Carga .env si existe. DATABASE_URL tiene prioridad; PG* sirve para PostgreSQL local.
try {
  process.loadEnvFile(path.join(__dirname, "..", ".env"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
