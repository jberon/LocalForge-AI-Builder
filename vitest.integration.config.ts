import { defineConfig } from "vitest/config";

// These tests use a fixed localhost:5000 URL and mutate server state. Never add to unit projects.
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "server/__tests__/integration/**/*.test.{ts,tsx}",
      "server/services/__tests__/api-integration.test.ts",
    ],
    maxWorkers: 1,
    fileParallelism: false,
  },
});