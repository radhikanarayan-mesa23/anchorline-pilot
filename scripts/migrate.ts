// Applies db/migrations/*.sql to DATABASE_URL (Neon). Safe to re-run: statements use IF NOT EXISTS / ON CONFLICT DO NOTHING.
import pg from "pg";
import { readdirSync, readFileSync } from "fs";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
for (const f of readdirSync("db/migrations").sort()) {
  await c.query(readFileSync("db/migrations/" + f, "utf8"));
  console.log("applied", f);
}
await c.end();
