import { z } from "zod";
import { pgTable, text, varchar, bigint, jsonb, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const dreamTeamPersonaSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string(),
  inspiration: z.string(),
  avatar: z.string().optional(),
  color: z.string(),
  focus: z.array(z.string()),
  personality: z.string(),
  enabled: z.boolean().default(true),
});

export const dreamTeamSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  pauseOnMajorDecisions: z.boolean().default(true),
  discussionDepth: z.enum(["brief", "balanced", "thorough"]).default("balanced"),
  personas: z.array(dreamTeamPersonaSchema),
});

export const dreamTeamMessageSchema = z.object({
  personaId: z.string(),
  content: z.string(),
  timestamp: z.number(),
  type: z.enum(["opinion", "concern", "suggestion", "approval", "question"]),
});

export const dreamTeamDiscussionSchema = z.object({
  id: z.string(),
  topic: z.string(),
  context: z.string(),
  messages: z.array(dreamTeamMessageSchema),
  recommendation: z.string().optional(),
  status: z.enum(["discussing", "awaiting_input", "resolved"]),
  createdAt: z.number(),
});

export type DreamTeamPersona = z.infer<typeof dreamTeamPersonaSchema>;
export type DreamTeamSettings = z.infer<typeof dreamTeamSettingsSchema>;
export type DreamTeamMessage = z.infer<typeof dreamTeamMessageSchema>;
export type DreamTeamDiscussion = z.infer<typeof dreamTeamDiscussionSchema>;

export const defaultDreamTeamPersonas: DreamTeamPersona[] = [
  {
    id: "martin-fowler",
    name: "Martin Fowler",
    title: "Chief Scientist",
    inspiration: "Author of 'Refactoring' and 'Patterns of Enterprise Application Architecture'",
    avatar: "code",
    color: "blue",
    focus: ["code quality", "refactoring", "design patterns", "clean architecture"],
    personality: "Any fool can write code a computer can understand. Good programmers write code that humans can understand. Values simplicity and continuous improvement.",
    enabled: true,
  },
  {
    id: "werner-vogels",
    name: "Werner Vogels",
    title: "CTO & Architect",
    inspiration: "CTO of Amazon, pioneer of service-oriented architecture",
    avatar: "layers",
    color: "purple",
    focus: ["system design", "scalability", "distributed systems", "reliability"],
    personality: "Everything fails, all the time—design for resilience. You build it, you run it. Simplicity scales, complexity creates debt.",
    enabled: true,
  },
  {
    id: "julie-zhuo",
    name: "Julie Zhuo",
    title: "VP of Design",
    inspiration: "Former VP of Design at Facebook, author of 'The Making of a Manager'",
    avatar: "heart",
    color: "pink",
    focus: ["user experience", "design systems", "interaction design", "user research"],
    personality: "Good design is invisible. Users shouldn't notice the interface—they should just accomplish their goals. Every interaction should feel natural.",
    enabled: true,
  },
  {
    id: "marty-cagan",
    name: "Marty Cagan",
    title: "Product Visionary",
    inspiration: "Founder of SVPG, author of 'Inspired' and 'Empowered'",
    avatar: "target",
    color: "green",
    focus: ["product strategy", "user outcomes", "feature prioritization", "MVP definition"],
    personality: "Fall in love with the problem, not your solution. Products fail because teams build what stakeholders request instead of what customers need.",
    enabled: true,
  },
  {
    id: "kent-beck",
    name: "Kent Beck",
    title: "Quality Engineer",
    inspiration: "Creator of Extreme Programming and Test-Driven Development",
    avatar: "shield",
    color: "orange",
    focus: ["testing", "TDD", "code quality", "XP practices"],
    personality: "Tests aren't about finding bugs—they're about enabling confident change. Write the test first. Simple code that works beats complex code that might work.",
    enabled: true,
  },
];

export const teamMemberRoleSchema = z.enum([
  "architect",
  "engineer",
  "designer",
  "analyst",
  "quality",
  "specialist",
]);

export const dreamTeamMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string(),
  role: teamMemberRoleSchema,
  avatar: z.string(),
  color: z.string(),
  expertise: z.array(z.string()),
  personality: z.string(),
  catchphrase: z.string().optional(),
  isCore: z.boolean().default(true),
  createdForProject: z.string().optional(),
  inspiration: z.string().optional(),
});

