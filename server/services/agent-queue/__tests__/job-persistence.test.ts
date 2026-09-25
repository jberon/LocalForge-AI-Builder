import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../db", () => ({
  db: {
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      }),
    }),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    }),
  },
}));
vi.mock("../../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), unregister: vi.fn() },
}));
vi.mock("@shared/schema", () => ({
  agentJobs: { id: "id", status: "status" },
}));
vi.mock("drizzle-orm", async () => {
  const actual = await vi.importActual("drizzle-orm");
  return {
    ...actual,
    inArray: vi.fn((col, vals) => ({ col, vals })),
  };
});

import { JobPersistenceService } from "../job-persistence";
import { db } from "../../../db";
import type { AgentJob } from "@shared/agent-types";
if (!db) throw new Error("Expected the mocked database to be available");
const mockedDb = db;

function makeJob(overrides: Partial<AgentJob> = {}): AgentJob {
  return {
    id: "job-1",
    projectId: "proj-1",
    projectName: "Test",
    prompt: "Build something",
    status: "queued",
    priority: 5,
    queuedAt: Date.now(),
    startedAt: null,
    completedAt: null,
    slotId: null,
    model: null,
    error: null,
    tokensUsed: 0,
    streamChunks: [],
    phase: "Queued",
    estimatedTimeMs: null,
    progress: 0,
    complexityScore: 3,
    preferredModel: null,
    retryCount: 0,
    maxRetries: 3,
    ...overrides,
  };
}

describe("JobPersistenceService", () => {
  let service: JobPersistenceService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new JobPersistenceService();
  });

  describe("persistJobToDb", () => {
    it("should insert job data into database", async () => {
      const job = makeJob();
      await service.persistJobToDb(job);
      expect(mockedDb.insert).toHaveBeenCalled();
    });

    it("should not throw when db insert fails", async () => {
      vi.mocked(mockedDb.insert).mockReturnValueOnce({
        values: vi.fn().mockReturnValue({
          onConflictDoUpdate: vi.fn().mockRejectedValue(new Error("DB error")),
        }),
      } as any);
      const job = makeJob();
      await expect(service.persistJobToDb(job)).resolves.toBeUndefined();
    });
  });

  describe("restoreJobsFromDb", () => {
    it("should restore jobs from database", async () => {
      vi.mocked(mockedDb.select).mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([
            {
              id: "j1",
              projectId: "p1",
              projectName: "Project 1",
              prompt: "Build it",
              status: "queued",
              priority: 5,
              queuedAt: Date.now(),
              complexityScore: 3,
              preferredModel: null,
              retryCount: 0,
              maxRetries: 3,
            },
          ]),
        }),
      } as any);

      const jobs = await service.restoreJobsFromDb();
      expect(jobs).toHaveLength(1);
      expect(jobs[0].id).toBe("j1");
      expect(jobs[0].status).toBe("queued");
    });

    it("should change running status to queued on restore", async () => {
      vi.mocked(mockedDb.select).mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([
            {
              id: "j1",
              projectId: "p1",
              projectName: "P1",
              prompt: "test",
              status: "running",
              priority: 5,
              queuedAt: Date.now(),
              complexityScore: 0,
              preferredModel: null,
              retryCount: 0,
              maxRetries: 3,
            },
          ]),
        }),
      } as any);

      const jobs = await service.restoreJobsFromDb();
      expect(jobs[0].status).toBe("queued");
    });

    it("should return empty array when db fails", async () => {
      vi.mocked(mockedDb.select).mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockRejectedValue(new Error("DB error")),
        }),
      } as any);
      const jobs = await service.restoreJobsFromDb();
      expect(jobs).toEqual([]);
    });
  });

  describe("saveAllJobsToDb", () => {
    it("should save all jobs and return count", async () => {
      const jobs = [makeJob({ id: "j1" }), makeJob({ id: "j2" })];
      const count = await service.saveAllJobsToDb(jobs);
      expect(count).toBe(2);
      expect(mockedDb.insert).toHaveBeenCalledTimes(2);
    });

    it("should handle empty iterable", async () => {
      const count = await service.saveAllJobsToDb([]);
      expect(count).toBe(0);
    });
  });

  describe("destroy", () => {
    it("should not throw", () => {
      expect(() => service.destroy()).not.toThrow();
    });
  });
});
