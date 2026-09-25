import { describe, it, expect, vi, beforeEach } from "vitest";

const mockStorage = {
  getProjects: vi.fn(),
  getProjectSummaries: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
};

const publishedStore = new Map<string, any>();
const mockDb = {
  insert: vi.fn().mockReturnValue({
    values: vi.fn().mockReturnValue({
      onConflictDoUpdate: vi.fn().mockImplementation(({ target, set }: any) => {
        return Promise.resolve();
      }),
    }),
  }),
  select: vi.fn().mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockImplementation(() => {
          return Promise.resolve([]);
        }),
      }),
    }),
  }),
  delete: vi.fn().mockReturnValue({
    where: vi.fn().mockResolvedValue({ rowCount: 0 }),
  }),
};
vi.mock("../../db", () => ({ db: mockDb }));
vi.mock("drizzle-orm", async () => {
  const actual = await vi.importActual("drizzle-orm");
  return {
    ...actual,
    eq: vi.fn((...args: any[]) => args),
  };
});
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../storage", () => ({ storage: mockStorage }));
vi.mock("../../services/generation-tracker.service", () => ({
  generationTracker: {
    getAllStatuses: vi.fn().mockReturnValue({}),
    getActiveCount: vi.fn().mockReturnValue(0),
    getStatus: vi.fn().mockReturnValue({ status: "idle" }),
  },
}));
vi.mock("../../services/quality-scorecard.service", () => ({
  qualityScorecardService: {
    evaluate: vi.fn(),
  },
}));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));
vi.mock("archiver", () => ({
  default: vi.fn(),
}));

import { generationTracker } from "../../services/generation-tracker.service";
import { qualityScorecardService } from "../../services/quality-scorecard.service";

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null, _headers: {} as Record<string, string>, headersSent: false };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  res.setHeader = vi.fn((k: string, v: string) => { res._headers[k] = v; return res; });
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("../projects");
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

describe("GET /projects", () => {
  it("returns project summaries by default", async () => {
    const summaries = [{ id: "1", name: "Test" }];
    mockStorage.getProjectSummaries.mockResolvedValue(summaries);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/")(req, res);
    expect(mockStorage.getProjectSummaries).toHaveBeenCalled();
    expect(res._json).toEqual(summaries);
  });

  it("returns full projects when full=true", async () => {
    const projects = [{ id: "1", name: "Test", messages: [] }];
    mockStorage.getProjects.mockResolvedValue(projects);
    const req = createMockReq({ query: { full: "true" } });
    const res = createMockRes();
    await getHandler("get", "/")(req, res);
    expect(mockStorage.getProjects).toHaveBeenCalled();
    expect(res._json).toEqual(projects);
  });

  it("returns 500 on error", async () => {
    mockStorage.getProjectSummaries.mockRejectedValue(new Error("db error"));
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/")(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res._json.error).toBe("db error");
  });
});

describe("GET /projects/status/generations", () => {
  it("returns generation statuses", async () => {
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/status/generations")(req, res);
    expect(res._json.activeCount).toBe(0);
    expect(res._json.statuses).toEqual({});
  });
});

describe("GET /projects/:id/generation-status", () => {
  it("returns generation status for a project", async () => {
    const req = createMockReq({ params: { id: "proj-1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/generation-status")(req, res);
    expect(generationTracker.getStatus).toHaveBeenCalledWith("proj-1");
    expect(res._json).toEqual({ status: "idle" });
  });
});

describe("GET /projects/:id", () => {
  it("returns project when found", async () => {
    const project = { id: "1", name: "Test" };
    mockStorage.getProject.mockResolvedValue(project);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("get", "/:id")(req, res);
    expect(res._json).toEqual(project);
  });

  it("returns 404 when not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" } });
    const res = createMockRes();
    await getHandler("get", "/:id")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Project not found");
  });
});

describe("POST /projects", () => {
  it("creates a project with valid data", async () => {
    const created = { id: "new-1", name: "My App", messages: [] };
    mockStorage.createProject.mockResolvedValue(created);
    const req = createMockReq({ body: { name: "My App" } });
    const res = createMockRes();
    await getHandler("post", "/")(req, res);
    expect(mockStorage.createProject).toHaveBeenCalled();
    expect(res._json).toEqual(created);
  });

  it("returns 400 for invalid data", async () => {
    const req = createMockReq({ body: { name: 123 } });
    const res = createMockRes();
    await getHandler("post", "/")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid project data");
  });
});

