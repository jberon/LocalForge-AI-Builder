import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import {
  isPublicDemo,
  runWithVisitor,
  PUBLIC_DEMO_BLOCKED_FEATURES,
  PUBLIC_DEMO_BLOCKED_MESSAGE,
} from "../lib/public-demo";
import { getVisitorSigningKey, loadVisitorSettings } from "../lib/visitor-settings-store";
import { storage, type IStorage } from "../storage";
import logger from "../lib/logger";

/**
 * Public demo gate. Only active in a published deployment. Responsibilities:
 *  1. Give every browser an anonymous visitor id in a signed HttpOnly cookie.
 *  2. Run the request inside that visitor's context (projects + settings).
 *  3. Allow only route groups verified to be visitor-safe (default deny), and
 *     check project ownership for every project-scoped route (404 otherwise).
 *  4. Apply per-visitor rate and storage limits.
 */

export const VISITOR_COOKIE = "lf_visitor";
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

export const PUBLIC_DEMO_LIMITS = {
  requestsPerMinute: 240,
  newVisitorsPerIpPerHour: 30,
  newVisitorsPerMinuteGlobal: 120,
  maxProjectsPerVisitor: 25,
  maxBodyBytes: 4 * 1024 * 1024,
};

function sign(id: string, env?: NodeJS.ProcessEnv): string {
  return createHmac("sha256", getVisitorSigningKey(env)).update(id).digest("base64url");
}

export function createVisitorCookieValue(env?: NodeJS.ProcessEnv): { id: string; value: string } {
  const id = randomBytes(18).toString("base64url");
  return { id, value: `${id}.${sign(id, env)}` };
}

