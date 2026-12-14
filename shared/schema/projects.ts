import { z } from "zod";
import { pgTable, text, varchar, bigint, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import {
  messageSchema,
  generatedFileSchema,
  dataModelSchema,
  planSchema,
} from "./core";

export const projects = pgTable("projects", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  messages: jsonb("messages").notNull().default([]),
  generatedCode: text("generated_code"),
  generatedFiles: jsonb("generated_files").default([]),
  dataModel: jsonb("data_model"),
  lastPrompt: text("last_prompt"),
  validation: jsonb("validation"),
  generationMetrics: jsonb("generation_metrics"),
  plan: jsonb("plan"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  // "owner" = the operator's own (workspace/local) projects. In a published
  // deployment each anonymous visitor's projects carry their visitor id.
  ownerId: varchar("owner_id", { length: 64 }).notNull().default("owner"),
}, (table) => [
  index("idx_projects_owner").on(table.ownerId),
]);

// Per-visitor settings for the published demo. The payload is AES-GCM
// encrypted with a key derived from SESSION_SECRET; it holds API keys.
export const visitorSettings = pgTable("visitor_settings", {
  visitorId: varchar("visitor_id", { length: 64 }).primaryKey(),
  encryptedSettings: text("encrypted_settings").notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

export const insertProjectDbSchema = createInsertSchema(projects).omit({
  id: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
});

export type ProjectDb = typeof projects.$inferSelect;
export type InsertProjectDb = z.infer<typeof insertProjectDbSchema>;

export const analyticsEventTypes = [
  "generation_started",
  "generation_completed", 
  "generation_failed",
  "template_selected",
  "production_template_selected",
  "project_created",
  "project_deleted",
  "code_downloaded",
  "code_refined",
  "code_edited",
  "feedback_submitted",
  "prompt_enhanced",
  "error_occurred",
] as const;

export const analyticsEventSchema = z.object({
  id: z.string(),
  type: z.enum(analyticsEventTypes),
  projectId: z.string().optional(),
  data: z.record(z.string(), z.any()),
  timestamp: z.number(),
});

export const feedbackSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  rating: z.enum(["positive", "negative"]),
  comment: z.string().optional(),
  prompt: z.string(),
  generatedCode: z.string().optional(),
  templateUsed: z.string().optional(),
  timestamp: z.number(),
});

export const insightSchema = z.object({
  id: z.string(),
  type: z.enum(["pattern", "recommendation", "trend", "warning"]),
  title: z.string(),
  description: z.string(),
  actionable: z.boolean(),
  priority: z.enum(["low", "medium", "high"]),
  data: z.record(z.string(), z.any()).optional(),
  generatedAt: z.number(),
  expiresAt: z.number().optional(),
});

export const analyticsOverviewSchema = z.object({
  totalGenerations: z.number(),
  successfulGenerations: z.number(),
  failedGenerations: z.number(),
  successRate: z.number(),
  averageGenerationTime: z.number(),
  templateUsage: z.record(z.string(), z.number()),
  feedbackStats: z.object({
    positive: z.number(),
    negative: z.number(),
  }),
  recentTrends: z.array(z.object({
    date: z.string(),
    generations: z.number(),
    successes: z.number(),
  })),
});

export type AnalyticsEvent = z.infer<typeof analyticsEventSchema>;
export type Feedback = z.infer<typeof feedbackSchema>;
export type Insight = z.infer<typeof insightSchema>;
export type AnalyticsOverview = z.infer<typeof analyticsOverviewSchema>;
export type AnalyticsEventType = typeof analyticsEventTypes[number];

export const analyticsEvents = pgTable("analytics_events", {
  id: varchar("id", { length: 36 }).primaryKey(),
  type: varchar("type", { length: 50 }).notNull(),
  projectId: varchar("project_id", { length: 36 }),
  data: jsonb("data").notNull().default({}),
  timestamp: bigint("timestamp", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_analytics_events_project_id").on(table.projectId),
  index("idx_analytics_events_type").on(table.type),
]);

export const feedbacks = pgTable("feedbacks", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  rating: varchar("rating", { length: 10 }).notNull(),
  comment: text("comment"),
  prompt: text("prompt").notNull(),
  generatedCode: text("generated_code"),
  templateUsed: varchar("template_used", { length: 100 }),
  timestamp: bigint("timestamp", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_feedbacks_project_id").on(table.projectId),
]);

export const insights = pgTable("insights", {
  id: varchar("id", { length: 36 }).primaryKey(),
  type: varchar("type", { length: 20 }).notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  actionable: text("actionable").notNull().default("false"),
  priority: varchar("priority", { length: 10 }).notNull(),
  data: jsonb("data"),
  generatedAt: bigint("generated_at", { mode: "number" }).notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }),
});

