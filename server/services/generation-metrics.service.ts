import { BaseService } from "../lib/base-service";
import { db } from "../db";
import { generationMetrics } from "@shared/schema";
import { v4 as uuid } from "uuid";
import { desc, eq } from "drizzle-orm";

export class GenerationMetricsService extends BaseService {
  constructor() {
    super("GenerationMetricsService");
  }

  destroy(): void {}

  async record(data: {
    projectId: string;
    promptLength: number;
    model?: string;
    strategy?: string;
    durationMs: number;
    codeLines?: number;
    fileCount?: number;
    success?: boolean;
    errorMessage?: string;
  }): Promise<void> {
    if (!db) return;
    try {
      await db.insert(generationMetrics).values({
        id: uuid(),
        projectId: data.projectId,
        promptLength: data.promptLength,
        model: data.model || null,
        strategy: data.strategy || null,
        durationMs: data.durationMs,
        codeLines: data.codeLines ?? 0,
        fileCount: data.fileCount ?? 0,
        success: data.success !== false ? 1 : 0,
        errorMessage: data.errorMessage || null,
        createdAt: Date.now(),
      });
    } catch (err) {
      this.logError("Failed to record generation metric", { error: err });
    }
  }

  async getByProject(projectId: string, limit = 50) {
    if (!db) return [];
    return db
      .select()
      .from(generationMetrics)
      .where(eq(generationMetrics.projectId, projectId))
      .orderBy(desc(generationMetrics.createdAt))
      .limit(limit);
  }

  async getRecent(limit = 100) {
    if (!db) return [];
    return db
      .select()
      .from(generationMetrics)
      .orderBy(desc(generationMetrics.createdAt))
      .limit(limit);
  }
}

export const generationMetricsService = new GenerationMetricsService();