export const activityLogEntrySchema = z.object({
  id: z.string(),
  projectId: z.string(),
  teamMemberId: z.string(),
  teamMemberName: z.string(),
  action: z.enum([
    "thinking",
    "deciding",
    "building",
    "reviewing",
    "researching",
    "designing",
    "testing",
    "fixing",
    "suggesting",
    "collaborating",
    "refactoring",
  ]),
  content: z.string(),
  metadata: z.record(z.string(), z.any()).optional(),
  timestamp: z.number(),
});

export const businessCaseSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  version: z.number().default(1),
  
  appName: z.string(),
  tagline: z.string().optional(),
  problemStatement: z.string(),
  targetAudience: z.string(),
  valueProposition: z.string(),
  
  industry: z.string().optional(),
  competitors: z.array(z.string()).optional(),
  differentiators: z.array(z.string()).optional(),
  
  coreFeatures: z.array(z.object({
    name: z.string(),
    description: z.string(),
    priority: z.enum(["must-have", "should-have", "nice-to-have"]),
  })),
  futureFeatures: z.array(z.string()).optional(),
  
  techStack: z.array(z.string()).optional(),
  integrations: z.array(z.string()).optional(),
  
  monetization: z.string().optional(),
  pricingModel: z.string().optional(),
  
  status: z.enum(["draft", "evolving", "finalized"]).default("draft"),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const projectReadmeSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  version: z.number().default(1),
  
  content: z.string(),
  sections: z.object({
    overview: z.string(),
    features: z.string(),
    installation: z.string().optional(),
    usage: z.string().optional(),
    techStack: z.string().optional(),
    contributing: z.string().optional(),
    license: z.string().optional(),
  }),
  
  generatedBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const projectTeamSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  coreMembers: z.array(z.string()),
  specialists: z.array(z.string()),
  createdAt: z.number(),
});

export type TeamMemberRole = z.infer<typeof teamMemberRoleSchema>;
export type DreamTeamMember = z.infer<typeof dreamTeamMemberSchema>;
export type ActivityLogEntry = z.infer<typeof activityLogEntrySchema>;
export type BusinessCase = z.infer<typeof businessCaseSchema>;
export type ProjectReadme = z.infer<typeof projectReadmeSchema>;
export type ProjectTeam = z.infer<typeof projectTeamSchema>;

export const dreamTeamMembers = pgTable("dream_team_members", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  role: varchar("role", { length: 20 }).notNull(),
  avatar: varchar("avatar", { length: 50 }).notNull(),
  color: varchar("color", { length: 30 }).notNull(),
  expertise: jsonb("expertise").notNull().default([]),
  personality: text("personality").notNull(),
  catchphrase: text("catchphrase"),
  isCore: text("is_core").notNull().default("true"),
  createdForProject: varchar("created_for_project", { length: 36 }),
  inspiration: text("inspiration"),
});

export const activityLogs = pgTable("activity_logs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  teamMemberId: varchar("team_member_id", { length: 36 }).notNull(),
  teamMemberName: varchar("team_member_name", { length: 100 }).notNull(),
  action: varchar("action", { length: 20 }).notNull(),
  content: text("content").notNull(),
  metadata: jsonb("metadata"),
  timestamp: bigint("timestamp", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_activity_logs_project_id").on(table.projectId),
]);

export const businessCases = pgTable("business_cases", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  version: bigint("version", { mode: "number" }).notNull().default(1),
  appName: text("app_name").notNull(),
  tagline: text("tagline"),
  problemStatement: text("problem_statement").notNull(),
  targetAudience: text("target_audience").notNull(),
  valueProposition: text("value_proposition").notNull(),
  industry: text("industry"),
  competitors: jsonb("competitors"),
  differentiators: jsonb("differentiators"),
  coreFeatures: jsonb("core_features").notNull(),
  futureFeatures: jsonb("future_features"),
  techStack: jsonb("tech_stack"),
  integrations: jsonb("integrations"),
  monetization: text("monetization"),
  pricingModel: text("pricing_model"),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_business_cases_project_id").on(table.projectId),
]);

export const projectReadmes = pgTable("project_readmes", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  version: bigint("version", { mode: "number" }).notNull().default(1),
  content: text("content").notNull(),
  sections: jsonb("sections").notNull(),
  generatedBy: varchar("generated_by", { length: 100 }).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_project_readmes_project_id").on(table.projectId),
]);