describe("DELETE /projects/:id", () => {
  it("deletes a project", async () => {
    mockStorage.deleteProject.mockResolvedValue(true);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("delete", "/:id")(req, res);
    expect(res._json).toEqual({ success: true });
  });

  it("returns 404 when project not found", async () => {
    mockStorage.deleteProject.mockResolvedValue(false);
    const req = createMockReq({ params: { id: "999" } });
    const res = createMockRes();
    await getHandler("delete", "/:id")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe("PUT /projects/:id", () => {
  it("updates a project", async () => {
    const existing = { id: "1", name: "Old" };
    const updated = { id: "1", name: "New" };
    mockStorage.getProject.mockResolvedValue(existing);
    mockStorage.updateProject.mockResolvedValue(updated);
    const req = createMockReq({ params: { id: "1" }, body: { name: "New" } });
    const res = createMockRes();
    await getHandler("put", "/:id")(req, res);
    expect(res._json).toEqual(updated);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" }, body: { name: "New" } });
    const res = createMockRes();
    await getHandler("put", "/:id")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("returns 400 for invalid data", async () => {
    const req = createMockReq({ params: { id: "1" }, body: { name: "" } });
    const res = createMockRes();
    await getHandler("put", "/:id")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("PATCH /projects/:id/name", () => {
  it("updates project name", async () => {
    const updated = { id: "1", name: "Renamed" };
    mockStorage.updateProject.mockResolvedValue(updated);
    const req = createMockReq({ params: { id: "1" }, body: { name: "Renamed" } });
    const res = createMockRes();
    await getHandler("patch", "/:id/name")(req, res);
    expect(res._json).toEqual(updated);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.updateProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" }, body: { name: "Renamed" } });
    const res = createMockRes();
    await getHandler("patch", "/:id/name")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("returns 400 for empty name", async () => {
    const req = createMockReq({ params: { id: "1" }, body: { name: "" } });
    const res = createMockRes();
    await getHandler("patch", "/:id/name")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("PATCH /projects/:id/code", () => {
  it("updates generated code", async () => {
    const updated = { id: "1", generatedCode: "code" };
    mockStorage.updateProject.mockResolvedValue(updated);
    const req = createMockReq({ params: { id: "1" }, body: { generatedCode: "code" } });
    const res = createMockRes();
    await getHandler("patch", "/:id/code")(req, res);
    expect(res._json).toEqual(updated);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.updateProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "1" }, body: { generatedCode: "code" } });
    const res = createMockRes();
    await getHandler("patch", "/:id/code")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("returns 400 for missing generatedCode", async () => {
    const req = createMockReq({ params: { id: "1" }, body: {} });
    const res = createMockRes();
    await getHandler("patch", "/:id/code")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("POST /projects/:id/duplicate", () => {
  it("duplicates a project", async () => {
    const original = { id: "1", name: "App", description: "desc", generatedCode: "code", generatedFiles: [], dataModel: null };
    const newProj = { id: "2", name: "App (copy)" };
    const updated = { id: "2", name: "App (copy)", generatedCode: "code" };
    mockStorage.getProject.mockResolvedValueOnce(original).mockResolvedValueOnce(updated);
    mockStorage.createProject.mockResolvedValue(newProj);
    mockStorage.updateProject.mockResolvedValue(updated);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("post", "/:id/duplicate")(req, res);
    expect(mockStorage.createProject).toHaveBeenCalledWith({
      name: "App (copy)",
      messages: [],
      description: "desc",
    });
    expect(res._json).toEqual(updated);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" } });
    const res = createMockRes();
    await getHandler("post", "/:id/duplicate")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe("GET /projects/:id/quality-score", () => {
  it("returns quality score for project with code", async () => {
    const project = { id: "1", generatedCode: "function App() {}", lastPrompt: "make app" };
    mockStorage.getProject.mockResolvedValue(project);
    const score = { overallGrade: "A", compileCheck: { passed: true } };
    (qualityScorecardService.evaluate as any).mockResolvedValue(score);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/quality-score")(req, res);
    expect(res._json).toEqual(score);
  });

  it("returns F grade for project without code", async () => {
    const project = { id: "1", generatedCode: "", lastPrompt: "" };
    mockStorage.getProject.mockResolvedValue(project);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/quality-score")(req, res);
    expect(res._json.overallGrade).toBe("F");
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" } });
    const res = createMockRes();
    await getHandler("get", "/:id/quality-score")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe("GET /projects/:id/download", () => {
  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "999" } });
    const res = createMockRes();
    await getHandler("get", "/:id/download")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("returns 400 when no files to download", async () => {
    const project = { id: "1", name: "App", generatedFiles: [] };
    mockStorage.getProject.mockResolvedValue(project);
    const req = createMockReq({ params: { id: "1" } });
    const res = createMockRes();
    await getHandler("get", "/:id/download")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("No files to download");
  });
});

describe("POST /projects/:id/publish", () => {
  it("rejects browser-local starters before bundling or inserting a published app", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "private-starter",
      generatedCode: 'window.__LOCALFORGE_PREVIEW_STORE__.read()',
      generatedFiles: [{ path: "localforge-starter.json", content: '{"storage":"browser-localStorage"}' }],
    });
    mockDb.insert.mockClear();
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(createMockReq({ params: { id: "private-starter" } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toContain("published pages have no localStorage");
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("rejects browser-local preview code even when its manifest is missing", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "private-code", generatedCode: 'window.__LOCALFORGE_PREVIEW_STORE__.read()', generatedFiles: [],
    });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(createMockReq({ params: { id: "private-code" } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 404 when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(undefined);
    const req = createMockReq({ params: { id: "missing" } });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res._json.error).toBe("Project not found");
  });

  it("returns 400 when project has no files and no generated code", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "p1",
      name: "EmptyApp",
      generatedFiles: [],
    });
    const req = createMockReq({ params: { id: "p1" } });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toContain("No code to publish");
  });

  it("publishes project with generated files", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "p1",
      name: "TestApp",
      generatedFiles: [{ path: "App.jsx", content: "function App() { return <div>Hello</div>; }" }],
    });
    const req = createMockReq({ params: { id: "p1" } });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(req, res);
    expect(res._json.success).toBe(true);
    expect(res._json.url).toBe("/api/published/p1");
    expect(res._json.projectName).toBe("TestApp");
    expect(res._json.publishedAt).toBeGreaterThan(0);
  });

  it("publishes project with only generatedCode (no files)", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "p2",
      name: "CodeOnly",
      generatedFiles: [],
      generatedCode: "function App() { return <div>Code</div>; }",
    });
    const req = createMockReq({ params: { id: "p2" } });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(req, res);
    expect(res._json.success).toBe(true);
    expect(res._json.url).toBe("/api/published/p2");
  });

  it("defaults project name to 'App' when name is missing", async () => {
    mockStorage.getProject.mockResolvedValue({
      id: "p3",
      generatedFiles: [{ path: "index.js", content: "x" }],
    });
    const req = createMockReq({ params: { id: "p3" } });
    const res = createMockRes();
    await getHandler("post", "/:id/publish")(req, res);
    expect(res._json.projectName).toBe("App");
  });
});

describe("GET /projects/:id/publish/status", () => {
  it("returns published: false when not published", async () => {
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    const req = createMockReq({ params: { id: "unpublished" } });
    const res = createMockRes();
    await getHandler("get", "/:id/publish/status")(req, res);
    expect(res._json).toEqual({ published: false });
  });

  it("returns published: true with details after publishing", async () => {
    const publishedAt = Date.now();
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{
            projectId: "pub1",
            projectName: "Published",
            html: "<html>code</html>",
            publishedAt,
            url: "/api/published/pub1",
          }]),
        }),
      }),
    });

    const statusReq = createMockReq({ params: { id: "pub1" } });
    const statusRes = createMockRes();
    await getHandler("get", "/:id/publish/status")(statusReq, statusRes);
    expect(statusRes._json.published).toBe(true);
    expect(statusRes._json.url).toBe("/api/published/pub1");
    expect(statusRes._json.projectName).toBe("Published");
    expect(statusRes._json.publishedAt).toBe(publishedAt);
  });
});

describe("DELETE /projects/:id/publish", () => {
  it("returns success: false when not published", async () => {
    mockDb.delete.mockReturnValue({
      where: vi.fn().mockResolvedValue({ rowCount: 0 }),
    });
    const req = createMockReq({ params: { id: "never-published" } });
    const res = createMockRes();
    await getHandler("delete", "/:id/publish")(req, res);
    expect(res._json.success).toBe(false);
  });

  it("unpublishes and returns success: true", async () => {
    mockDb.delete.mockReturnValue({
      where: vi.fn().mockResolvedValue({ rowCount: 1 }),
    });

    const delReq = createMockReq({ params: { id: "del1" } });
    const delRes = createMockRes();
    await getHandler("delete", "/:id/publish")(delReq, delRes);
    expect(delRes._json.success).toBe(true);

    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    const statusReq = createMockReq({ params: { id: "del1" } });
    const statusRes = createMockRes();
    await getHandler("get", "/:id/publish/status")(statusReq, statusRes);
    expect(statusRes._json.published).toBe(false);
  });
});

describe("getPublishedApp export", () => {
  it("returns published app data", async () => {
    const mockRow = {
      projectId: "export1",
      projectName: "ExportTest",
      html: "<!DOCTYPE html><html><body>test code</body></html>",
      publishedAt: Date.now(),
      url: "/api/published/export1",
    };
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([mockRow]),
        }),
      }),
    });

    const mod = await import("../projects");
    const app = await mod.getPublishedApp("export1");
    expect(app).toBeDefined();
    expect(app?.projectId).toBe("export1");
    expect(app?.projectName).toBe("ExportTest");
    expect(app?.html).toContain("<!DOCTYPE html>");
  });

  it("returns undefined for non-published project", async () => {
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    const mod = await import("../projects");
    const app = await mod.getPublishedApp("nonexistent");
    expect(app).toBeUndefined();
  });
});
