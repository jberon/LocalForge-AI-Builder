import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), unregister: vi.fn() },
}));

const insertValuesMock = vi.fn().mockResolvedValue(undefined);
const insertMock = vi.fn(() => ({ values: insertValuesMock }));

const limitMock = vi.fn();
const orderByMock = vi.fn(() => ({ limit: limitMock }));
const whereMock = vi.fn(() => ({ orderBy: orderByMock }));
const fromMock = vi.fn(() => ({ where: whereMock, orderBy: orderByMock }));
const selectMock = vi.fn(() => ({ from: fromMock }));

vi.mock("../../db", () => ({
  db: {
    insert: (...args: unknown[]) => insertMock(...args),
    select: (...args: unknown[]) => selectMock(...args),
  },
}));

import { generationMetricsService } from "../generation-metrics.service";

describe("GenerationMetricsService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertValuesMock.mockResolvedValue(undefined);
    limitMock.mockResolvedValue([]);
  });

  describe("record", () => {
    it("inserts a metric row with provided values", async () => {
      await generationMetricsService.record({
        projectId: "p1",
        promptLength: 100,
        model: "gpt-4",
        strategy: "build",
        durationMs: 5000,
        codeLines: 50,
        fileCount: 3,
        success: true,
      });
      expect(insertMock).toHaveBeenCalledOnce();
      const row = insertValuesMock.mock.calls[0][0];
      expect(row.projectId).toBe("p1");
      expect(row.promptLength).toBe(100);
      expect(row.model).toBe("gpt-4");
      expect(row.success).toBe(1);
      expect(row.id).toBeTruthy();
      expect(typeof row.createdAt).toBe("number");
    });

    it("defaults success to 1 when not provided", async () => {
      await generationMetricsService.record({
        projectId: "p1",
        promptLength: 50,
        durationMs: 1000,
      });
      const row = insertValuesMock.mock.calls[0][0];
      expect(row.success).toBe(1);
      expect(row.model).toBeNull();
      expect(row.strategy).toBeNull();
      expect(row.codeLines).toBe(0);
      expect(row.fileCount).toBe(0);
    });

    it("marks failure as 0 when success is false", async () => {
      await generationMetricsService.record({
        projectId: "p1",
        promptLength: 10,
        durationMs: 100,
        success: false,
        errorMessage: "boom",
      });
      const row = insertValuesMock.mock.calls[0][0];
      expect(row.success).toBe(0);
      expect(row.errorMessage).toBe("boom");
    });

    it("swallows db errors and logs them", async () => {
      insertValuesMock.mockRejectedValueOnce(new Error("db down"));
      await expect(
        generationMetricsService.record({ projectId: "p1", promptLength: 1, durationMs: 1 }),
      ).resolves.toBeUndefined();
    });
  });

  describe("getByProject", () => {
    it("queries with project filter and default limit", async () => {
      const rows = [{ id: "m1", projectId: "p1" }];
      limitMock.mockResolvedValueOnce(rows);
      const result = await generationMetricsService.getByProject("p1");
      expect(result).toBe(rows);
      expect(selectMock).toHaveBeenCalled();
      expect(whereMock).toHaveBeenCalled();
      expect(limitMock).toHaveBeenCalledWith(50);
    });

    it("uses custom limit when provided", async () => {
      limitMock.mockResolvedValueOnce([]);
      await generationMetricsService.getByProject("p1", 10);
      expect(limitMock).toHaveBeenCalledWith(10);
    });
  });

  describe("getRecent", () => {
    it("queries without where filter and default limit 100", async () => {
      limitMock.mockResolvedValueOnce([]);
      await generationMetricsService.getRecent();
      expect(selectMock).toHaveBeenCalled();
      expect(limitMock).toHaveBeenCalledWith(100);
    });

    it("respects a custom limit", async () => {
      limitMock.mockResolvedValueOnce([]);
      await generationMetricsService.getRecent(25);
      expect(limitMock).toHaveBeenCalledWith(25);
    });
  });
});
