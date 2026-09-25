import { createHash, randomUUID } from "node:crypto";
import type { GeneratedFile } from "@shared/schema";

// This module deliberately does not import storage or the starter registry: it
// is used from both storage implementations and the duplicate route.
const starterIds = new Set(["internal-records", "project-tracker", "workflow-dashboard"]);
const namespace = /^localforge-starter:([0-9a-f-]{36})$/i;

/**
 * Copying a first-party browser-local starter copies its code, NOT its
 * localStorage data. The new UUID creates an empty independent browser store;
 * the source data and namespace remain unchanged. A saved user template is
 * left untouched unless it carries a valid first-party starter manifest.
 *
 * Fail closed if a tagged starter is modified/inconsistent. Otherwise a clone
 * could silently inherit the original namespace (and read/write its records).
 */
export function rekeyStarterCopy(
  code: string | null | undefined,
  files: GeneratedFile[] | undefined,
): { generatedCode: string; generatedFiles: GeneratedFile[] } | undefined {
  const manifestFile = files?.find(file => file.path === "localforge-starter.json");
  if (!manifestFile) {
    if (code?.includes('const STORAGE_KEY = "localforge-starter:')) {
      throw new Error("Cannot copy starter: provenance is missing. Restore the original package or create a new starter.");
    }
    return undefined;
  }
  let manifest: Record<string, unknown>;
  try { manifest = JSON.parse(manifestFile.content); }
  catch { throw new Error("Cannot copy starter: its provenance manifest is invalid"); }
  if (manifest.provenance !== "localforge-first-party") {
    if (code?.includes('const STORAGE_KEY = "localforge-starter:')) {
      throw new Error("Cannot copy starter: provenance does not match its code.");
    }
    return undefined;
  }
  const app = files?.find(file => file.path === "src/App.jsx");
  const matches = code?.match(/const STORAGE_KEY = "(localforge-starter:[0-9a-f-]{36})";/gi) ?? [];
  if (manifest.schemaVersion !== 1 || typeof manifest.starterId !== "string"
    || !starterIds.has(manifest.starterId) || typeof manifest.releaseSha256 !== "string"
    || !app || !code || app.content !== code || matches.length !== 1
    || !namespace.test(matches[0].slice('const STORAGE_KEY = "'.length, -2))
    || manifest.sourceSha256 !== createHash("sha256").update(code).digest("hex")) {
    throw new Error("Cannot copy starter: its code and provenance are out of sync. Restore the original starter or create a new one.");
  }
  const nextKey = `localforge-starter:${randomUUID()}`;
  const originalKey = matches[0].slice('const STORAGE_KEY = "'.length, -2);
  const nextCode = code.replace(`const STORAGE_KEY = "${originalKey}";`, `const STORAGE_KEY = "${nextKey}";`);
  const nextManifest = {
    ...manifest, sourceSha256: createHash("sha256").update(nextCode).digest("hex"),
    copyData: "New independent browser-local store; source records are not copied.",
  };
  const nextFiles = files!.map(file => {
    if (file.path === "src/App.jsx") return { ...file, content: nextCode };
    if (file.path === "localforge-starter.json") return { ...file, content: JSON.stringify(nextManifest, null, 2) };
    return { ...file };
  });
  return { generatedCode: nextCode, generatedFiles: nextFiles };
}