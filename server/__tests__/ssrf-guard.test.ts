import { describe, it, expect, vi, beforeEach } from "vitest";

const undiciFetch = vi.fn();
vi.mock("undici", async () => {
  const actual = await vi.importActual<typeof import("undici")>("undici");
  return { ...actual, fetch: (...args: unknown[]) => undiciFetch(...args) };
});

const { isBlockedAddress, assertPublicUrl, guardedFetch, safeLookup, SsrfBlockedError } = await import("../lib/ssrf-guard");

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1",
    "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00:ec2::254", "::ffff:127.0.0.1",
    "::ffff:7f00:1", "64:ff9b::a9fe:a9fe", "[::1]",
  ])("blocks %s", address => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "104.18.2.3", "2606:4700::6810:1"])("allows public %s", address => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe("assertPublicUrl", () => {
  it.each([
    "http://localhost:1234/v1", "http://127.0.0.1/", "http://[::1]:8080/", "http://169.254.169.254/latest/meta-data",
    "http://metadata.google.internal/", "http://2130706433/", "http://0x7f000001/", "file:///etc/passwd",
    "http://service.internal/", "http://printer.local/",
  ])("rejects %s", url => {
    expect(() => assertPublicUrl(url)).toThrow(SsrfBlockedError);
  });

  it("accepts a public https endpoint", () => {
    expect(assertPublicUrl("https://api.openai.com/v1").hostname).toBe("api.openai.com");
  });
});

describe("safeLookup (DNS answers checked at connect time)", () => {
  it("refuses a hostname that resolves to loopback", async () => {
    const error = await new Promise<unknown>(resolve => {
      safeLookup("localhost", {}, err => resolve(err));
    });
    expect(error).toBeInstanceOf(SsrfBlockedError);
  });
});

describe("guardedFetch", () => {
  beforeEach(() => undiciFetch.mockReset());

  it("never connects to a private literal address", async () => {
    await expect(guardedFetch("http://10.0.0.5/v1/models")).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(undiciFetch).not.toHaveBeenCalled();
  });

  it("re-checks every redirect hop", async () => {
    undiciFetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    await expect(guardedFetch("https://example.com/redirect")).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(undiciFetch).toHaveBeenCalledTimes(1);
    expect(undiciFetch.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("follows public redirects", async () => {
    undiciFetch
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "https://example.org/final" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const res = await guardedFetch("https://example.com/start");
    expect(res.status).toBe(200);
    expect(String(undiciFetch.mock.calls[1][0])).toBe("https://example.org/final");
  });

  it("honours redirect: error", async () => {
    undiciFetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://example.org/" } }));
    await expect(guardedFetch("https://example.com/", { redirect: "error" })).rejects.toThrow(/redirect/);
  });
});
