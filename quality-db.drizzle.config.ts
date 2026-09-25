import { defineConfig } from "drizzle-kit";

if (process.env.QUALITY_DB_ISOLATED !== "1" || !process.env.DATABASE_URL?.includes("?host=/tmp/quality-db.")) {
  throw new Error("Quality database config requires the private temporary Unix socket");
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL },
});