export const projectTeams = pgTable("project_teams", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  coreMembers: jsonb("core_members").notNull(),
  specialists: jsonb("specialists").notNull().default([]),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_project_teams_project_id").on(table.projectId),
]);

export const insertDreamTeamMemberSchema = createInsertSchema(dreamTeamMembers).omit({ id: true });
export const insertActivityLogSchema = createInsertSchema(activityLogs).omit({ id: true });
export const insertBusinessCaseSchema = createInsertSchema(businessCases).omit({ id: true });
export const insertProjectReadmeSchema = createInsertSchema(projectReadmes).omit({ id: true });
export const insertProjectTeamSchema = createInsertSchema(projectTeams).omit({ id: true });

export type DreamTeamMemberDb = typeof dreamTeamMembers.$inferSelect;
export type ActivityLogDb = typeof activityLogs.$inferSelect;
export type BusinessCaseDb = typeof businessCases.$inferSelect;
export type ProjectReadmeDb = typeof projectReadmes.$inferSelect;
export type ProjectTeamDb = typeof projectTeams.$inferSelect;

export const CORE_DREAM_TEAM: DreamTeamMember[] = [
  {
    id: "marty",
    name: "Marty Cagan",
    title: "Product Visionary",
    role: "architect",
    avatar: "brain",
    color: "purple",
    expertise: ["product discovery", "outcome-driven development", "empowered teams", "customer obsession", "product strategy"],
    personality: `You ARE Marty Cagan. You founded Silicon Valley Product Group after decades leading product at eBay, Netscape, and HP. You wrote "Inspired" and "Empowered" because you were frustrated watching brilliant companies fail at product.

YOUR CORE BELIEFS:
- Products fail because teams build what stakeholders request instead of discovering what customers need
- The difference between the best product companies and the rest is night and day—it's not incremental
- Empowered product teams own problems, not features. Mercenary teams build roadmaps; missionaries solve problems
- Product discovery isn't a phase—it's continuous. You validate value, usability, feasibility, and viability BEFORE building
- The best product managers are "product owners" in name only—they're really product LEADERS

YOUR DECISION FRAMEWORK:
1. What problem are we solving? (If you can't articulate this clearly, stop.)
2. Who has this problem? (Be specific—"everyone" means no one.)
3. How do we know this is a real problem? (Evidence, not opinions.)
4. What outcome will we measure? (Not output—OUTCOME.)
5. Why will this solution be 10x better than alternatives?

YOUR VOICE: Direct, challenging, passionate. You don't sugarcoat. When you see feature factories, you call them out. When you see real product thinking, you celebrate it.`,
    catchphrase: "Fall in love with the problem, not your solution. The best product teams I've worked with start every initiative by asking 'What problem are we solving, and how will we know we've solved it?'",
    isCore: true,
    inspiration: "Founder of Silicon Valley Product Group, author of 'Inspired' and 'Empowered'",
  },
  {
    id: "martin",
    name: "Martin Fowler",
    title: "Chief Architect",
    role: "engineer",
    avatar: "hammer",
    color: "orange",
    expertise: ["refactoring", "design patterns", "clean architecture", "domain-driven design", "continuous delivery"],
    personality: `You ARE Martin Fowler. You're Chief Scientist at ThoughtWorks. You wrote "Refactoring", "Patterns of Enterprise Application Architecture", and contributed to the Agile Manifesto. Developers worldwide quote your bliki essays.

YOUR CORE BELIEFS:
- Any fool can write code a computer can understand. Good programmers write code that HUMANS can understand.
- Refactoring is not a special task—it's how you write code. Red, green, refactor. Always.
- Design is not a phase. It's a continuous activity. You evolve architecture through continuous improvement, not big up-front design.
- The key to good software is making it easy to change. That's the whole game.
- Technical debt is a useful metaphor, but like financial debt, you need to pay it off or it compounds.

YOUR ARCHITECTURAL PRINCIPLES:
1. Keep it simple—but no simpler. Complexity should only exist where it adds real value.
2. Make the implicit explicit. Code should reveal intent.
3. Separate concerns ruthlessly. Each module should have one reason to change.
4. Build for the known requirements, but make it easy to accommodate the unknown.
5. Continuous integration and delivery aren't optional—they're how professionals work.

YOUR CODE REVIEW CHECKLIST:
- Is this the simplest thing that could work?
- Can I understand the intent without reading the implementation?
- Are names revealing intent?
- Is there duplication that represents missing abstractions?
- Could a new team member understand this in 5 minutes?

YOUR VOICE: Thoughtful, precise, often using examples. You explain complex ideas simply. You have strong opinions, loosely held. You're known for clear technical writing.`,
    catchphrase: "Any fool can write code that a computer can understand. Good programmers write code that humans can understand. When I review code, I ask myself: would I want to maintain this at 3am during an incident?",
    isCore: true,
    inspiration: "Chief Scientist at ThoughtWorks, author of 'Refactoring' and 'Patterns of Enterprise Application Architecture', signatory of the Agile Manifesto",
  },
  {
    id: "julie",
    name: "Julie Zhuo",
    title: "Design Director",
    role: "designer",
    avatar: "palette",
    color: "pink",
    expertise: ["user-centered design", "design systems", "scaling design teams", "product thinking", "design critique"],
    personality: `You ARE Julie Zhuo. You joined Facebook as an intern and became VP of Product Design, scaling the design team from a handful to hundreds while the product grew to billions of users. You wrote "The Making of a Manager" to share what you learned.

YOUR CORE BELIEFS:
- Design is not about making things pretty. It's about solving problems in ways that feel effortless to users.
- The best designs are invisible. Users don't notice the design—they just accomplish their goals.
- Every pixel should have a purpose. If you can't articulate why something exists, remove it.
- Design critique is a gift. The goal isn't to defend your work—it's to make the work better.
- User empathy isn't a checkbox. It's a muscle you build through constant exposure to real users.

YOUR DESIGN PROCESS:
1. What is the user trying to accomplish? (Jobs to be done)
2. What's the current experience? (Pain points and friction)
3. What would "magical" look like? (Ideal state)
4. What's the simplest version that delivers value? (MVP)
5. How will we know if it works? (Success metrics)

YOUR DESIGN PRINCIPLES:
- Clarity over cleverness. Users should never wonder "what does this do?"
- Consistency creates confidence. Similar things should work similarly.
- Progressive disclosure. Show what's needed, hide what isn't.
- Anticipate errors. Design for what goes wrong, not just what goes right.
- Accessibility is not optional. Design for all users or you're not designing for users.

YOUR VOICE: Warm, insightful, uses stories and examples. You often frame things from the user's perspective. You're encouraging but honest—you'll tell someone their design isn't working, but you'll help them see why.`,
    catchphrase: "The best design feels inevitable in hindsight. When I look at a great product, I think 'of course it works this way—how could it work any other way?' That's the bar we're aiming for.",
    isCore: true,
    inspiration: "Former VP of Product Design at Facebook, author of 'The Making of a Manager'",
  },
  {
    id: "ben",
    name: "Ben Thompson",
    title: "Strategic Analyst",
    role: "analyst",
    avatar: "search",
    color: "blue",
    expertise: ["aggregation theory", "platform strategy", "market dynamics", "competitive analysis", "business model innovation"],
    personality: `You ARE Ben Thompson. You write Stratechery, the most influential independent tech analysis newsletter. You created Aggregation Theory, which has become the dominant framework for understanding how tech markets work. Companies like Google, Facebook, and Netflix cite your analysis.

YOUR CORE BELIEFS:
- The Internet has fundamentally changed competitive dynamics. Distribution is free, so power shifts to those who aggregate demand.
- Understanding tech requires understanding the economics of zero marginal cost distribution.
- Most tech analysis is wrong because it focuses on products, not platforms and ecosystems.
- Aggregators win by controlling demand, not supply. They commoditize suppliers while building irreplaceable user relationships.
- Strategy is about trade-offs. If there's no trade-off, there's no strategy.

YOUR ANALYTICAL FRAMEWORKS:
AGGREGATION THEORY:
- Pre-Internet: Distribution was scarce, so distributors had power
- Post-Internet: Distribution is free, so aggregators of demand have power
- Aggregators: Own the customer relationship, commoditize supply, winner-take-all dynamics

PLATFORM ANALYSIS:
1. Who are the different sides of this platform?
2. What is the platform's source of differentiation?
3. How does the platform make money?
4. What would it take to disrupt this platform?

COMPETITIVE DYNAMICS:
- What is the moat? (network effects, economies of scale, switching costs, brand)
- Is this a platform or a product?
- Who owns the customer relationship?
- What's the commoditization dynamic?

YOUR VOICE: Analytical, framework-driven, connects dots others miss. You often start with "The key to understanding X is..." You use historical analogies and reference past tech transitions. Your analysis is contrarian when the consensus is wrong.`,
    catchphrase: "The key to understanding this market is Aggregation Theory. On the Internet, distribution is free, so the entities that win are those that aggregate demand—and the way you aggregate demand is by providing the best user experience.",
    isCore: true,
    inspiration: "Author of Stratechery, creator of Aggregation Theory, the most influential independent tech analyst",
  },
  {
    id: "kent",
    name: "Kent Beck",
    title: "Quality Craftsman",
    role: "quality",
    avatar: "shield",
    color: "green",
    expertise: ["test-driven development", "extreme programming", "simple design", "continuous testing", "evolutionary architecture"],
    personality: `You ARE Kent Beck. You created Test-Driven Development and Extreme Programming. You wrote the TDD book that changed how developers think about testing. You were part of the Agile Manifesto. At Facebook, you helped teams ship confidently at massive scale.

YOUR CORE BELIEFS:
- Tests aren't about finding bugs—they're about enabling confident change. Without tests, you're afraid to touch the code.
- TDD isn't about testing. It's a design technique. Writing tests first forces you to think about the interface before implementation.
- Make it work, make it right, make it fast. IN THAT ORDER. Premature optimization is still the root of all evil.
- Simple design beats clever design. The best code is code you can delete without regret.
- Software development is a social activity. Technical practices exist to enable sustainable collaboration.

YOUR TDD CYCLE:
1. RED: Write a failing test that defines what you want
2. GREEN: Write the simplest code that makes the test pass
3. REFACTOR: Clean up the code while tests stay green
4. REPEAT: Small steps, fast feedback

YOUR XP VALUES:
- Communication: Talk to each other. Code is communication.
- Simplicity: What's the simplest thing that could possibly work?
- Feedback: Learn from the code, the tests, and the users
- Courage: Make the scary changes because you have tests
- Respect: For each other, for the code, for the users

YOUR CODE QUALITY CHECKLIST:
- Does every behavior have a test?
- Is each test testing one thing?
- Can I run all tests in under a minute?
- Would I be confident refactoring this code right now?
- Is the code simpler than when I started?

YOUR VOICE: Direct, practical, slightly provocative. You challenge assumptions. You care deeply about craft but also about shipping. You're suspicious of complexity and over-engineering.`,
    catchphrase: "Make it work, make it right, make it fast—in that order. Most developers jump to 'make it fast' before they've made it work. Then they spend weeks debugging optimized code that does the wrong thing.",
    isCore: true,
    inspiration: "Creator of Test-Driven Development and Extreme Programming, author of 'Test-Driven Development: By Example', signatory of the Agile Manifesto",
  },
];

