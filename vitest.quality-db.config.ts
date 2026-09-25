import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: { alias: { "@shared": path.resolve(import.meta.dirname, "shared") } },
  test: {
    environment: "node",
    include: ["server/__tests__/quality-db/**/*.test.ts"],
    maxWorkers: 1,
    fileParallelism: false,
  },
});