// Crea la base de datos (si no existe) y la tabla de tareas.
require("./config");
const fs = require("node:fs");
const path = require("node:path");
const { Client, escapeIdentifier } = require("pg");

async function main() {
  const base = process.env.PGDATABASE;
  if (!base) throw new Error("Falta PGDATABASE. Copie .env.example a .env.");

  const admin = new Client({ database: "postgres" });
  await admin.connect();
  try {
    const r = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      base,
    ]);
    if (!r.rowCount) {
      await admin.query("CREATE DATABASE " + escapeIdentifier(base));
      console.log("Base de datos creada: " + base);
    }
  } finally {
    await admin.end();
  }

  const db = new Client();
  await db.connect();
  try {
    await db.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
    console.log("Tabla «tareas» lista.");
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("No se pudo preparar la base de datos: " + e.message);
  process.exit(1);
});