export function verifyVisitorCookieValue(value: string | undefined, env?: NodeJS.ProcessEnv): string | undefined {
  if (!value) return undefined;
  const [id, signature, extra] = value.split(".");
  if (!id || !signature || extra !== undefined || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) return undefined;
  const expected = Buffer.from(sign(id, env));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined;
  return id;
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Route allowlist. Each rule names a method, a path pattern (relative to /api)
// and how to find the project id the request touches, if any.
// ---------------------------------------------------------------------------

type ProjectSource = "path" | "body" | "query" | "none";
interface Rule {
  methods: string[] | "*";
  pattern: RegExp;
  project?: ProjectSource;
  createsProject?: boolean;
}

const ID = "[^/]+";
const ANY = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const READ = ["GET"];

/** Project sub-paths that act on the server or on the operator's accounts. */
const BLOCKED_PROJECT_SUBPATHS = /^\/projects\/[^/]+\/(native-export|publish|save-as-template)(\/|$)/;

const RULES: Rule[] = [
  { methods: "*", pattern: /^\/health(\/.*)?$/ },
  { methods: READ, pattern: /^\/visitor\/status$/ },
  { methods: READ, pattern: /^\/published\/[^/]+$/ },

  // Built-in catalogues (read-only, no per-user data)
  { methods: READ, pattern: /^\/component-templates(\/[^/]+)?$/ },
  { methods: READ, pattern: /^\/code-snippets$/ },
  { methods: READ, pattern: /^\/anti-patterns$/ },
  { methods: READ, pattern: /^\/error-learning\/fix-confidence$/ },
  { methods: ["POST"], pattern: /^\/validate-runtime$/ },
  { methods: READ, pattern: /^\/(templates|proven-starters|design-presets|components)(\/[^/]+)?$/ },
  { methods: ["POST"], pattern: /^\/(templates|proven-starters)\/[^/]+\/(use|assemble)$/, createsProject: true },
  { methods: ["POST"], pattern: /^\/components\/[^/]+\/use$/ },
  { methods: ["POST"], pattern: /^\/import$/ },
  { methods: READ, pattern: /^\/import\/[^/]+$/ },
  { methods: READ, pattern: /^\/shared\/[^/]+$/ },

  // Projects
  { methods: READ, pattern: /^\/projects\/?$/ },
  { methods: ["POST"], pattern: /^\/projects\/?$/, createsProject: true },
  { methods: ["POST"], pattern: /^\/projects\/import$/, createsProject: true },
  { methods: READ, pattern: /^\/projects\/status\/generations$/ },
  { methods: ["POST"], pattern: new RegExp(`^/projects/${ID}/(fork|duplicate)$`), project: "path", createsProject: true },
  { methods: ANY, pattern: new RegExp(`^/projects/${ID}(/.*)?$`), project: "path" },
  { methods: READ, pattern: new RegExp(`^/generation-metrics/${ID}$`), project: "path" },
  { methods: READ, pattern: new RegExp(`^/autofix/events/${ID}$`), project: "path" },
  { methods: READ, pattern: /^\/autofix\/history$/, project: "query" },

  // Model settings and assistants (settings are per visitor)
  { methods: ["POST"], pattern: /^\/llm\/(status|test-cloud|enhance-prompt|polish-prompt|fix-code|assist)$/ },
  { methods: READ, pattern: /^\/llm\/(models|models\/recommend|active-provider|test-mode\/status|hardware|memory-pressure|performance-profiles|queue-status)$/ },
  { methods: ["GET", "POST"], pattern: /^\/llm\/cloud-settings$/ },

  // Discussion and Dream Team (project-scoped)
  { methods: ["POST"], pattern: /^\/discussion\/message$/, project: "body" },
  { methods: ["POST"], pattern: /^\/discussion\/classify-intent$/ },
  { methods: ["GET", "DELETE"], pattern: new RegExp(`^/discussion/session/${ID}$`), project: "path" },
  { methods: READ, pattern: /^\/dream-team\/members$/ },
  { methods: READ, pattern: new RegExp(`^/dream-team/projects/${ID}/(activity|business-case|readme|team)$`), project: "path" },
  { methods: ["POST"], pattern: /^\/dream-team\/discuss$/ },
  { methods: ["POST"], pattern: /^\/dream-team\/(readme\/generate|business-case\/generate|specialists\/analyze)$/, project: "body" },

  // Stateless helpers and read-only catalogues from the optimisation suite
  { methods: READ, pattern: /^\/optimization\/(build-mode(\/(profiles|fast-settings|full-settings|prompt-modifiers))?|design-mode(\/(color-schemes|keywords|templates))?|design-mode\/keywords\/[^/]+|design-mode\/templates\/[^/]+|autonomy(\/(levels|behavior))?|thinking\/modes|validation\/(config|rules)|templates\/(popular|search)|templates\/category\/[^/]+)$/ },
  { methods: ["POST"], pattern: /^\/optimization\/(build-mode\/detect|design-mode\/(detect-keywords|infer|enhance-prompt|keyword-styles)|validate-syntax|format-code|format-files|detect-intent|thinking\/(analyze-complexity|should-trigger)|intelligence\/analyze-complexity)$/ },
];

/** Prefixes refused with an explanatory message (and hidden in the UI). */
const EXPLICITLY_BLOCKED = /^\/(self-edit|git|deploy|local-build|runtime|e2e-tests|database|agent-queue|v1\/agent-queue|parallel|analytics|component-memory|features|fallback|optimization\/deployment)(\/|$)/;

function projectIdFor(rule: Rule, path: string, req: Request): string | undefined {
  switch (rule.project) {
    case "path": {
      const match = path.match(/^\/(?:projects|generation-metrics|autofix\/events|discussion\/session|dream-team\/projects)\/([^/]+)/i);
      return match?.[1];
    }
    case "body": {
      const value = (req.body as Record<string, unknown> | undefined)?.projectId;
      return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
    }
    case "query": {
      const value = req.query.projectId;
      return typeof value === "string" ? value : undefined;
    }
    default:
      return undefined;
  }
}

const HEALTH_PATH = /^\/health(\/.*)?$/;

function wantsHtml(req: Request): boolean {
  return (req.headers.accept ?? "").includes("text/html");
}

export function findRule(method: string, path: string): Rule | undefined {
  // Express routes case-insensitively, so /API/Self-Edit reaches the same
  // handler as /api/self-edit. Match the rules the same way.
  const lower = path.toLowerCase();
  if (BLOCKED_PROJECT_SUBPATHS.test(lower) || EXPLICITLY_BLOCKED.test(lower)) return undefined;
  return RULES.find(rule => (rule.methods === "*" || rule.methods.includes(method)) && rule.pattern.test(lower));
}

// ---------------------------------------------------------------------------
// Rate limiting (per visitor, plus per IP for new visitor ids)
// ---------------------------------------------------------------------------

class WindowCounter {
  private entries = new Map<string, { count: number; resetAt: number }>();
  constructor(private windowMs: number, private max: number) {}
  hit(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
    if (this.entries.size > 50_000) {
      for (const [k, v] of this.entries) if (now > v.resetAt) this.entries.delete(k);
    }
    const entry = this.entries.get(key);
    if (!entry || now > entry.resetAt) {
      this.entries.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterMs: 0 };
    }
    if (entry.count >= this.max) return { allowed: false, retryAfterMs: entry.resetAt - now };
    entry.count++;
    return { allowed: true, retryAfterMs: 0 };
  }
}

