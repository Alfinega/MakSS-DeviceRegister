// Empties the test database and builds it again from db/*.sql, so every run starts the same.
// The app then signs in with the few rights it has on the live database (db/live/app-rights.sql), not as the owner of the tables.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { APP, ownerUrl, testEnv } from "../vitest.config";

export default async function setup() {
  if (!/test/.test(new URL(ownerUrl).pathname)) throw new Error("The test database must have 'test' in its name.");
  const c = new pg.Client(ownerUrl);
  await c.connect();
  await c.query("drop schema public cascade; create schema public");
  execFileSync("node", ["--import", "tsx", "scripts/migrate.ts"], { env: { ...process.env, ...testEnv, DATABASE_URL: ownerUrl }, stdio: "pipe" });
  await c.query(readFileSync(new URL("../db/live/app-rights.sql", import.meta.url), "utf8").replaceAll(':"app"', `"${APP}"`));
  await c.end();
}