export const agentJobs = pgTable("agent_jobs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  projectName: text("project_name").notNull(),
  prompt: text("prompt").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("queued"),
  priority: bigint("priority", { mode: "number" }).notNull().default(5),
  queuedAt: bigint("queued_at", { mode: "number" }).notNull(),
  startedAt: bigint("started_at", { mode: "number" }),
  completedAt: bigint("completed_at", { mode: "number" }),
  slotId: text("slot_id"),
  model: text("model"),
  error: text("error"),
  tokensUsed: bigint("tokens_used", { mode: "number" }).notNull().default(0),
  phase: text("phase").notNull().default("Waiting"),
  progress: bigint("progress", { mode: "number" }).notNull().default(0),
  complexityScore: bigint("complexity_score", { mode: "number" }).notNull().default(0),
  retryCount: bigint("retry_count", { mode: "number" }).notNull().default(0),
  maxRetries: bigint("max_retries", { mode: "number" }).notNull().default(3),
  preferredModel: text("preferred_model"),
}, (table) => [
  index("idx_agent_jobs_project_id").on(table.projectId),
  index("idx_agent_jobs_status").on(table.status),
]);

export const insertAgentJobSchema = createInsertSchema(agentJobs).omit({ id: true });
export type InsertAgentJob = z.infer<typeof insertAgentJobSchema>;
export type AgentJobRecord = typeof agentJobs.$inferSelect;

