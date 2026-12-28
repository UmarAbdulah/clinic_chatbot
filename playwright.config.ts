import { defineConfig } from "@playwright/test";

/** End-to-end smoke test: a fresh local stack on its own ports, driven in Chrome. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  use: { baseURL: "http://localhost:3100", channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: "node scripts/dev-local.mjs --reset --prod",
    url: "http://localhost:3100/login",
    env: { LOCAL_NAME: "e2e", PORT: "3100", LOCAL_PG_PORT: "54339", LOCAL_AUTH_PORT: "54331" },
    timeout: 240_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
  },
});
