import { beforeEach, describe, expect, it, vi } from "vitest";

const mockStorage = { getProjectSnapshot: vi.fn() };
const mockService = {
  getTimeline: vi.fn(),
  captureSnapshot: vi.fn(),
  restoreSnapshot: vi.fn(),
};
vi.mock("../../db", () => ({ db: null }));
vi.mock("../../storage", () => ({ storage: mockStorage }));
vi.mock("../../services/snapshot.service", () => ({ snapshotService: mockService }));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: unknown) => fn }));

const router = (await import("../snapshots")).default;
function handler(method: string, path: string) {
  const route = router.stack.find(layer =>
    layer.route?.path === path &&
    (layer.route as { methods?: Record<string, boolean> } | undefined)?.methods?.[method]
  )?.route;
  if (!route) throw new Error(`Missing ${method} ${path}`);
  return route.stack.at(-1)!.handle as (req: any, res: any) => Promise<void>;
}
function response() {
  const res: any = { statusCode: 200 };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.json = (data: unknown) => { res.body = data; return res; };
  return res;
}
beforeEach(() => vi.resetAllMocks());

describe("snapshot routes (isolated storage and service)", () => {
  it.each([
    [{ limit: "-1" }], [{ limit: "0" }], [{ limit: "201" }],
    [{ limit: "3x" }], [{ limit: "NaN" }], [{ limit: ["1", "2"] }],
    [{ offset: "-1" }], [{ offset: "2.5" }], [{ offset: "Infinity" }],
  ])("rejects malformed pagination %j without querying storage", async query => {
    const res = response();
    await handler("get", "/:id/snapshots")({ params: { id: "a" }, query }, res);
    expect(res.statusCode).toBe(400);
    expect(mockService.getTimeline).not.toHaveBeenCalled();
  });

  it("applies defaults and accepts bounded pagination", async () => {
    mockService.getTimeline.mockResolvedValue([]);
    const get = handler("get", "/:id/snapshots");
    const first = response();
    await get({ params: { id: "a" }, query: {} }, first);
    expect(mockService.getTimeline).toHaveBeenCalledWith("a", 50, 0);
    const second = response();
    await get({ params: { id: "b" }, query: { limit: "200", offset: "3" } }, second);
    expect(mockService.getTimeline).toHaveBeenCalledWith("b", 200, 3);
    expect(second.body).toEqual([]);
  });

  it("does not disclose a snapshot belonging to another project", async () => {
    mockStorage.getProjectSnapshot.mockResolvedValue({ id: "s", projectId: "other" });
    const res = response();
    await handler("get", "/:id/snapshots/:snapshotId")({ params: { id: "a", snapshotId: "s" } }, res);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Snapshot not found" });
  });

  it("forwards both identities to restore and returns 404 on a rejected foreign target", async () => {
    mockService.restoreSnapshot.mockResolvedValue(null);
    const res = response();
    await handler("post", "/:id/snapshots/:snapshotId/restore")({ params: { id: "a", snapshotId: "foreign" } }, res);
    expect(mockService.restoreSnapshot).toHaveBeenCalledWith("a", "foreign");
    expect(res.statusCode).toBe(404);
  });

  it("rejects malformed capture bodies without a write", async () => {
    const res = response();
    await handler("post", "/:id/snapshots")({ params: { id: "a" }, body: { label: "" } }, res);
    expect(res.statusCode).toBe(400);
    expect(mockService.captureSnapshot).not.toHaveBeenCalled();
  });

  it("never permits deleting a diff-chain member", async () => {
    const res = response();
    await handler("delete", "/:id/snapshots/:snapshotId")({ params: { id: "a", snapshotId: "s" } }, res);
    expect(res.statusCode).toBe(400);
  });
});