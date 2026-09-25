import type { RequestHandler } from "express";

export interface ListenEnvironment {
  REPL_ID?: string;
  PORT?: string;
}

export interface ListenConfig {
  mode: "local" | "replit";
  host: string;
  port: number;
}

// Replit's proxy needs an all-interface listener; it is NOT an authenticated deployment.
export function getListenConfig(env: ListenEnvironment): ListenConfig {
  const port = env.PORT === undefined || env.PORT === ""
    ? 5000
    : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  const mode = env.REPL_ID ? "replit" : "local";
  return { mode, host: mode === "replit" ? "0.0.0.0" : "127.0.0.1", port };
}

function localHost(value: string, port: number): boolean {
  // No userinfo, trailing dots, alternate IPv4 representations, or DNS names.
  const match = /^(localhost|127\.0\.0\.1|\[::1\])(?::([0-9]+))?$/i.exec(value);
  if (!match) return false;
  return match[2] === undefined ? port === 80 : Number(match[2]) === port;
}

function uniqueHeader(rawHeaders: string[], name: string): boolean {
  let count = 0;
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (rawHeaders[i].toLowerCase() === name) count++;
  }
  return count <= 1;
}

function isSameLocalOrigin(origin: string, host: string, port: number): boolean {
  try {
    const url = new URL(origin);
    // Browser Origin is a single serialized origin, never a URL with a path,
    // credentials, query or fragment. Exact serialization also rejects lists.
    return url.origin === origin &&
      url.protocol === "http:" &&
      localHost(url.host, port) &&
      url.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function localAccess(config: ListenConfig): RequestHandler {
  if (config.mode === "replit") {
    // Replit uses proxy Host/Origin values that are not loopback. Do not apply
    // local-only policy there, nor mistake this for a public-host auth layer.
    return (_req, _res, next) => next();
  }

  return (req, res, next) => {
    const host = req.headers.host;
    if (!host || !uniqueHeader(req.rawHeaders, "host") || !localHost(host, config.port)) {
      res.status(403).json({ error: "Local access requires a loopback Host" });
      return;
    }

    const api = /^\/api(?:\/|$)/i.test(req.path);
    const unsafe = !["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase());
    if (api || unsafe) {
      const origin = req.headers.origin;
      const site = req.headers["sec-fetch-site"];
      if (!uniqueHeader(req.rawHeaders, "origin") ||
          !uniqueHeader(req.rawHeaders, "sec-fetch-site") ||
          (origin !== undefined && !isSameLocalOrigin(origin, host, config.port)) ||
          (site !== undefined && site !== "same-origin" && site !== "none") ||
          (site === "none" && unsafe)) {
        res.status(403).json({ error: "Cross-origin requests are not allowed for local access" });
        return;
      }
      // No Origin or Fetch Metadata is normal for curl/other non-browser clients.
      // A browser supplied cross-site/same-site signal is not treated as CLI.
    }
    next();
  };
}