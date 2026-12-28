import { execFileSync, spawn } from "node:child_process";
import reset from "../setup";
import { testEnv } from "../../vitest.config";

export default async function start() {
  if (await fetch("http://localhost:3100/login").then(() => true, () => false)) throw new Error("Something is already running on port 3100. Stop it first, or the tests would check that instead.");
  await reset();
  const env = { ...process.env, ...testEnv };
  execFileSync("node", ["--import", "tsx", "scripts/seed-demo.ts"], { env, stdio: "pipe" });
  const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", "3100"], { env, stdio: ["ignore", "pipe", "pipe"] });
  const log: string[] = [];
  server.stdout.on("data", (d) => log.push(String(d)));
  server.stderr.on("data", (d) => log.push(String(d)));
  for (let i = 0; ; i++) {
    if (i > 100) { server.kill(); throw new Error(`The app didn't start:\n${log.join("")}`); }
    if (await fetch("http://localhost:3100/login").then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  return () => { server.kill(); const bad = log.join("").split("\n").filter((l) => /error|failed/i.test(l)); if (bad.length) console.log("server log:\n" + bad.slice(0, 20).join("\n")); };
}
