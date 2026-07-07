import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to migrate Railway Postgres.");
}

const pool = new Pool({
  connectionString: databaseUrl,
  ssl:
    process.env.PGSSLMODE === "require"
      ? { rejectUnauthorized: false }
      : undefined,
});

try {
  const schemaPath = resolve(process.cwd(), "scripts/railway-schema.sql");
  const schema = await readFile(schemaPath, "utf8");
  await pool.query(schema);
  console.log("Applied Obolus Railway Postgres schema.");
} finally {
  await pool.end();
}
