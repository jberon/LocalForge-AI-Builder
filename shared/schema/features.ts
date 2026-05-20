import { z } from "zod";
import { pgTable, text, varchar, bigint, jsonb, index, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const promptTemplateCategories = ["dashboard", "ecommerce", "social", "productivity", "landing", "portfolio", "utility", "game"] as const;
export const difficultyLevels = ["beginner", "intermediate", "advanced"] as const;

export const promptTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(promptTemplateCategories),
  prompt: z.string(),
  tags: z.array(z.string()).optional(),
  difficulty: z.enum(difficultyLevels),
  designHints: z.object({
    palette: z.string().optional(),
    font: z.string().optional(),
    style: z.string().optional(),
  }).optional(),
  icon: z.string(),
  usageCount: z.number().default(0),
  createdAt: z.number(),
});

export const promptTemplates = pgTable("prompt_templates", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  prompt: text("prompt").notNull(),
  tags: jsonb("tags").default([]),
  difficulty: varchar("difficulty", { length: 20 }).notNull(),
  designHints: jsonb("design_hints"),
  icon: varchar("icon", { length: 50 }).notNull(),
  usageCount: bigint("usage_count", { mode: "number" }).default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_prompt_templates_category").on(table.category),
]);

export const insertPromptTemplateSchema = createInsertSchema(promptTemplates).omit({ id: true });
export type PromptTemplate = z.infer<typeof promptTemplateSchema>;
export type PromptTemplateDb = typeof promptTemplates.$inferSelect;
export type InsertPromptTemplate = z.infer<typeof insertPromptTemplateSchema>;

export const designPresetCategories = ["minimal", "modern", "playful", "corporate", "creative", "bold"] as const;

export const designPresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(designPresetCategories),
  palette: z.object({
    primary: z.string(),
    secondary: z.string(),
    accent: z.string(),
    background: z.string(),
    foreground: z.string(),
  }),
  fontPairing: z.object({
    heading: z.string(),
    body: z.string(),
  }),
  style: z.string(),
  borderRadius: z.string().default("md"),
  preview: z.string().optional(),
  createdAt: z.number(),
});

export const designPresets = pgTable("design_presets", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  palette: jsonb("palette").notNull(),
  fontPairing: jsonb("font_pairing").notNull(),
  style: varchar("style", { length: 30 }).notNull(),
  borderRadius: varchar("border_radius", { length: 20 }).default("md"),
  preview: text("preview"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_design_presets_category").on(table.category),
]);

export const insertDesignPresetSchema = createInsertSchema(designPresets).omit({ id: true });
export type DesignPreset = z.infer<typeof designPresetSchema>;
export type DesignPresetDb = typeof designPresets.$inferSelect;
export type InsertDesignPreset = z.infer<typeof insertDesignPresetSchema>;

export const componentEntryCategories = ["navigation", "hero", "form", "card", "footer", "sidebar", "table", "modal", "list", "layout"] as const;

export const componentEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(componentEntryCategories),
  tags: z.array(z.string()).optional(),
  codeSnippet: z.string(),
  promptFragment: z.string(),
  difficulty: z.enum(difficultyLevels),
  preview: z.string().optional(),
  usageCount: z.number().default(0),
  createdAt: z.number(),
});

export const componentEntries = pgTable("component_entries", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  tags: jsonb("tags").default([]),
  codeSnippet: text("code_snippet").notNull(),
  promptFragment: text("prompt_fragment").notNull(),
  difficulty: varchar("difficulty", { length: 20 }).notNull(),
  preview: text("preview"),
  usageCount: bigint("usage_count", { mode: "number" }).default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_component_entries_category").on(table.category),
]);

export const insertComponentEntrySchema = createInsertSchema(componentEntries).omit({ id: true });
export type ComponentEntry = z.infer<typeof componentEntrySchema>;
export type ComponentEntryDb = typeof componentEntries.$inferSelect;
export type InsertComponentEntry = z.infer<typeof insertComponentEntrySchema>;

export const shareTokenAccessLevels = ["read"] as const;

export const shareTokenSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  token: z.string(),
  accessLevel: z.string().default("read"),
  expiresAt: z.number().nullable(),
  createdAt: z.number(),
  revokedAt: z.number().nullable(),
});

export const shareTokens = pgTable("share_tokens", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  token: varchar("token", { length: 64 }).notNull().unique(),
  accessLevel: varchar("access_level", { length: 20 }).notNull().default("read"),
  expiresAt: bigint("expires_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  revokedAt: bigint("revoked_at", { mode: "number" }),
}, (table) => [
  index("idx_share_tokens_project_id").on(table.projectId),
  index("idx_share_tokens_token").on(table.token),
]);

export const insertShareTokenSchema = createInsertSchema(shareTokens).omit({ id: true });
export type ShareToken = z.infer<typeof shareTokenSchema>;
export type ShareTokenDb = typeof shareTokens.$inferSelect;
export type InsertShareToken = z.infer<typeof insertShareTokenSchema>;

export const importJobStatuses = ["pending", "fetching", "analyzing", "completed", "failed"] as const;

export const importJobSchema = z.object({
  id: z.string(),
  sourceUrl: z.string(),
  status: z.enum(importJobStatuses).default("pending"),
  extractedData: z.any().nullable(),
  generatedPrompt: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.number(),
  completedAt: z.number().nullable(),
});

