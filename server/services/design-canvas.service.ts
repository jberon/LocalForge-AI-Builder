import { BaseService } from "../lib/base-service";
import { db } from "../db";
import { designCanvasFrames, designCanvasAnnotations } from "@shared/schema";
import type { DesignCanvasFrame, DesignCanvasAnnotation, DesignCanvasFrameDb, DesignCanvasAnnotationDb } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";

interface CreateFrameInput {
  projectId: string;
  label: string;
  prompt?: string;
  viewportSize?: string;
  viewportWidth?: number;
  viewportHeight?: number;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
}

interface UpdateFrameInput {
  label?: string;
  prompt?: string | null;
  generatedCode?: string | null;
  viewportSize?: string;
  viewportWidth?: number;
  viewportHeight?: number;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
  status?: string;
  error?: string | null;
}

interface CreateAnnotationInput {
  projectId: string;
  type?: string;
  content: string;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
  arrowFrom?: { x: number; y: number } | null;
  arrowTo?: { x: number; y: number } | null;
  color?: string;
}

interface UpdateAnnotationInput {
  content?: string;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
  arrowFrom?: { x: number; y: number } | null;
  arrowTo?: { x: number; y: number } | null;
  color?: string;
}

function toFrame(row: DesignCanvasFrameDb): DesignCanvasFrame {
  return {
    id: row.id,
    projectId: row.projectId,
    label: row.label,
    prompt: row.prompt,
    generatedCode: row.generatedCode,
    viewportSize: row.viewportSize as DesignCanvasFrame["viewportSize"],
    viewportWidth: row.viewportWidth,
    viewportHeight: row.viewportHeight,
    posX: row.posX,
    posY: row.posY,
    width: row.width,
    height: row.height,
    status: row.status as DesignCanvasFrame["status"],
    error: row.error,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAnnotation(row: DesignCanvasAnnotationDb): DesignCanvasAnnotation {
  return {
    id: row.id,
    projectId: row.projectId,
    type: row.type as DesignCanvasAnnotation["type"],
    content: row.content,
    posX: row.posX,
    posY: row.posY,
    width: row.width,
    height: row.height,
    arrowFrom: row.arrowFrom as DesignCanvasAnnotation["arrowFrom"],
    arrowTo: row.arrowTo as DesignCanvasAnnotation["arrowTo"],
    color: row.color,
    createdAt: row.createdAt,
  };
}

class DesignCanvasService extends BaseService {
  private static instance: DesignCanvasService;

  private constructor() {
    super("DesignCanvasService");
  }

  static getInstance(): DesignCanvasService {
    if (!DesignCanvasService.instance) {
      DesignCanvasService.instance = new DesignCanvasService();
    }
    return DesignCanvasService.instance;
  }

  destroy(): void {}

  async getFrames(projectId: string): Promise<DesignCanvasFrame[]> {
    if (!db) throw new Error("Database not available");
    const rows = await db
      .select()
      .from(designCanvasFrames)
      .where(eq(designCanvasFrames.projectId, projectId));
    return rows.map(toFrame);
  }

  async getFrame(projectId: string, frameId: string): Promise<DesignCanvasFrame | undefined> {
    if (!db) throw new Error("Database not available");
    const [row] = await db
      .select()
      .from(designCanvasFrames)
      .where(and(eq(designCanvasFrames.id, frameId), eq(designCanvasFrames.projectId, projectId)));
    return row ? toFrame(row) : undefined;
  }

  async createFrame(data: CreateFrameInput): Promise<DesignCanvasFrame> {
    if (!db) throw new Error("Database not available");
    const now = Date.now();
    const id = randomUUID();

    const viewportDefaults: Record<string, { w: number; h: number }> = {
      mobile: { w: 375, h: 667 },
      tablet: { w: 768, h: 1024 },
      desktop: { w: 1280, h: 800 },
    };
    const vp = viewportDefaults[data.viewportSize || "desktop"] || { w: 1280, h: 800 };

    const [row] = await db
      .insert(designCanvasFrames)
      .values({
        id,
        projectId: data.projectId,
        label: data.label,
        prompt: data.prompt || null,
        viewportSize: data.viewportSize || "desktop",
        viewportWidth: data.viewportWidth ?? vp.w,
        viewportHeight: data.viewportHeight ?? vp.h,
        posX: data.posX ?? 0,
        posY: data.posY ?? 0,
        width: data.width ?? 400,
        height: data.height ?? 300,
        status: "empty",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    this.log("Created canvas frame", { id, projectId: data.projectId, label: data.label });
    return toFrame(row);
  }

  async updateFrame(
    projectId: string,
    frameId: string,
    updates: UpdateFrameInput
  ): Promise<DesignCanvasFrame | undefined> {
    if (!db) throw new Error("Database not available");
    const setValues: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.label !== undefined) setValues.label = updates.label;
    if (updates.prompt !== undefined) setValues.prompt = updates.prompt;
    if (updates.generatedCode !== undefined) setValues.generatedCode = updates.generatedCode;
    if (updates.viewportSize !== undefined) setValues.viewportSize = updates.viewportSize;
    if (updates.viewportWidth !== undefined) setValues.viewportWidth = updates.viewportWidth;
    if (updates.viewportHeight !== undefined) setValues.viewportHeight = updates.viewportHeight;
    if (updates.posX !== undefined) setValues.posX = updates.posX;
    if (updates.posY !== undefined) setValues.posY = updates.posY;
    if (updates.width !== undefined) setValues.width = updates.width;
    if (updates.height !== undefined) setValues.height = updates.height;
    if (updates.status !== undefined) setValues.status = updates.status;
    if (updates.error !== undefined) setValues.error = updates.error;

    const [row] = await db
      .update(designCanvasFrames)
      .set(setValues)
      .where(and(eq(designCanvasFrames.id, frameId), eq(designCanvasFrames.projectId, projectId)))
      .returning();
    return row ? toFrame(row) : undefined;
  }

  async deleteFrame(projectId: string, frameId: string): Promise<boolean> {
    if (!db) throw new Error("Database not available");
    await db
      .delete(designCanvasFrames)
      .where(and(eq(designCanvasFrames.id, frameId), eq(designCanvasFrames.projectId, projectId)));
    return true;
  }

  async approveFrame(projectId: string, frameId: string): Promise<DesignCanvasFrame | undefined> {
    return this.updateFrame(projectId, frameId, { status: "approved" });
  }

  async getAnnotations(projectId: string): Promise<DesignCanvasAnnotation[]> {
    if (!db) throw new Error("Database not available");
    const rows = await db
      .select()
      .from(designCanvasAnnotations)
      .where(eq(designCanvasAnnotations.projectId, projectId));
    return rows.map(toAnnotation);
  }

  async createAnnotation(data: CreateAnnotationInput): Promise<DesignCanvasAnnotation> {
    if (!db) throw new Error("Database not available");
    const id = randomUUID();
    const [row] = await db
      .insert(designCanvasAnnotations)
      .values({
        id,
        projectId: data.projectId,
        type: data.type || "text",
        content: data.content,
        posX: data.posX ?? 0,
        posY: data.posY ?? 0,
        width: data.width ?? 200,
        height: data.height ?? 40,
        arrowFrom: data.arrowFrom || null,
        arrowTo: data.arrowTo || null,
        color: data.color || "default",
        createdAt: Date.now(),
      })
      .returning();
    return toAnnotation(row);
  }

  async updateAnnotation(
    projectId: string,
    annotationId: string,
    updates: UpdateAnnotationInput
  ): Promise<DesignCanvasAnnotation | undefined> {
    if (!db) throw new Error("Database not available");
    const setValues: Record<string, unknown> = {};
    if (updates.content !== undefined) setValues.content = updates.content;
    if (updates.posX !== undefined) setValues.posX = updates.posX;
    if (updates.posY !== undefined) setValues.posY = updates.posY;
    if (updates.width !== undefined) setValues.width = updates.width;
    if (updates.height !== undefined) setValues.height = updates.height;
    if (updates.arrowFrom !== undefined) setValues.arrowFrom = updates.arrowFrom;
    if (updates.arrowTo !== undefined) setValues.arrowTo = updates.arrowTo;
    if (updates.color !== undefined) setValues.color = updates.color;

    const [row] = await db
      .update(designCanvasAnnotations)
      .set(setValues)
      .where(and(eq(designCanvasAnnotations.id, annotationId), eq(designCanvasAnnotations.projectId, projectId)))
      .returning();
    return row ? toAnnotation(row) : undefined;
  }

  async deleteAnnotation(projectId: string, annotationId: string): Promise<boolean> {
    if (!db) throw new Error("Database not available");
    await db
      .delete(designCanvasAnnotations)
      .where(and(eq(designCanvasAnnotations.id, annotationId), eq(designCanvasAnnotations.projectId, projectId)));
    return true;
  }

  async getCanvasState(projectId: string): Promise<{
    frames: DesignCanvasFrame[];
    annotations: DesignCanvasAnnotation[];
  }> {
    const [frames, annotations] = await Promise.all([
      this.getFrames(projectId),
      this.getAnnotations(projectId),
    ]);
    return { frames, annotations };
  }

  async deleteAllForProject(projectId: string): Promise<void> {
    if (!db) throw new Error("Database not available");
    await Promise.all([
      db.delete(designCanvasFrames).where(eq(designCanvasFrames.projectId, projectId)),
      db.delete(designCanvasAnnotations).where(eq(designCanvasAnnotations.projectId, projectId)),
    ]);
    this.log("Deleted all canvas data for project", { projectId });
  }
}

export const designCanvasService = DesignCanvasService.getInstance();
