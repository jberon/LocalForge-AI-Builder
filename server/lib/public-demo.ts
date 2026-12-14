import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Public demo mode: a published Replit deployment (REPLIT_DEPLOYMENT=1) is a
 * public URL with no accounts. Each browser gets an anonymous visitor id and
 * a private workspace. Local and workspace use stays single-user.
 */
export function isPublicDemo(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.REPLIT_DEPLOYMENT === "1";
}

/** Owner id stored on projects created outside the public demo. */
export const OPERATOR_OWNER_ID = "owner";

/** Features that act on the server or the operator's accounts. */
export const PUBLIC_DEMO_BLOCKED_FEATURES = [
  "self-edit",
  "git",
  "deploy",
  "local-build",
  "native-export",
  "runtime",
] as const;

export const PUBLIC_DEMO_BLOCKED_MESSAGE =
  "This feature isn't available in the public demo. Download LocalForge to run it on your own computer.";

export interface VisitorCloudSettings {
  provider: "none" | "replit" | "openai" | "anthropic" | "google" | "groq" | "together" | "custom";
  apiKey?: string;
  model?: string;
  customEndpoint?: string;
  temperature?: number;
}

export interface VisitorContext {
  visitorId: string;
  cloudSettings: VisitorCloudSettings;
}

const visitorStorage = new AsyncLocalStorage<VisitorContext>();

export function runWithVisitor<T>(context: VisitorContext, fn: () => T): T {
  return visitorStorage.run(context, fn);
}

/**
 * Runs fn without any visitor scope. Only for reads the owner explicitly
 * granted, such as opening a valid share link.
 */
export function runAsGrantedRead<T>(fn: () => T): T {
  return visitorStorage.exit(fn);
}

export function getVisitorContext(): VisitorContext | undefined {
  return visitorStorage.getStore();
}

/**
 * Binds fn to the visitor (or the absence of one) that is current right now.
 * Use it for work that is queued and run later from whatever request happens
 * to drain the queue, so it never runs with another visitor's settings/key.
 */
export function bindVisitorContext<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const context = visitorStorage.getStore();
  return (...args: A) => context
    ? visitorStorage.run(context, () => fn(...args))
    : visitorStorage.exit(() => fn(...args));
}

/**
 * The owner id that data access must be restricted to, or undefined when no
 * restriction applies (local/workspace use, or trusted background work that
 * did not originate from a visitor request).
 */
export function getOwnerScope(): string | undefined {
  if (!isPublicDemo()) return undefined;
  return visitorStorage.getStore()?.visitorId;
}

/** Owner id to stamp on newly created rows. */
export function getCreatingOwnerId(): string {
  return getOwnerScope() ?? OPERATOR_OWNER_ID;
}

export function canAccessOwner(ownerId: string | null | undefined): boolean {
  const scope = getOwnerScope();
  if (scope === undefined) return true;
  return (ownerId ?? OPERATOR_OWNER_ID) === scope;
}