export const importJobs = pgTable("import_jobs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  sourceUrl: text("source_url").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  extractedData: jsonb("extracted_data"),
  generatedPrompt: text("generated_prompt"),
  errorMessage: text("error_message"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  completedAt: bigint("completed_at", { mode: "number" }),
});

export const insertImportJobSchema = createInsertSchema(importJobs).omit({ id: true });
export type ImportJob = z.infer<typeof importJobSchema>;
export type ImportJobDb = typeof importJobs.$inferSelect;
export type InsertImportJob = z.infer<typeof insertImportJobSchema>;

export const projectTemplateCategories = [
  "dashboard", "ecommerce", "social", "productivity", "landing",
  "portfolio", "utility", "game", "other",
] as const;

export const projectTemplates = pgTable("project_templates", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  coverImage: text("cover_image"),
  sourceProjectId: varchar("source_project_id", { length: 36 }),
  generatedCode: text("generated_code"),
  generatedFiles: jsonb("generated_files").default([]),
  dataModel: jsonb("data_model"),
  tags: jsonb("tags").default([]),
  usageCount: bigint("usage_count", { mode: "number" }).default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_project_templates_category").on(table.category),
]);

export const insertProjectTemplateSchema = createInsertSchema(projectTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  usageCount: true,
});
export type ProjectTemplate = typeof projectTemplates.$inferSelect;
export type InsertProjectTemplate = z.infer<typeof insertProjectTemplateSchema>;

export const reviewSeverities = ["critical", "warning", "suggestion", "praise"] as const;
export const reviewCategories = ["bug", "security", "performance", "accessibility", "best-practice", "error-handling", "style", "architecture"] as const;
export const reviewStatuses = ["pending", "running", "completed", "failed"] as const;

export const reviewFindingSchema = z.object({
  id: z.string(),
  severity: z.enum(reviewSeverities),
  category: z.enum(reviewCategories),
  title: z.string(),
  description: z.string(),
  file: z.string().optional(),
  line: z.number().optional(),
  codeSnippet: z.string().optional(),
  suggestion: z.string().optional(),
  autoFixAvailable: z.boolean().default(false),
});

export const codeReviewSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  status: z.enum(reviewStatuses).default("pending"),
  provider: z.string(),
  model: z.string(),
  findings: z.array(reviewFindingSchema).default([]),
  summary: z.string().nullable(),
  score: z.number().nullable(),
  codeSnippetReviewed: z.string().nullable(),
  createdAt: z.number(),
  completedAt: z.number().nullable(),
  errorMessage: z.string().nullable(),
});

export const codeReviews = pgTable("code_reviews", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  provider: varchar("provider", { length: 30 }).notNull(),
  model: varchar("model", { length: 100 }).notNull(),
  findings: jsonb("findings").default([]),
  summary: text("summary"),
  score: bigint("score", { mode: "number" }),
  codeSnippetReviewed: text("code_snippet_reviewed"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  completedAt: bigint("completed_at", { mode: "number" }),
  errorMessage: text("error_message"),
}, (table) => [
  index("idx_code_reviews_project_id").on(table.projectId),
]);

export const insertCodeReviewSchema = createInsertSchema(codeReviews).omit({ id: true });
export type ReviewFinding = z.infer<typeof reviewFindingSchema>;
export type CodeReview = z.infer<typeof codeReviewSchema>;
export type CodeReviewDb = typeof codeReviews.$inferSelect;
export type InsertCodeReview = z.infer<typeof insertCodeReviewSchema>;

export const autofixHistory = pgTable("autofix_history", {
  id: varchar("id", { length: 64 }).primaryKey(),
  sessionId: varchar("session_id", { length: 128 }).notNull(),
  projectId: varchar("project_id", { length: 36 }),
  filePath: text("file_path"),
  modelUsed: text("model_used"),
  errorsFound: integer("errors_found").notNull().default(0),
  errorsFixed: integer("errors_fixed").notNull().default(0),
  attempts: integer("attempts").notNull().default(1),
  success: boolean("success").notNull().default(false),
  strategies: jsonb("strategies").notNull().default([]),
  errorCategories: jsonb("error_categories").notNull().default([]),
  fixType: varchar("fix_type", { length: 20 }).notNull().default("local"),
  durationMs: integer("duration_ms"),
  source: varchar("source", { length: 20 }).notNull().default("static"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_autofix_history_project_id").on(table.projectId),
  index("idx_autofix_history_created_at").on(table.createdAt),
]);

export const insertAutofixHistorySchema = createInsertSchema(autofixHistory);
export type AutofixHistoryEntry = typeof autofixHistory.$inferSelect;
export type InsertAutofixHistoryEntry = typeof autofixHistory.$inferInsert;

export const learnedErrorPatterns = pgTable("learned_error_patterns", {
  id: varchar("id", { length: 128 }).primaryKey(),
  patternName: text("pattern_name").notNull(),
  regex: text("regex").notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  frequency: integer("frequency").notNull().default(0),
  lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
  prevention: text("prevention").notNull(),
  autoFix: text("auto_fix"),
  modelFamily: text("model_family"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_learned_error_patterns_category").on(table.category),
]);
