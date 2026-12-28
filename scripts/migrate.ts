// Applies db/*.sql in order, once each. The live database is on the owner's hosting: its tables are made there, by the login that owns them, never by the app.
import { readdir, readFile } from "node:fs/promises";
import { pool, tx } from "../src/lib/db";

await pool.query("create table if not exists schema_step (name text primary key, applied_at timestamptz not null default now())");
const done = new Set((await pool.query("select name from schema_step")).rows.map((r) => r.name));
const dir = new URL("../db/", import.meta.url);
for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(name)) continue;
  const sql = await readFile(new URL(name, dir), "utf8");
  await tx(async (db) => { await db.query(sql); await db.query("insert into schema_step (name) values ($1)", [name]); });
  console.log("applied", name);
}
console.log("database is up to date");
await pool.end();
