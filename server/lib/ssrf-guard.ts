import dns, { type LookupAddress } from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * Outbound request protection for the public demo. Visitors supply model
 * endpoints, so every server-side fetch must refuse loopback, private,
 * link-local, carrier-grade NAT, multicast and cloud-metadata addresses —
 * checked on the URL, on every DNS answer at connect time (which defeats DNS
 * rebinding), and again on every redirect hop.
 */

export class SsrfBlockedError extends Error {
  readonly code = "SSRF_BLOCKED";
  constructor(target: string) {
    super(`Blocked request to a private or internal address (${target}). In the public demo, model endpoints must be publicly reachable.`);
    this.name = "SsrfBlockedError";
  }
}

const blockList = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockList.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10],
  ["ff00::", 8], ["2001:db8::", 32], ["100::", 64], ["2001::", 32], ["2002::", 16],
] as const) blockList.addSubnet(network, prefix, "ipv6");

function embeddedIPv4(address: string): string | undefined {
  const lower = address.toLowerCase();
  // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d) forms.
  const dotted = lower.match(/^(?:::ffff:(?:0:)?|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return dotted[1];
  const hex = lower.match(/^(?:::ffff:(?:0:)?|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const high = parseInt(hex[1], 16);
    const low = parseInt(hex[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return undefined;
}

export function isBlockedAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, "").split("%")[0];
  const family = net.isIP(bare);
  if (family === 4) return blockList.check(bare, "ipv4");
  if (family === 6) {
    const v4 = embeddedIPv4(bare);
    if (v4) return blockList.check(v4, "ipv4");
    return blockList.check(bare, "ipv6");
  }
  return true; // not an IP address: refuse rather than guess
}

const BLOCKED_HOSTNAMES = /^(localhost|metadata|metadata\.google\.internal|instance-data)$|\.(localhost|internal|local)$/i;

/** Validates a URL before any connection. Throws SsrfBlockedError. */
export function assertPublicUrl(rawUrl: string | URL): URL {
  let url: URL;
  try {
    url = new URL(rawUrl.toString());
  } catch {
    throw new SsrfBlockedError("invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SsrfBlockedError(url.protocol);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOSTNAMES.test(host)) throw new SsrfBlockedError(host || "empty host");
  if (net.isIP(host) && isBlockedAddress(host)) throw new SsrfBlockedError(host);
  // Decimal/octal/hex IPv4 shorthands are normalised by URL; anything left
  // that looks numeric but is not a valid IP is refused.
  if (/^[0-9.]+$/.test(host) && !net.isIP(host)) throw new SsrfBlockedError(host);
  return url;
}

/**
 * Public demo rule for any model endpoint a visitor supplies (connection
 * check or saved custom provider): it must be a public http(s) address.
 * Returns an error message, or undefined when the endpoint is allowed.
 */
export function publicEndpointError(rawUrl: string): string | undefined {
  try {
    assertPublicUrl(rawUrl);
    return undefined;
  } catch (error) {
    return error instanceof SsrfBlockedError ? error.message : "Invalid endpoint";
  }
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address?: string | LookupAddress[], family?: number) => void;

export function safeLookup(hostname: string, options: dns.LookupOptions, callback: LookupCallback): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some(entry => isBlockedAddress(entry.address))) {
      return callback(new SsrfBlockedError(hostname) as unknown as NodeJS.ErrnoException);
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

const guardedAgent = new Agent({ connect: { lookup: safeLookup as never } });

const MAX_REDIRECTS = 5;

/** A drop-in fetch that refuses internal destinations, including after redirects. */
export async function guardedFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  let requestInit: RequestInit = { ...init };
  let target: string;
  if (typeof input === "string" || input instanceof URL) {
    target = input.toString();
  } else {
    target = input.url;
    requestInit = {
      method: input.method,
      headers: input.headers,
      body: input.body,
      signal: input.signal,
      ...init,
      ...(input.body ? { duplex: "half" } as RequestInit : {}),
    };
  }

  const redirectMode = requestInit.redirect ?? "follow";
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = assertPublicUrl(target);
    const response = await undiciFetch(url, {
      ...(requestInit as Record<string, unknown>),
      redirect: "manual",
      dispatcher: guardedAgent,
    } as never) as unknown as Response;

    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location || redirectMode === "manual") {
      return response;
    }
    if (redirectMode === "error") {
      throw new TypeError("fetch failed: redirect not allowed");
    }
    await response.body?.cancel().catch(() => undefined);
    target = new URL(location, url).toString();
    const method = (requestInit.method ?? "GET").toUpperCase();
    if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === "POST")) {
      requestInit = { ...requestInit, method: "GET", body: undefined };
    } else if (requestInit.body && typeof requestInit.body !== "string") {
      throw new TypeError("fetch failed: cannot replay a streamed body across a redirect");
    }
  }
  throw new TypeError("fetch failed: too many redirects");
}

let installed = false;

/** Replaces the global fetch for the lifetime of the process. */
export function installGuardedGlobalFetch(): void {
  if (installed) return;
  installed = true;
  globalThis.fetch = guardedFetch as typeof fetch;
}
