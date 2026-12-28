import { defineConfig } from "vitest/config";
import { testEnv } from "./vitest.config.ts";

// Runs against the built app, started on port 3100 with the invented people. Run `npm run build` first.
export default defineConfig({ test: { include: ["tests/http/*.test.ts"], env: testEnv, globalSetup: "tests/http/server.ts", fileParallelism: false, testTimeout: 20_000 } });
