// Applies db/migrations/*.sql to DATABASE_URL (Neon). Safe to re-run: statements use IF NOT EXISTS / ON CONFLICT DO NOTHING.
import pg from "pg";
import { readdirSync, readFileSync } from "fs";

async function main() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  for (const f of readdirSync("db/migrations").sort()) {
    await c.query(readFileSync("db/migrations/" + f, "utf8"));
    console.log("applied", f);
  }
  const t = await c.query("select count(*)::int as n from information_schema.tables where table_schema='public'");
  const s = await c.query("select count(*)::int as n from sources");
  const k = await c.query("select count(*)::int as n from config");
  console.log(`tables: ${t.rows[0].n}, sources: ${s.rows[0].n}, config keys: ${k.rows[0].n}`);
  await c.end();
}
main().catch((e) => { console.error("migration failed:", e.message); process.exit(1); });