export const insertAnalyticsEventSchema = createInsertSchema(analyticsEvents).omit({ id: true });
export const insertFeedbackSchema = createInsertSchema(feedbacks).omit({ id: true });
export const insertInsightSchema = createInsertSchema(insights).omit({ id: true });

export type AnalyticsEventDb = typeof analyticsEvents.$inferSelect;
export type FeedbackDb = typeof feedbacks.$inferSelect;
export type InsightDb = typeof insights.$inferSelect;

export const projectVersionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  version: z.number(),
  name: z.string(),
  description: z.string().optional(),
  snapshot: z.object({
    messages: z.array(messageSchema),
    generatedCode: z.string().optional(),
    generatedFiles: z.array(generatedFileSchema).optional(),
    dataModel: dataModelSchema.optional(),
    plan: planSchema.optional(),
  }),
  createdAt: z.number(),
  isAutoSave: z.boolean().default(false),
});

export const projectVersions = pgTable("project_versions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  version: bigint("version", { mode: "number" }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  snapshot: jsonb("snapshot").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  isAutoSave: text("is_auto_save").notNull().default("false"),
}, (table) => [
  index("idx_project_versions_project_id").on(table.projectId),
]);

export const insertProjectVersionSchema = createInsertSchema(projectVersions).omit({ id: true });
export type ProjectVersion = z.infer<typeof projectVersionSchema>;
export type ProjectVersionDb = typeof projectVersions.$inferSelect;
export type InsertProjectVersion = z.infer<typeof insertProjectVersionSchema>;

export const publishedApps = pgTable("published_apps", {
  projectId: varchar("project_id", { length: 36 }).primaryKey(),
  projectName: text("project_name").notNull(),
  html: text("html").notNull(),
  publishedAt: bigint("published_at", { mode: "number" }).notNull(),
  url: text("url").notNull(),
});

export const insertPublishedAppSchema = createInsertSchema(publishedApps);
export type PublishedAppDb = typeof publishedApps.$inferSelect;
export type InsertPublishedApp = z.infer<typeof insertPublishedAppSchema>;

export const deployProviders = ["netlify", "railway"] as const;
export type DeployProviderType = (typeof deployProviders)[number];

export const deployStatuses = ["pending", "uploading", "building", "deploying", "live", "failed"] as const;
export type DeployStatusType = (typeof deployStatuses)[number];

export const deployments = pgTable("deployments", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  provider: varchar("provider", { length: 20 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  url: text("url"),
  siteId: text("site_id"),
  deployExternalId: text("deploy_external_id"),
  error: text("error"),
  logs: jsonb("logs").default([]),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("deployments_project_idx").on(table.projectId),
  index("deployments_status_idx").on(table.status),
]);

export const insertDeploymentSchema = createInsertSchema(deployments).omit({ id: true });
export type DeploymentDb = typeof deployments.$inferSelect;
export type InsertDeployment = z.infer<typeof insertDeploymentSchema>;

export const deploySettingsSchema = z.object({
  provider: z.enum(deployProviders),
  apiToken: z.string().min(1),
  defaultProjectName: z.string().optional(),
});
export type DeploySettingsType = z.infer<typeof deploySettingsSchema>;

export const projectTaskStatuses = ["draft", "planning", "planned", "building", "done", "failed"] as const;
export type ProjectTaskStatus = (typeof projectTaskStatuses)[number];

export const projectTasks = pgTable("project_tasks", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  aiInstructions: jsonb("ai_instructions"),
  position: bigint("position", { mode: "number" }).notNull().default(0),
  dependsOn: text("depends_on").array().default([]),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("project_tasks_project_idx").on(table.projectId),
  index("project_tasks_status_idx").on(table.status),
]);

export const projectTaskSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  status: z.enum(projectTaskStatuses),
  aiInstructions: z.any().nullable().optional(),
  position: z.number(),
  dependsOn: z.array(z.string()).nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const insertProjectTaskSchema = createInsertSchema(projectTasks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type ProjectTask = z.infer<typeof projectTaskSchema>;
export type ProjectTaskDb = typeof projectTasks.$inferSelect;
export type InsertProjectTask = z.infer<typeof insertProjectTaskSchema>;

export const snapshotTriggers = ["generation", "patch", "autofix", "manual_edit", "restore"] as const;
export type SnapshotTrigger = (typeof snapshotTriggers)[number];

export const projectSnapshots = pgTable("project_snapshots", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  snapshotNumber: bigint("snapshot_number", { mode: "number" }).notNull(),
  label: text("label").notNull(),
  trigger: varchar("trigger", { length: 30 }).notNull().default("manual_edit"),
  fileDiff: jsonb("file_diff").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("project_snapshots_project_idx").on(table.projectId),
  index("project_snapshots_created_at_idx").on(table.createdAt),
  uniqueIndex("project_snapshots_project_number_idx").on(table.projectId, table.snapshotNumber),
]);

