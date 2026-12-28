// Applies db/*.sql in order, once each, and Better Auth's own tables.
import { readdir, readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { auth } from "../src/lib/auth";
import { pool, tx } from "../src/lib/db";

const { runMigrations } = await getMigrations(auth.options);
await runMigrations();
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