export interface PublicDemoOptions {
  env?: NodeJS.ProcessEnv;
  store?: IStorage;
  limits?: Partial<typeof PUBLIC_DEMO_LIMITS>;
}

export function publicDemoMiddleware(options: PublicDemoOptions = {}): RequestHandler {
  const env = options.env ?? process.env;
  const store = options.store ?? storage;
  const limits = { ...PUBLIC_DEMO_LIMITS, ...options.limits };
  const requestLimiter = new WindowCounter(60_000, limits.requestsPerMinute);
  const newVisitorLimiter = new WindowCounter(60 * 60_000, limits.newVisitorsPerIpPerHour);
  // Client IPs come from a forwarded header, so also bound new ids globally.
  const globalNewVisitorLimiter = new WindowCounter(60_000, limits.newVisitorsPerMinuteGlobal);

  return async (req: Request, res: Response, next: NextFunction) => {
    if (!isPublicDemo(env)) return next();

    const isApi = /^\/api(?:\/|$)/i.test(req.path);
    const path = isApi ? req.path.slice(4) || "/" : req.path;

    // Health probes carry no visitor and must never be rate limited or depend
    // on the database.
    if (isApi && HEALTH_PATH.test(path.toLowerCase())) return next();

    try {
      let visitorId = verifyVisitorCookieValue(readCookie(req, VISITOR_COOKIE), env);
      if (!visitorId) {
        // Pages and assets only get a cookie when it is cheap to give one:
        // HEAD requests and probes never mint ids, and an exhausted limiter
        // never blocks a page load (the first API call will retry).
        if (!isApi && (req.method !== "GET" || !wantsHtml(req))) return next();
        const perIp = newVisitorLimiter.hit(req.ip || "unknown");
        const allowed = perIp.allowed ? globalNewVisitorLimiter.hit("all") : perIp;
        if (!allowed.allowed) {
          if (!isApi) return next();
          return res.status(429).json({ error: "Too many new sessions from this network. Please try again later.", retryAfterMs: allowed.retryAfterMs });
        }
        const created = createVisitorCookieValue(env);
        visitorId = created.id;
        res.append("Set-Cookie", `${VISITOR_COOKIE}=${created.value}; Path=/; Max-Age=${COOKIE_MAX_AGE_S}; HttpOnly; Secure; SameSite=Lax`);
      }

      // Page and asset loads only establish the visitor cookie, so the app's
      // first parallel API calls already share one visitor id.
      if (!isApi) return next();

      const rate = requestLimiter.hit(visitorId);
      if (!rate.allowed) {
        return res.status(429).json({ error: "Too many requests. Please slow down and try again shortly.", retryAfterMs: rate.retryAfterMs });
      }

      const length = Number(req.headers["content-length"] ?? 0);
      if (length > limits.maxBodyBytes) {
        return res.status(413).json({ error: "Request too large for the public demo." });
      }

      const rule = findRule(req.method, path);
      if (!rule) {
        return res.status(403).json({ error: PUBLIC_DEMO_BLOCKED_MESSAGE, code: "PUBLIC_DEMO_BLOCKED" });
      }

      const cloudSettings = await loadVisitorSettings(visitorId);
      const context = { visitorId, cloudSettings };

      await runWithVisitor(context, async () => {
        const projectId = projectIdFor(rule, path, req);
        if (rule.project && rule.project !== "none" && !projectId) {
          res.status(400).json({ error: "A project id is required" });
          return;
        }
        if (projectId && !(await store.getProject(projectId))) {
          res.status(404).json({ error: "Project not found" });
          return;
        }
        if (rule.createsProject) {
          const owned = await store.getProjectSummaries();
          if (owned.length >= limits.maxProjectsPerVisitor) {
            res.status(429).json({ error: `The public demo keeps up to ${limits.maxProjectsPerVisitor} projects per visitor. Delete a project to create another.` });
            return;
          }
        }
        next();
      });
    } catch (error) {
      logger.error("Public demo gate failed", { path, error: (error as Error).message });
      if (!res.headersSent) res.status(503).json({ error: "The public demo is temporarily unavailable." });
    }
  };
}

export function publicDemoStatus(env: NodeJS.ProcessEnv = process.env) {
  const publicDemo = isPublicDemo(env);
  return {
    publicDemo,
    blockedFeatures: publicDemo ? [...PUBLIC_DEMO_BLOCKED_FEATURES] : [],
    message: publicDemo ? PUBLIC_DEMO_BLOCKED_MESSAGE : undefined,
    limits: publicDemo ? { maxProjects: PUBLIC_DEMO_LIMITS.maxProjectsPerVisitor } : undefined,
  };
}
