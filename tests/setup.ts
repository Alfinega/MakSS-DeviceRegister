// Empties the test database and builds it again from db/*.sql, so every run starts the same.
import { execFileSync } from "node:child_process";
import pg from "pg";
import { testEnv } from "../vitest.config";

export default async function setup() {
  if (!/test/.test(new URL(testEnv.DATABASE_URL).pathname)) throw new Error("The test database must have 'test' in its name.");
  const c = new pg.Client(testEnv.DATABASE_URL);
  await c.connect();
  await c.query("drop schema public cascade; create schema public");
  await c.end();
  execFileSync("node", ["--import", "tsx", "scripts/migrate.ts"], { env: { ...process.env, ...testEnv }, stdio: "pipe" });
}
