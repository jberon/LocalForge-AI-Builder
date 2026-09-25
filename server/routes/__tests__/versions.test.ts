import { describe, it, expect, vi, beforeEach } from "vitest";

const mockStorage = {
  getProjectVersions: vi.fn(),
  createVersion: vi.fn(),
  restoreVersion: vi.fn(),
  deleteVersion: vi.fn(),
};

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../storage", () => ({ storage: mockStorage }));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null, _headers: {} as Record<string, string> };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  res.setHeader = vi.fn((k: string, v: string) => { res._headers[k] = v; return res; });
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("../versions");
  router = mod.default;
});

function getHandler(method: string, path: string) {
  const layer = router.stack.find(
    (l: any) => l.route?.path === path && l.route?.methods[method]
  );
  if (!layer) throw new Error(`No route found: ${method} ${path}`);
  const handlers = layer.route.stack.map((s: any) => s.handle);
  return handlers[handlers.length - 1];
}

describe("GET /:id/versions", () => {
  it("returns versions for a project", async () => {
    const versions = [
      { id: "v1", name: "Version 1", createdAt: 1000 },
      { id: "v2", name: "Version 2", createdAt: 2000 },
    ];
    mockStorage.getProjectVersions.mockResolvedValue(versions);
    const req = createMockReq({ params: { id: "proj-1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/versions")(req, res);
    expect(mockStorage.getProjectVersions).toHaveBeenCalledWith("proj-1");
    expect(res._json).toEqual(versions);
  });

  it("returns empty array when no versions exist", async () => {
    mockStorage.getProjectVersions.mockResolvedValue([]);
    const req = createMockReq({ params: { id: "proj-1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/versions")(req, res);
    expect(res._json).toEqual([]);
  });

  it("returns 500 on storage error", async () => {
    mockStorage.getProjectVersions.mockRejectedValue(new Error("storage error"));
    const req = createMockReq({ params: { id: "proj-1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("storage error");
  });
});

describe("POST /:id/versions", () => {
  it("creates a version with valid data", async () => {
    const version = { id: "v1", name: "Checkpoint 1", createdAt: Date.now() };
    mockStorage.createVersion.mockResolvedValue(version);
    const req = createMockReq({
      params: { id: "proj-1" },
      body: { name: "Checkpoint 1" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(mockStorage.createVersion).toHaveBeenCalledWith("proj-1", "Checkpoint 1", undefined, undefined);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res._json).toEqual(version);
  });

  it("creates version with description and isAutoSave", async () => {
    const version = { id: "v2", name: "Auto", description: "Auto-saved", isAutoSave: true };
    mockStorage.createVersion.mockResolvedValue(version);
    const req = createMockReq({
      params: { id: "proj-1" },
      body: { name: "Auto", description: "Auto-saved", isAutoSave: true },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(mockStorage.createVersion).toHaveBeenCalledWith("proj-1", "Auto", "Auto-saved", true);
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("returns 400 for missing name", async () => {
    const req = createMockReq({
      params: { id: "proj-1" },
      body: {},
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid request");
  });

  it("returns 400 for empty name", async () => {
    const req = createMockReq({
      params: { id: "proj-1" },
      body: { name: "" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 400 for name exceeding max length", async () => {
    const req = createMockReq({
      params: { id: "proj-1" },
      body: { name: "a".repeat(101) },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.createVersion.mockResolvedValue(null);
    const req = createMockReq({
      params: { id: "nonexistent" },
      body: { name: "V1" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Project not found");
  });

  it("returns 500 on storage error", async () => {
    mockStorage.createVersion.mockRejectedValue(new Error("create error"));
    const req = createMockReq({
      params: { id: "proj-1" },
      body: { name: "V1" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/versions")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("create error");
  });
});

describe("POST /:id/versions/:versionId/restore", () => {
  it("restores a version", async () => {
    const project = { id: "proj-1", name: "App", generatedCode: "restored code" };
    mockStorage.restoreVersion.mockResolvedValue(project);
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("post", "/:id/versions/:versionId/restore")(req, res);
    expect(mockStorage.restoreVersion).toHaveBeenCalledWith("proj-1", "v1");
    expect(res._json).toEqual(project);
  });

  it("returns 404 when version or project not found", async () => {
    mockStorage.restoreVersion.mockResolvedValue(null);
    const req = createMockReq({ params: { id: "proj-1", versionId: "v-gone" } });
    const res = createMockRes();
    await getHandler("post", "/:id/versions/:versionId/restore")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Version or project not found");
  });

  it("returns 500 on storage error", async () => {
    mockStorage.restoreVersion.mockRejectedValue(new Error("restore error"));
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("post", "/:id/versions/:versionId/restore")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("restore error");
  });
});

describe("DELETE /:id/versions/:versionId", () => {
  it("deletes a version", async () => {
    mockStorage.deleteVersion.mockResolvedValue(true);
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("delete", "/:id/versions/:versionId")(req, res);
    expect(mockStorage.deleteVersion).toHaveBeenCalledWith("proj-1", "v1");
    expect(mockStorage.getProjectVersions).not.toHaveBeenCalled();
    expect(res._json).toEqual({ success: true });
  });

  it("does not use a stale list membership check for another project's version", async () => {
    mockStorage.deleteVersion.mockResolvedValue(false);
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("delete", "/:id/versions/:versionId")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(mockStorage.deleteVersion).toHaveBeenCalledWith("proj-1", "v1");
    expect(res._json.error).toBe("Version not found");
  });

  it("returns 404 when deleteVersion returns false", async () => {
    mockStorage.deleteVersion.mockResolvedValue(false);
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("delete", "/:id/versions/:versionId")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Version not found");
  });

  it("returns 500 on storage error", async () => {
    mockStorage.deleteVersion.mockRejectedValue(new Error("delete error"));
    const req = createMockReq({ params: { id: "proj-1", versionId: "v1" } });
    const res = createMockRes();
    await getHandler("delete", "/:id/versions/:versionId")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("delete error");
  });
});
