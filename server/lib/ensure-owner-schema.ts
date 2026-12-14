import { sql } from "drizzle-orm";
import { db } from "../db";
import logger from "./logger";

/**
 * Idempotent, non-destructive schema guard for per-visitor ownership. Existing
 * projects are back-filled to the operator ("owner") by the column default, so
 * local data stays visible and unchanged. Safe to run on every start.
 */
export async function ensureOwnerSchema(): Promise<void> {
  if (!db) return;
  try {
    await db.execute(sql`ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id varchar(64) NOT NULL DEFAULT 'owner'`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects USING btree (owner_id)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS visitor_settings (
      visitor_id varchar(64) PRIMARY KEY NOT NULL,
      encrypted_settings text NOT NULL,
      updated_at bigint NOT NULL
    )`);
  } catch (error) {
    logger.error("Failed to ensure project ownership schema", { error: (error as Error).message });
    throw error;
  }
}
