// Prepara las tablas en una base de datos PostgreSQL ya creada.
require("./config");
const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");

async function main() {
  if (!process.env.PGDATABASE)
    throw new Error("Falta PGDATABASE. Copie .env.example a .env.");
  const db = new Client({
    connectionString:
      process.env.DATABASE_URL_UNPOOLED ||
      process.env.DATABASE_URL ||
      undefined,
    ssl:
      process.env.PGSSL === "true"
        ? { rejectUnauthorized: true }
        : undefined,
  });
  await db.connect();
  try {
    await db.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
    console.log("Tablas de Control de TI listas.");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("No se pudo preparar la base de datos: " + e.message);
  process.exit(1);
});