export const fileDiffSchema = z.object({
  // Stored in the existing JSON column; no database migration is required.
  checkpoint: projectVersionSchema.shape.snapshot.extend({ formatVersion: z.literal(1) }).optional(),
  added: z.array(z.object({ path: z.string(), content: z.string() })).default([]),
  modified: z.array(z.object({ path: z.string(), content: z.string(), previousContent: z.string() })).default([]),
  deleted: z.array(z.object({ path: z.string(), previousContent: z.string() })).default([]),
});

export const projectSnapshotSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  snapshotNumber: z.number(),
  label: z.string(),
  trigger: z.enum(snapshotTriggers),
  fileDiff: fileDiffSchema,
  createdAt: z.number(),
});

export const insertProjectSnapshotSchema = createInsertSchema(projectSnapshots).omit({
  id: true,
  snapshotNumber: true,
  createdAt: true,
});

export type ProjectSnapshot = z.infer<typeof projectSnapshotSchema>;
export type ProjectSnapshotDb = typeof projectSnapshots.$inferSelect;
export type InsertProjectSnapshot = z.infer<typeof insertProjectSnapshotSchema>;
export type FileDiff = z.infer<typeof fileDiffSchema>;

export const canvasViewportSizes = ["mobile", "tablet", "desktop", "custom"] as const;
export type CanvasViewportSize = (typeof canvasViewportSizes)[number];

export const canvasFrameStatuses = ["empty", "generating", "ready", "approved", "failed"] as const;
export type CanvasFrameStatus = (typeof canvasFrameStatuses)[number];

export const designCanvasFrames = pgTable("design_canvas_frames", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  label: text("label").notNull(),
  prompt: text("prompt"),
  generatedCode: text("generated_code"),
  viewportSize: varchar("viewport_size", { length: 20 }).notNull().default("desktop"),
  viewportWidth: bigint("viewport_width", { mode: "number" }).notNull().default(1280),
  viewportHeight: bigint("viewport_height", { mode: "number" }).notNull().default(800),
  posX: bigint("pos_x", { mode: "number" }).notNull().default(0),
  posY: bigint("pos_y", { mode: "number" }).notNull().default(0),
  width: bigint("width", { mode: "number" }).notNull().default(400),
  height: bigint("height", { mode: "number" }).notNull().default(300),
  status: varchar("status", { length: 20 }).notNull().default("empty"),
  error: text("error"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("design_canvas_frames_project_idx").on(table.projectId),
]);

export const designCanvasFrameSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  label: z.string(),
  prompt: z.string().nullable().optional(),
  generatedCode: z.string().nullable().optional(),
  viewportSize: z.enum(canvasViewportSizes),
  viewportWidth: z.number(),
  viewportHeight: z.number(),
  posX: z.number(),
  posY: z.number(),
  width: z.number(),
  height: z.number(),
  status: z.enum(canvasFrameStatuses),
  error: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const insertDesignCanvasFrameSchema = createInsertSchema(designCanvasFrames).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type DesignCanvasFrame = z.infer<typeof designCanvasFrameSchema>;
export type DesignCanvasFrameDb = typeof designCanvasFrames.$inferSelect;
export type InsertDesignCanvasFrame = z.infer<typeof insertDesignCanvasFrameSchema>;

export const designCanvasAnnotations = pgTable("design_canvas_annotations", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  type: varchar("type", { length: 20 }).notNull().default("text"),
  content: text("content").notNull(),
  posX: bigint("pos_x", { mode: "number" }).notNull().default(0),
  posY: bigint("pos_y", { mode: "number" }).notNull().default(0),
  width: bigint("width", { mode: "number" }).notNull().default(200),
  height: bigint("height", { mode: "number" }).notNull().default(40),
  arrowFrom: jsonb("arrow_from"),
  arrowTo: jsonb("arrow_to"),
  color: varchar("color", { length: 20 }).notNull().default("default"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("design_canvas_annotations_project_idx").on(table.projectId),
]);

export const designCanvasAnnotationSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  type: z.enum(["text", "arrow"]),
  content: z.string(),
  posX: z.number(),
  posY: z.number(),
  width: z.number(),
  height: z.number(),
  arrowFrom: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
  arrowTo: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
  color: z.string(),
  createdAt: z.number(),
});

export const insertDesignCanvasAnnotationSchema = createInsertSchema(designCanvasAnnotations).omit({
  id: true,
  createdAt: true,
});

export type DesignCanvasAnnotation = z.infer<typeof designCanvasAnnotationSchema>;
export type DesignCanvasAnnotationDb = typeof designCanvasAnnotations.$inferSelect;
export type InsertDesignCanvasAnnotation = z.infer<typeof insertDesignCanvasAnnotationSchema>;
