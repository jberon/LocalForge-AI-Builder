import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { visitorSettings } from "@shared/schema";
import type { VisitorCloudSettings } from "./public-demo";
import logger from "./logger";

const DEFAULT_SETTINGS: VisitorCloudSettings = { provider: "none" };

function getSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set (16+ characters) to run the public demo");
  }
  return secret;
}

function deriveKey(purpose: string, env?: NodeJS.ProcessEnv): Buffer {
  return createHash("sha256").update(`localforge:${purpose}:`).update(getSecret(env)).digest();
}

export function getVisitorSigningKey(env?: NodeJS.ProcessEnv): Buffer {
  return deriveKey("visitor-cookie", env);
}

export function encryptSettings(settings: VisitorCloudSettings, env?: NodeJS.ProcessEnv): string {
  const key = deriveKey("visitor-settings", env);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(settings), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${body.toString("base64")}`;
}

export function decryptSettings(payload: string, env?: NodeJS.ProcessEnv): VisitorCloudSettings {
  const [version, iv, tag, body] = payload.split(":");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unknown settings format");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey("visitor-settings", env), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  const json = Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(json) as VisitorCloudSettings;
}

// Used when no database is configured (and by tests).
const memoryStore = new Map<string, string>();

export async function loadVisitorSettings(visitorId: string): Promise<VisitorCloudSettings> {
  let payload: string | undefined;
  if (db) {
    const [row] = await db.select().from(visitorSettings).where(eq(visitorSettings.visitorId, visitorId));
    payload = row?.encryptedSettings;
  } else {
    payload = memoryStore.get(visitorId);
  }
  if (!payload) return { ...DEFAULT_SETTINGS };
  try {
    const settings = decryptSettings(payload);
    // Visitors may never use the operator's Replit AI credits.
    return settings.provider === "replit" ? { ...DEFAULT_SETTINGS } : settings;
  } catch (error) {
    logger.warn("Discarding unreadable visitor settings", { error: (error as Error).message });
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveVisitorSettings(visitorId: string, settings: VisitorCloudSettings): Promise<void> {
  const payload = encryptSettings(settings);
  if (!db) {
    memoryStore.set(visitorId, payload);
    return;
  }
  const now = Date.now();
  await db.insert(visitorSettings)
    .values({ visitorId, encryptedSettings: payload, updatedAt: now })
    .onConflictDoUpdate({ target: visitorSettings.visitorId, set: { encryptedSettings: payload, updatedAt: now } });
}