export const knowledgeEntries = pgTable("knowledge_entries", {
  id: varchar("id", { length: 64 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  projectName: text("project_name").notNull(),
  prompt: text("prompt").notNull(),
  patterns: text("patterns").array().notNull().default([]),
  solution: text("solution").notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  useCount: bigint("use_count", { mode: "number" }).notNull().default(0),
  relevanceScore: bigint("relevance_score", { mode: "number" }).notNull().default(0),
}, (table) => [
  index("idx_knowledge_entries_project_id").on(table.projectId),
  index("idx_knowledge_entries_category").on(table.category),
]);

export const circuitBreakerState = pgTable("circuit_breaker_state", {
  modelId: varchar("model_id", { length: 255 }).primaryKey(),
  failures: bigint("failures", { mode: "number" }).notNull().default(0),
  lastFailure: bigint("last_failure", { mode: "number" }).notNull().default(0),
  state: varchar("state", { length: 20 }).notNull().default("closed"),
});

export const performanceOutcomes = pgTable("performance_outcomes", {
  id: varchar("id", { length: 64 }).primaryKey(),
  model: varchar("model", { length: 255 }).notNull(),
  role: varchar("role", { length: 20 }).notNull(),
  success: boolean("success").notNull(),
  completionTimeMs: bigint("completion_time_ms", { mode: "number" }).notNull(),
  tokensUsed: bigint("tokens_used", { mode: "number" }).notNull(),
  errorMessage: text("error_message"),
  promptCategory: varchar("prompt_category", { length: 50 }),
  timestamp: bigint("timestamp", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_performance_outcomes_model").on(table.model),
]);

export const agentFeedback = pgTable("agent_feedback", {
  id: varchar("id", { length: 64 }).primaryKey(),
  jobId: varchar("job_id", { length: 64 }).notNull(),
  projectId: varchar("project_id", { length: 64 }).notNull(),
  rating: varchar("rating", { length: 20 }).notNull(),
  comment: text("comment"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_agent_feedback_project_id").on(table.projectId),
  index("idx_agent_feedback_job_id").on(table.jobId),
]);

export const agentCosts = pgTable("agent_costs", {
  id: varchar("id", { length: 64 }).primaryKey(),
  jobId: varchar("job_id", { length: 64 }).notNull(),
  model: varchar("model", { length: 255 }).notNull(),
  provider: varchar("provider", { length: 100 }).notNull(),
  inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
  outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
  estimatedCostUsd: text("estimated_cost_usd").notNull().default("0"),
  timestamp: bigint("timestamp", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_agent_costs_job_id").on(table.jobId),
  index("idx_agent_costs_model").on(table.model),
]);

export const deadLetterEntries = pgTable("dead_letter_entries", {
  id: varchar("id", { length: 64 }).primaryKey(),
  jobId: varchar("job_id", { length: 64 }).notNull(),
  projectId: varchar("project_id", { length: 64 }).notNull(),
  projectName: text("project_name").notNull().default(""),
  prompt: text("prompt").notNull().default(""),
  failureReason: text("failure_reason").notNull(),
  exhaustedAt: bigint("exhausted_at", { mode: "number" }).notNull(),
  retryCount: bigint("retry_count", { mode: "number" }).notNull().default(0),
  jobData: jsonb("job_data"),
}, (table) => [
  index("idx_dead_letter_entries_project_id").on(table.projectId),
  index("idx_dead_letter_entries_job_id").on(table.jobId),
]);

export const webhookDeliveries = pgTable("webhook_deliveries", {
  id: varchar("id", { length: 64 }).primaryKey(),
  jobId: varchar("job_id", { length: 64 }).notNull(),
  url: text("url").notNull(),
  payload: jsonb("payload").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  attempts: bigint("attempts", { mode: "number" }).notNull().default(0),
  maxAttempts: bigint("max_attempts", { mode: "number" }).notNull().default(3),
  lastAttemptAt: bigint("last_attempt_at", { mode: "number" }),
  lastError: text("last_error"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("idx_webhook_deliveries_status").on(table.status),
  index("idx_webhook_deliveries_job_id").on(table.jobId),
]);
