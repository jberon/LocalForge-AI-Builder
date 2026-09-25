import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    include: ["client/src/**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", "**/.cache/**"],
    setupFiles: ["./client/src/test-setup.ts"],
    testTimeout: 10000,
    css: false,
    maxWorkers: 1,
    fileParallelism: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      reportsDirectory: "./coverage/client",
      include: ["client/src/**/*.{ts,tsx}"],
      exclude: ["**/*.test.ts", "**/*.test.tsx", "**/*.d.ts", "client/src/test-setup.ts"],
      thresholds: { statements: 20, branches: 16, functions: 17, lines: 21 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
});
