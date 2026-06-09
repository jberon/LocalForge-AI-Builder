import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["server/**/*.test.ts", "shared/**/*.test.ts", "client/src/hooks/**/*.test.ts", "client/src/**/*.logic.test.ts"],
    exclude: ["node_modules", ".cache"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary"],
      include: ["server/lib/**/*.ts", "server/routes/**/*.ts", "server/services/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
    },
    testTimeout: 10000,
  },
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
});
