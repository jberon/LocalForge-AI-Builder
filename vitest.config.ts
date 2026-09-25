import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["server/**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", "**/.cache/**", "server/__tests__/integration/**", "server/__tests__/quality-db/**", "server/services/__tests__/api-integration.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      reportsDirectory: "./coverage/server",
      include: ["server/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.test.tsx", "**/*.d.ts"],
      thresholds: { statements: 54, branches: 42, functions: 58, lines: 55 },
    },
    testTimeout: 10000,
    maxWorkers: 1,
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
});
