import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** The login that owns the tables, and the login the app uses. Both must exist: create role makss_app login password 'local-only'; */
export const ownerUrl = process.env.TEST_DATABASE_URL ?? "postgres://makss:local-only@localhost:5432/makss_devices_test";
export const APP = "makss_app";
const appUrl = new URL(ownerUrl);
appUrl.username = APP;
export const testEnv = {
  DATABASE_URL: appUrl.href,
  OWNER_URL: ownerUrl,
  BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only-for-tests",
  BETTER_AUTH_URL: "http://localhost:3100",
  SETUP_CODE: "a-set-up-code-only-for-tests",
};
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/*.test.ts"], env: testEnv, globalSetup: "tests/setup.ts", fileParallelism: false },
});
