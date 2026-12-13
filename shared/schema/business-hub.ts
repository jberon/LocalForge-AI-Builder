import { z } from "zod";
import { pgTable, text, varchar, bigint, jsonb, integer, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const businessHubStatusSchema = z.enum(["idle", "running", "paused"]);
export type BusinessHubStatus = z.infer<typeof businessHubStatusSchema>;

export const businessHubPhaseSchema = z.enum([
  "research",
  "strategy",
  "marketing",
  "growth",
  "finance",
  "review",
]);
export type BusinessHubPhase = z.infer<typeof businessHubPhaseSchema>;

export const budgetCategorySchema = z.enum([
  "market-research",
  "advertising",
  "content",
  "analytics",
  "pricing",
  "partnerships",
  "tools",
  "other",
]);
export type BudgetCategory = z.infer<typeof budgetCategorySchema>;

export const deliverableTypeSchema = z.enum([
  "marketing-copy",
  "pricing-strategy",
  "launch-plan",
  "ad-campaign",
  "competitor-analysis",
  "growth-roadmap",
  "brand-guidelines",
  "press-release",
  "social-media-plan",
  "financial-projection",
  "seo-strategy",
  "partnership-proposal",
]);
export type DeliverableType = z.infer<typeof deliverableTypeSchema>;

export const deliverableStatusSchema = z.enum(["draft", "approved", "executed"]);
export type DeliverableStatus = z.infer<typeof deliverableStatusSchema>;

export const executiveIdSchema = z.enum(["ceo", "cmo", "cfo", "head-of-growth", "head-of-product-marketing"]);
export type ExecutiveId = z.infer<typeof executiveIdSchema>;

export const strategySchema = z.object({
  businessModel: z.string().optional(),
  targetAudience: z.string().optional(),
  valueProposition: z.string().optional(),
  competitiveAdvantage: z.string().optional(),
  pricingApproach: z.string().optional(),
  keyChannels: z.array(z.string()).default([]),
  currentPhase: z.string().optional(),
  iteration: z.number().default(0),
  insights: z.array(z.string()).default([]),
}).prefault({});
export type Strategy = z.infer<typeof strategySchema>;

export const hubConfigSchema = z.object({
  pace: z.enum(["careful", "balanced", "fast"]).default("balanced"),
  focusAreas: z.array(z.string()).default(["marketing", "growth", "monetization"]),
  maxIterations: z.number().optional(),
  webSearchEnabled: z.boolean().default(true),
}).prefault({});
export type HubConfig = z.infer<typeof hubConfigSchema>;

export const businessHubs = pgTable("business_hubs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  budget: integer("budget").notNull().default(0),
  budgetSpent: integer("budget_spent").notNull().default(0),
  status: text("status").notNull().default("idle"),
  strategy: jsonb("strategy").default({}),
  config: jsonb("config").default({}),
  iteration: integer("iteration").notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("business_hubs_project_id_idx").on(table.projectId),
]);

export const insertBusinessHubSchema = createInsertSchema(businessHubs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertBusinessHub = z.infer<typeof insertBusinessHubSchema>;
export type BusinessHub = typeof businessHubs.$inferSelect;

export const businessHubActivities = pgTable("business_hub_activities", {
  id: varchar("id", { length: 36 }).primaryKey(),
  hubId: varchar("hub_id", { length: 36 }).notNull(),
  executiveId: text("executive_id").notNull(),
  phase: text("phase").notNull(),
  action: text("action").notNull(),
  result: jsonb("result"),
  budgetAllocated: integer("budget_allocated").default(0),
  budgetSpent: integer("budget_spent").default(0),
  category: text("category"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("business_hub_activities_hub_id_idx").on(table.hubId),
]);

export const insertHubActivitySchema = createInsertSchema(businessHubActivities).omit({
  id: true,
  createdAt: true,
});
export type InsertHubActivity = z.infer<typeof insertHubActivitySchema>;
export type HubActivity = typeof businessHubActivities.$inferSelect;

export const sourceAttributionSchema = z.object({
  url: z.string(),
  title: z.string(),
  snippet: z.string().optional(),
  type: z.enum(["web-search", "competitor-site", "market-data"]).default("web-search"),
});
export type SourceAttribution = z.infer<typeof sourceAttributionSchema>;

export const businessHubDeliverables = pgTable("business_hub_deliverables", {
  id: varchar("id", { length: 36 }).primaryKey(),
  hubId: varchar("hub_id", { length: 36 }).notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  executiveId: text("executive_id").notNull(),
  status: text("status").notNull().default("draft"),
  sources: jsonb("sources").default([]),
  dataOrigin: text("data_origin").notNull().default("ai-only"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("business_hub_deliverables_hub_id_idx").on(table.hubId),
]);

export const insertHubDeliverableSchema = createInsertSchema(businessHubDeliverables).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHubDeliverable = z.infer<typeof insertHubDeliverableSchema>;
export type HubDeliverable = typeof businessHubDeliverables.$inferSelect;

export const goalStatusSchema = z.enum(["not_started", "in_progress", "complete"]);
export type GoalStatus = z.infer<typeof goalStatusSchema>;

export const goalPrioritySchema = z.enum(["low", "medium", "high"]);
export type GoalPriority = z.infer<typeof goalPrioritySchema>;

export const businessHubGoals = pgTable("business_hub_goals", {
  id: varchar("id", { length: 36 }).primaryKey(),
  hubId: varchar("hub_id", { length: 36 }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("not_started"),
  priority: text("priority").notNull().default("medium"),
  sourceDeliverableId: varchar("source_deliverable_id", { length: 36 }),
  notes: text("notes"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("business_hub_goals_hub_id_idx").on(table.hubId),
]);

export const insertHubGoalSchema = createInsertSchema(businessHubGoals).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHubGoal = z.infer<typeof insertHubGoalSchema>;
export type HubGoal = typeof businessHubGoals.$inferSelect;
