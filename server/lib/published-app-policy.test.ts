import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import { setPublishedAppPolicy } from "./published-app-policy";

describe("published generated HTML security", () => {
  it("requires an opaque-origin CSP sandbox on direct top-level responses", () => {
    const setHeader = vi.fn();
    setPublishedAppPolicy({ setHeader } as unknown as Response);
    const policy = setHeader.mock.calls.find(([name]) => name === "Content-Security-Policy")?.[1] as string;
    expect(policy).toContain("sandbox allow-scripts allow-forms");
    expect(policy).not.toContain("allow-same-origin");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
  });
});