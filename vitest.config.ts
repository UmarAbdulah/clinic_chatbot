import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    setupFiles: ["tests/setup/env.ts"],
    // DB tests share one cluster; run files one after another so resets don't collide.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
