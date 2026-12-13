import { describe, it, expect, vi, beforeEach } from "vitest";

const mockStorage = {
  getProject: vi.fn(),
  updateProject: vi.fn(),
};

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: log, logger: log };
});
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../storage", () => ({ storage: mockStorage }));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("../files");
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

describe("PATCH /:id/files", () => {
  it("updates an existing file", async () => {
    const project = {
      id: "1",
      generatedFiles: [{ path: "src/App.tsx", content: "old content" }],
    };
    const updatedProject = {
      id: "1",
      generatedFiles: [{ path: "src/App.tsx", content: "new content" }],
    };
    mockStorage.getProject.mockResolvedValue(project);
    mockStorage.updateProject.mockResolvedValue(updatedProject);

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/App.tsx", content: "new content" },
    });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(res._json).toEqual(updatedProject);
    expect(mockStorage.updateProject).toHaveBeenCalledWith("1", {
      generatedFiles: [{ path: "src/App.tsx", content: "new content" }],
    });
  });

  it("adds a new file when path does not exist", async () => {
    const project = {
      id: "1",
      generatedFiles: [{ path: "src/App.tsx", content: "app" }],
    };
    mockStorage.getProject.mockResolvedValue(project);
    mockStorage.updateProject.mockResolvedValue({ ...project });

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/index.tsx", content: "index" },
    });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(mockStorage.updateProject).toHaveBeenCalledWith("1", {
      generatedFiles: [
        { path: "src/App.tsx", content: "app" },
        { path: "src/index.tsx", content: "index" },
      ],
    });
  });

  it("returns 400 for invalid request body", async () => {
    const req = createMockReq({ params: { id: "1" }, body: {} });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid request");
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({
      params: { id: "999" },
      body: { path: "src/App.tsx", content: "content" },
    });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("handles project with no generatedFiles", async () => {
    const project = { id: "1", generatedFiles: null };
    mockStorage.getProject.mockResolvedValue(project);
    mockStorage.updateProject.mockResolvedValue({ ...project });

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/App.tsx", content: "content" },
    });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(mockStorage.updateProject).toHaveBeenCalledWith("1", {
      generatedFiles: [{ path: "src/App.tsx", content: "content" }],
    });
  });

  it("returns 500 on storage error", async () => {
    mockStorage.getProject.mockRejectedValue(new Error("storage failed"));
    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/App.tsx", content: "content" },
    });
    const res = createMockRes();
    await getHandler("patch", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("storage failed");
  });
});

describe("POST /:id/files", () => {
  it("creates a new file", async () => {
    const project = { id: "1", generatedFiles: [] };
    const updatedProject = {
      id: "1",
      generatedFiles: [{ path: "src/new.tsx", content: "new file" }],
    };
    mockStorage.getProject.mockResolvedValue(project);
    mockStorage.updateProject.mockResolvedValue(updatedProject);

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/new.tsx", content: "new file" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/files")(req, res);
    expect(res._json).toEqual(updatedProject);
  });

  it("returns 409 when file already exists", async () => {
    const project = {
      id: "1",
      generatedFiles: [{ path: "src/App.tsx", content: "existing" }],
    };
    mockStorage.getProject.mockResolvedValue(project);

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/App.tsx", content: "duplicate" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res._json.error).toBe("File already exists");
  });

  it("returns 400 for invalid body", async () => {
    const req = createMockReq({ params: { id: "1" }, body: { path: "" } });
    const res = createMockRes();
    await getHandler("post", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({
      params: { id: "999" },
      body: { path: "src/App.tsx", content: "content" },
    });
    const res = createMockRes();
    await getHandler("post", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe("DELETE /:id/files", () => {
  it("deletes a file", async () => {
    const project = {
      id: "1",
      generatedFiles: [
        { path: "src/App.tsx", content: "app" },
        { path: "src/index.tsx", content: "index" },
      ],
    };
    mockStorage.getProject.mockResolvedValue(project);
    mockStorage.updateProject.mockResolvedValue({
      id: "1",
      generatedFiles: [{ path: "src/index.tsx", content: "index" }],
    });

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/App.tsx" },
    });
    const res = createMockRes();
    await getHandler("delete", "/:id/files")(req, res);
    expect(mockStorage.updateProject).toHaveBeenCalledWith("1", {
      generatedFiles: [{ path: "src/index.tsx", content: "index" }],
    });
  });

  it("returns 404 when file not found", async () => {
    const project = {
      id: "1",
      generatedFiles: [{ path: "src/App.tsx", content: "app" }],
    };
    mockStorage.getProject.mockResolvedValue(project);

    const req = createMockReq({
      params: { id: "1" },
      body: { path: "src/nonexistent.tsx" },
    });
    const res = createMockRes();
    await getHandler("delete", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("File not found");
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({
      params: { id: "999" },
      body: { path: "src/App.tsx" },
    });
    const res = createMockRes();
    await getHandler("delete", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Project not found");
  });

  it("returns 400 for invalid body", async () => {
    const req = createMockReq({ params: { id: "1" }, body: {} });
    const res = createMockRes();
    await getHandler("delete", "/:id/files")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
