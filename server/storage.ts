import { db } from "./db";
import { logger } from "./lib/logger";
import { projects, projectVersions, promptTemplates, designPresets, componentEntries, shareTokens, importJobs, codeReviews, businessHubs, businessHubActivities, businessHubDeliverables, businessHubGoals, knowledgeBases, kbResearchEntries, autofixHistory, learnedErrorPatterns, projectTasks, projectSnapshots, securityFindings, projectTemplates } from "@shared/schema";
import type { Project, Message, InsertProject, DataModel, GeneratedFile, ValidationResult, ProjectVersion, Plan, PromptTemplate, DesignPreset, ComponentEntry, ShareToken, ImportJob, CodeReview, ReviewFinding, BusinessHub, InsertBusinessHub, HubActivity, InsertHubActivity, HubDeliverable, InsertHubDeliverable, HubGoal, InsertHubGoal, KnowledgeBase, InsertKnowledgeBase, KBResearchEntry, InsertKBResearchEntry, AutofixHistoryEntry, InsertAutofixHistoryEntry, ProjectTask, InsertProjectTask, ProjectSnapshot, FileDiff, SnapshotTrigger, SecurityFinding, InsertSecurityFinding, ProjectTemplate, InsertProjectTemplate } from "@shared/schema";
import { eq, desc, sql, and, isNull, gt, lt } from "drizzle-orm";
import { randomUUID, randomBytes } from "crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { rekeyStarterCopy } from "./services/starter-copy.service";
import { getOwnerScope, getCreatingOwnerId, canAccessOwner } from "./lib/public-demo";

export type ProjectSummary = Pick<Project, "id" | "name" | "description" | "createdAt" | "updatedAt"> & {
  messageCount: number;
  fileCount: number;
  hasCode: boolean;
};

export interface IStorage {
  withProjectTransaction<T>(projectId: string, work: (store: IStorage) => Promise<T>): Promise<T>;
  getProjects(): Promise<Project[]>;
  getProjectSummaries(): Promise<ProjectSummary[]>;
  getProject(id: string): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: string, updates: Partial<Project>): Promise<Project | undefined>;
  deleteProject(id: string): Promise<boolean>;
  addMessage(projectId: string, message: Omit<Message, "id" | "timestamp">): Promise<Message | undefined>;
  getProjectVersions(projectId: string): Promise<ProjectVersion[]>;
  createVersion(projectId: string, name: string, description?: string, isAutoSave?: boolean): Promise<ProjectVersion | undefined>;
  restoreVersion(projectId: string, versionId: string): Promise<Project | undefined>;
  deleteVersion(projectId: string, versionId: string): Promise<boolean>;

  getPromptTemplates(category?: string): Promise<PromptTemplate[]>;
  getPromptTemplate(id: string): Promise<PromptTemplate | undefined>;
  incrementTemplateUsage(id: string): Promise<void>;

  getDesignPresets(category?: string): Promise<DesignPreset[]>;
  getDesignPreset(id: string): Promise<DesignPreset | undefined>;

  getComponentEntries(category?: string): Promise<ComponentEntry[]>;
  getComponentEntry(id: string): Promise<ComponentEntry | undefined>;
  incrementComponentUsage(id: string): Promise<void>;

  createShareToken(projectId: string, expiresInMs?: number): Promise<ShareToken>;
  getShareTokenByToken(token: string): Promise<ShareToken | undefined>;
  getShareTokensForProject(projectId: string): Promise<ShareToken[]>;
  revokeShareToken(id: string): Promise<boolean>;

  forkProject(sourceId: string, name: string): Promise<Project | undefined>;

  createImportJob(sourceUrl: string): Promise<ImportJob>;
  getImportJob(id: string): Promise<ImportJob | undefined>;
  updateImportJob(id: string, updates: Partial<ImportJob>): Promise<ImportJob | undefined>;

  createCodeReview(projectId: string, provider: string, model: string): Promise<CodeReview>;
  getCodeReview(id: string): Promise<CodeReview | undefined>;
  getCodeReviewsForProject(projectId: string): Promise<CodeReview[]>;
  updateCodeReview(id: string, updates: Partial<CodeReview>): Promise<CodeReview | undefined>;

  getBusinessHub(projectId: string): Promise<BusinessHub | undefined>;
  createBusinessHub(data: InsertBusinessHub): Promise<BusinessHub>;
  updateBusinessHub(id: string, updates: Partial<BusinessHub>): Promise<BusinessHub | undefined>;
  getHubActivities(hubId: string, limit?: number, offset?: number): Promise<HubActivity[]>;
  createHubActivity(data: InsertHubActivity): Promise<HubActivity>;
  getHubDeliverables(hubId: string, type?: string, limit?: number, offset?: number): Promise<HubDeliverable[]>;
  createHubDeliverable(data: InsertHubDeliverable): Promise<HubDeliverable>;
  /** When hubId is given, only a deliverable belonging to that hub is updated. */
  updateHubDeliverable(id: string, updates: Partial<HubDeliverable>, hubId?: string): Promise<HubDeliverable | undefined>;

  getHubGoals(hubId: string): Promise<HubGoal[]>;
  createHubGoal(data: InsertHubGoal): Promise<HubGoal>;
  updateHubGoal(id: string, updates: Partial<HubGoal>): Promise<HubGoal | undefined>;
  deleteHubGoal(id: string): Promise<boolean>;

  getKnowledgeBase(projectId: string): Promise<KnowledgeBase | undefined>;
  createKnowledgeBase(data: InsertKnowledgeBase): Promise<KnowledgeBase>;
  updateKnowledgeBase(id: string, updates: Partial<KnowledgeBase>): Promise<KnowledgeBase | undefined>;
  getKnowledgeEntries(knowledgeBaseId: string, options?: { category?: string; limit?: number; offset?: number }): Promise<KBResearchEntry[]>;
  createKnowledgeEntry(data: InsertKBResearchEntry): Promise<KBResearchEntry>;
  /** When projectId is given, only an entry belonging to that project is deleted. */
  deleteKnowledgeEntry(id: string, projectId?: string): Promise<boolean>;
  searchKnowledgeEntries(projectId: string, query: string, limit?: number): Promise<KBResearchEntry[]>;
  getKnowledgeEntryCount(knowledgeBaseId: string): Promise<number>;

  createAutofixHistoryEntry(data: InsertAutofixHistoryEntry): Promise<AutofixHistoryEntry>;
  getAutofixHistory(options?: { projectId?: string; limit?: number; offset?: number; since?: number; until?: number }): Promise<AutofixHistoryEntry[]>;
  deleteAutofixHistoryBefore(cutoffTimestamp: number): Promise<number>;

  getLearnedErrorPatterns(): Promise<Array<typeof learnedErrorPatterns.$inferSelect>>;
  upsertLearnedErrorPattern(data: typeof learnedErrorPatterns.$inferInsert): Promise<typeof learnedErrorPatterns.$inferSelect>;
  deleteLearnedErrorPattern(id: string): Promise<boolean>;

  getProjectTasks(projectId: string): Promise<ProjectTask[]>;
  getProjectTask(id: string): Promise<ProjectTask | undefined>;
  createProjectTask(data: InsertProjectTask): Promise<ProjectTask>;
  updateProjectTask(id: string, updates: Partial<InsertProjectTask>): Promise<ProjectTask | undefined>;
  deleteProjectTask(id: string): Promise<boolean>;

  getProjectSnapshots(projectId: string, limit?: number, offset?: number): Promise<ProjectSnapshot[]>;
  getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined>;
  createProjectSnapshot(data: { projectId: string; label: string; trigger: SnapshotTrigger; fileDiff: FileDiff }): Promise<ProjectSnapshot>;
  deleteProjectSnapshot(id: string): Promise<boolean>;
  deleteProjectSnapshotsBefore(projectId: string, cutoffTimestamp: number): Promise<number>;

  getProjectTemplates(category?: string): Promise<ProjectTemplate[]>;
  getProjectTemplate(id: string): Promise<ProjectTemplate | undefined>;
  createProjectTemplate(data: InsertProjectTemplate): Promise<ProjectTemplate>;
  updateProjectTemplate(id: string, updates: Partial<InsertProjectTemplate>): Promise<ProjectTemplate | undefined>;
  deleteProjectTemplate(id: string): Promise<boolean>;
  incrementProjectTemplateUsage(id: string): Promise<void>;
  createProjectFromTemplate(templateId: string, name: string): Promise<Project | undefined>;

  getSecurityFindings(projectId: string): Promise<SecurityFinding[]>;
  createSecurityFinding(data: InsertSecurityFinding): Promise<SecurityFinding>;
  dismissSecurityFinding(projectId: string, findingId: string): Promise<SecurityFinding | undefined>;
  clearUndismissedSecurityFindings(projectId: string): Promise<number>;
  getSecurityFindingFingerprints(projectId: string): Promise<Map<string, boolean>>;
}

function dbToProject(row: typeof projects.$inferSelect): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    messages: (row.messages as Message[]) ?? [],
    generatedCode: row.generatedCode ?? undefined,
    generatedFiles: (row.generatedFiles as GeneratedFile[]) ?? undefined,
    dataModel: (row.dataModel as DataModel) ?? undefined,
    lastPrompt: row.lastPrompt ?? undefined,
    validation: (row.validation as ValidationResult) ?? undefined,
    plan: (row.plan as Plan) ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class MemoryStorage implements IStorage {
  private transactionContext = new AsyncLocalStorage<string>();
  private projectLocks = new Map<string, Promise<void>>();

  async withProjectTransaction<T>(projectId: string, work: (store: IStorage) => Promise<T>): Promise<T> {
    if (this.transactionContext.getStore() === projectId) return work(this);
    const previous = this.projectLocks.get(projectId) ?? Promise.resolve();
    let release!: () => void;
    const lock = new Promise<void>(resolve => { release = resolve; });
    this.projectLocks.set(projectId, lock);
    await previous;
    const project = structuredClone(this.projects.get(projectId));
    const snapshots = structuredClone([...this.memSnapshots.values()].filter(s => s.projectId === projectId));
    const versions = structuredClone([...this.versions.values()].filter(v => v.projectId === projectId));
    try {
      return await this.transactionContext.run(projectId, () => work(this));
    } catch (error) {
      if (project) this.projects.set(projectId, project);
      else this.projects.delete(projectId);
      for (const [id, s] of this.memSnapshots) if (s.projectId === projectId) this.memSnapshots.delete(id);
      for (const s of snapshots) this.memSnapshots.set(s.id, s);
      for (const [id, v] of this.versions) if (v.projectId === projectId) this.versions.delete(id);
      for (const v of versions) this.versions.set(v.id, v);
      throw error;
    } finally {
      release();
      if (this.projectLocks.get(projectId) === lock) this.projectLocks.delete(projectId);
    }
  }
  private projects: Map<string, Project> = new Map();
  private versions: Map<string, ProjectVersion> = new Map();
  private projectOwners: Map<string, string> = new Map();

  private visibleProjects(): Project[] {
    return Array.from(this.projects.values()).filter(p => canAccessOwner(this.projectOwners.get(p.id)));
  }

  async getProjects(): Promise<Project[]> {
    return structuredClone(this.visibleProjects().sort((a, b) => b.updatedAt - a.updatedAt));
  }

  async getProjectSummaries(): Promise<ProjectSummary[]> {
    return this.visibleProjects()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(p => ({
        id: p.id,
        name: p.name,
        description: p.description,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        messageCount: p.messages?.length ?? 0,
        fileCount: p.generatedFiles?.length ?? 0,
        hasCode: !!p.generatedCode,
      }));
  }

  async getProject(id: string): Promise<Project | undefined> {
    if (!canAccessOwner(this.projectOwners.get(id))) return undefined;
    return structuredClone(this.projects.get(id));
  }

  async createProject(insertProject: InsertProject): Promise<Project> {
    const id = randomUUID();
    const now = Date.now();
    const project: Project = {
      id,
      name: insertProject.name,
      description: insertProject.description,
      messages: insertProject.messages ?? [],
      generatedCode: insertProject.generatedCode,
      generatedFiles: insertProject.generatedFiles ?? [],
      dataModel: insertProject.dataModel,
      createdAt: now,
      updatedAt: now,
    };
    this.projects.set(id, structuredClone(project));
    this.projectOwners.set(id, getCreatingOwnerId());
    return structuredClone(project);
  }

  async updateProject(id: string, updates: Partial<Project>): Promise<Project | undefined> {
    if (this.transactionContext.getStore() !== id) return this.withProjectTransaction(id, s => s.updateProject(id, updates));
    const existing = this.projects.get(id);
    if (!existing || !canAccessOwner(this.projectOwners.get(id))) return undefined;
    const updated = { ...existing, ...structuredClone(updates), updatedAt: Date.now() };
    this.projects.set(id, updated);
    return structuredClone(updated);
  }

  async deleteProject(id: string): Promise<boolean> {
    if (this.transactionContext.getStore() !== id) return this.withProjectTransaction(id, s => s.deleteProject(id));
    if (!canAccessOwner(this.projectOwners.get(id))) return false;
    this.projectOwners.delete(id);
    return this.projects.delete(id);
  }

  async addMessage(projectId: string, message: Omit<Message, "id" | "timestamp">): Promise<Message | undefined> {
    if (this.transactionContext.getStore() !== projectId) return this.withProjectTransaction(projectId, s => s.addMessage(projectId, message));
    const project = this.projects.get(projectId);
    if (!project || !canAccessOwner(this.projectOwners.get(projectId))) return undefined;
    const newMessage: Message = { ...structuredClone(message), id: randomUUID(), timestamp: Date.now() };
    project.messages = [...project.messages, newMessage];
    project.updatedAt = Date.now();
    return structuredClone(newMessage);
  }

  async getProjectVersions(projectId: string): Promise<ProjectVersion[]> {
    return structuredClone(Array.from(this.versions.values())
      .filter(v => v.projectId === projectId)
      .sort((a, b) => b.version - a.version));
  }

  async createVersion(projectId: string, name: string, description?: string, isAutoSave = false): Promise<ProjectVersion | undefined> {
    if (this.transactionContext.getStore() !== projectId) return this.withProjectTransaction(projectId, s => s.createVersion(projectId, name, description, isAutoSave));
    const project = this.projects.get(projectId);
    if (!project) return undefined;
    const versions = await this.getProjectVersions(projectId);
    const nextVersion = versions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
    const version: ProjectVersion = {
      id: randomUUID(),
      projectId,
      version: nextVersion,
      name,
      description,
      snapshot: {
        messages: structuredClone(project.messages),
        generatedCode: project.generatedCode,
        generatedFiles: structuredClone(project.generatedFiles),
        dataModel: structuredClone(project.dataModel),
        plan: structuredClone(project.plan),
      },
      createdAt: Date.now(),
      isAutoSave,
    };
    this.versions.set(version.id, version);
    return structuredClone(version);
  }

  async restoreVersion(projectId: string, versionId: string): Promise<Project | undefined> {
    if (this.transactionContext.getStore() !== projectId) return this.withProjectTransaction(projectId, s => s.restoreVersion(projectId, versionId));
    const version = this.versions.get(versionId);
    if (!version || version.projectId !== projectId) return undefined;
    const project = this.projects.get(projectId);
    if (!project) return undefined;
    const restored = {
      ...project,
      messages: structuredClone(version.snapshot.messages),
      generatedCode: version.snapshot.generatedCode,
      generatedFiles: structuredClone(version.snapshot.generatedFiles),
      dataModel: structuredClone(version.snapshot.dataModel),
      plan: structuredClone(version.snapshot.plan),
      updatedAt: Date.now(),
    };
    this.projects.set(projectId, restored);
    return structuredClone(restored);
  }

  async deleteVersion(projectId: string, versionId: string): Promise<boolean> {
    if (this.transactionContext.getStore() !== projectId) return this.withProjectTransaction(projectId, s => s.deleteVersion(projectId, versionId));
    if (this.versions.get(versionId)?.projectId !== projectId) return false;
    return this.versions.delete(versionId);
  }

  private memTemplates: Map<string, PromptTemplate> = new Map();
  private memDesignPresets: Map<string, DesignPreset> = new Map();
  private memComponents: Map<string, ComponentEntry> = new Map();
  private memShareTokens: Map<string, ShareToken> = new Map();
  private memImportJobs: Map<string, ImportJob> = new Map();

  async getPromptTemplates(category?: string): Promise<PromptTemplate[]> {
    const all = Array.from(this.memTemplates.values());
    return category ? all.filter(t => t.category === category) : all;
  }
  async getPromptTemplate(id: string): Promise<PromptTemplate | undefined> {
    return this.memTemplates.get(id);
  }
  async incrementTemplateUsage(id: string): Promise<void> {
    const t = this.memTemplates.get(id);
    if (t) this.memTemplates.set(id, { ...t, usageCount: t.usageCount + 1 });
  }
  async getDesignPresets(category?: string): Promise<DesignPreset[]> {
    const all = Array.from(this.memDesignPresets.values());
    return category ? all.filter(p => p.category === category) : all;
  }
  async getDesignPreset(id: string): Promise<DesignPreset | undefined> {
    return this.memDesignPresets.get(id);
  }
  async getComponentEntries(category?: string): Promise<ComponentEntry[]> {
    const all = Array.from(this.memComponents.values());
    return category ? all.filter(c => c.category === category) : all;
  }
  async getComponentEntry(id: string): Promise<ComponentEntry | undefined> {
    return this.memComponents.get(id);
  }
  async incrementComponentUsage(id: string): Promise<void> {
    const c = this.memComponents.get(id);
    if (c) this.memComponents.set(id, { ...c, usageCount: c.usageCount + 1 });
  }
  async createShareToken(projectId: string, expiresInMs?: number): Promise<ShareToken> {
    const token: ShareToken = {
      id: randomUUID(),
      projectId,
      token: randomBytes(32).toString("hex"),
      accessLevel: "read",
      expiresAt: expiresInMs ? Date.now() + expiresInMs : null,
      createdAt: Date.now(),
      revokedAt: null,
    };
    this.memShareTokens.set(token.id, token);
    return token;
  }
  async getShareTokenByToken(token: string): Promise<ShareToken | undefined> {
    return Array.from(this.memShareTokens.values()).find(t => t.token === token && !t.revokedAt);
  }
  async getShareTokensForProject(projectId: string): Promise<ShareToken[]> {
    return Array.from(this.memShareTokens.values()).filter(t => t.projectId === projectId && !t.revokedAt);
  }
  async revokeShareToken(id: string): Promise<boolean> {
    const t = this.memShareTokens.get(id);
    if (!t) return false;
    this.memShareTokens.set(id, { ...t, revokedAt: Date.now() });
    return true;
  }
  async forkProject(sourceId: string, name: string): Promise<Project | undefined> {
    const source = this.projects.get(sourceId);
    if (!source || !canAccessOwner(this.projectOwners.get(sourceId))) return undefined;
    const copied = rekeyStarterCopy(source.generatedCode, source.generatedFiles);
    const forked: Project = {
      ...source,
      ...(copied ?? {}),
      id: randomUUID(),
      name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.projects.set(forked.id, forked);
    this.projectOwners.set(forked.id, getCreatingOwnerId());
    return forked;
  }
  async createImportJob(sourceUrl: string): Promise<ImportJob> {
    const job: ImportJob = {
      id: randomUUID(),
      sourceUrl,
      status: "pending",
      extractedData: null,
      generatedPrompt: null,
      errorMessage: null,
      createdAt: Date.now(),
      completedAt: null,
    };
    this.memImportJobs.set(job.id, job);
    return job;
  }
  async getImportJob(id: string): Promise<ImportJob | undefined> {
    return this.memImportJobs.get(id);
  }
  async updateImportJob(id: string, updates: Partial<ImportJob>): Promise<ImportJob | undefined> {
    const job = this.memImportJobs.get(id);
    if (!job) return undefined;
    const updated = { ...job, ...updates };
    this.memImportJobs.set(id, updated);
    return updated;
  }

  private memCodeReviews: Map<string, CodeReview> = new Map();
  async createCodeReview(projectId: string, provider: string, model: string): Promise<CodeReview> {
    const review: CodeReview = {
      id: randomUUID(),
      projectId,
      status: "pending",
      provider,
      model,
      findings: [],
      summary: null,
      score: null,
      codeSnippetReviewed: null,
      createdAt: Date.now(),
      completedAt: null,
      errorMessage: null,
    };
    this.memCodeReviews.set(review.id, review);
    return review;
  }
  async getCodeReview(id: string): Promise<CodeReview | undefined> {
    return this.memCodeReviews.get(id);
  }
  async getCodeReviewsForProject(projectId: string): Promise<CodeReview[]> {
    return Array.from(this.memCodeReviews.values())
      .filter(r => r.projectId === projectId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }
  async updateCodeReview(id: string, updates: Partial<CodeReview>): Promise<CodeReview | undefined> {
    const review = this.memCodeReviews.get(id);
    if (!review) return undefined;
    const updated = { ...review, ...updates };
    this.memCodeReviews.set(id, updated);
    return updated;
  }

  private memBusinessHubs = new Map<string, BusinessHub>();
  private memHubActivities = new Map<string, HubActivity>();
  private memHubDeliverables = new Map<string, HubDeliverable>();

  async getBusinessHub(projectId: string): Promise<BusinessHub | undefined> {
    return Array.from(this.memBusinessHubs.values()).find(h => h.projectId === projectId);
  }
  async createBusinessHub(data: InsertBusinessHub): Promise<BusinessHub> {
    const now = Date.now();
    const hub: BusinessHub = { id: randomUUID(), ...data, budget: data.budget ?? 0, budgetSpent: data.budgetSpent ?? 0, status: data.status ?? "idle", strategy: data.strategy ?? {}, config: data.config ?? {}, iteration: data.iteration ?? 0, createdAt: now, updatedAt: now };
    this.memBusinessHubs.set(hub.id, hub);
    return hub;
  }
  async updateBusinessHub(id: string, updates: Partial<BusinessHub>): Promise<BusinessHub | undefined> {
    const hub = this.memBusinessHubs.get(id);
    if (!hub) return undefined;
    const updated = { ...hub, ...updates, updatedAt: Date.now() };
    this.memBusinessHubs.set(id, updated);
    return updated;
  }
  async getHubActivities(hubId: string, limit?: number, offset?: number): Promise<HubActivity[]> {
    const all = Array.from(this.memHubActivities.values()).filter(a => a.hubId === hubId).sort((a, b) => b.createdAt - a.createdAt);
    const start = offset || 0;
    const effectiveLimit = limit || 500;
    return all.slice(start, start + effectiveLimit);
  }
  async createHubActivity(data: InsertHubActivity): Promise<HubActivity> {
    const activity: HubActivity = { id: randomUUID(), ...data, budgetAllocated: data.budgetAllocated ?? 0, budgetSpent: data.budgetSpent ?? 0, category: data.category ?? null, result: data.result ?? null, createdAt: Date.now() };
    this.memHubActivities.set(activity.id, activity);
    return activity;
  }
  async getHubDeliverables(hubId: string, type?: string, limit?: number, offset?: number): Promise<HubDeliverable[]> {
    let all = Array.from(this.memHubDeliverables.values()).filter(d => d.hubId === hubId);
    if (type) all = all.filter(d => d.type === type);
    const sorted = all.sort((a, b) => b.createdAt - a.createdAt);
    const start = offset || 0;
    const effectiveLimit = limit || 500;
    return sorted.slice(start, start + effectiveLimit);
  }
  async createHubDeliverable(data: InsertHubDeliverable): Promise<HubDeliverable> {
    const now = Date.now();
    const d: HubDeliverable = { id: randomUUID(), ...data, status: data.status ?? "draft", sources: data.sources ?? [], dataOrigin: data.dataOrigin ?? "ai-only", createdAt: now, updatedAt: now };
    this.memHubDeliverables.set(d.id, d);
    return d;
  }
  async updateHubDeliverable(id: string, updates: Partial<HubDeliverable>, hubId?: string): Promise<HubDeliverable | undefined> {
    const d = this.memHubDeliverables.get(id);
    if (!d || (hubId !== undefined && d.hubId !== hubId)) return undefined;
    const updated = { ...d, ...updates, updatedAt: Date.now() };
    this.memHubDeliverables.set(id, updated);
    return updated;
  }

  private memHubGoals = new Map<string, HubGoal>();

  async getHubGoals(hubId: string): Promise<HubGoal[]> {
    return Array.from(this.memHubGoals.values()).filter(g => g.hubId === hubId).sort((a, b) => a.createdAt - b.createdAt);
  }
  async createHubGoal(data: InsertHubGoal): Promise<HubGoal> {
    const now = Date.now();
    const g: HubGoal = { id: randomUUID(), ...data, status: data.status ?? "not_started", priority: data.priority ?? "medium", description: data.description ?? null, sourceDeliverableId: data.sourceDeliverableId ?? null, notes: data.notes ?? null, createdAt: now, updatedAt: now };
    this.memHubGoals.set(g.id, g);
    return g;
  }
  async updateHubGoal(id: string, updates: Partial<HubGoal>): Promise<HubGoal | undefined> {
    const g = this.memHubGoals.get(id);
    if (!g) return undefined;
    const updated = { ...g, ...updates, updatedAt: Date.now() };
    this.memHubGoals.set(id, updated);
    return updated;
  }
  async deleteHubGoal(id: string): Promise<boolean> {
    return this.memHubGoals.delete(id);
  }

  private memKnowledgeBases = new Map<string, KnowledgeBase>();
  private memKBEntries = new Map<string, KBResearchEntry>();

  async getKnowledgeBase(projectId: string): Promise<KnowledgeBase | undefined> {
    return Array.from(this.memKnowledgeBases.values()).find(kb => kb.projectId === projectId);
  }
  async createKnowledgeBase(data: InsertKnowledgeBase): Promise<KnowledgeBase> {
    const now = Date.now();
    const kb: KnowledgeBase = { id: randomUUID(), ...data, topicCount: data.topicCount ?? 0, entryCount: data.entryCount ?? 0, status: data.status ?? "idle", name: data.name ?? "Project Knowledge Base", description: data.description ?? null, lastResearchedAt: data.lastResearchedAt ?? null, createdAt: now, updatedAt: now };
    this.memKnowledgeBases.set(kb.id, kb);
    return kb;
  }
  async updateKnowledgeBase(id: string, updates: Partial<KnowledgeBase>): Promise<KnowledgeBase | undefined> {
    const kb = this.memKnowledgeBases.get(id);
    if (!kb) return undefined;
    const updated = { ...kb, ...updates, updatedAt: Date.now() };
    this.memKnowledgeBases.set(id, updated);
    return updated;
  }
  async getKnowledgeEntries(knowledgeBaseId: string, options?: { category?: string; limit?: number; offset?: number }): Promise<KBResearchEntry[]> {
    let entries = Array.from(this.memKBEntries.values()).filter(e => e.knowledgeBaseId === knowledgeBaseId);
    if (options?.category) entries = entries.filter(e => e.category === options.category);
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 100;
    return entries.slice(offset, offset + limit);
  }
  async createKnowledgeEntry(data: InsertKBResearchEntry): Promise<KBResearchEntry> {
    const entry: KBResearchEntry = { id: randomUUID(), ...data, summary: data.summary ?? null, sourceUrl: data.sourceUrl ?? null, sourceType: data.sourceType ?? "web", category: data.category ?? "general", tags: data.tags ?? [], relevanceScore: data.relevanceScore ?? 50, metadata: data.metadata ?? {}, createdAt: Date.now() };
    this.memKBEntries.set(entry.id, entry);
    return entry;
  }
  async deleteKnowledgeEntry(id: string, projectId?: string): Promise<boolean> {
    const entry = this.memKBEntries.get(id);
    if (!entry || (projectId !== undefined && entry.projectId !== projectId)) return false;
    return this.memKBEntries.delete(id);
  }
  async searchKnowledgeEntries(projectId: string, query: string, limit?: number): Promise<KBResearchEntry[]> {
    const q = query.toLowerCase();
    return Array.from(this.memKBEntries.values())
      .filter(e => e.projectId === projectId && (e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q) || (e.tags ?? []).some(t => t.toLowerCase().includes(q))))
      .slice(0, limit ?? 20);
  }
  async getKnowledgeEntryCount(knowledgeBaseId: string): Promise<number> {
    return Array.from(this.memKBEntries.values()).filter(e => e.knowledgeBaseId === knowledgeBaseId).length;
  }

  private memAutofixHistory: AutofixHistoryEntry[] = [];
  private memLearnedPatterns = new Map<string, typeof learnedErrorPatterns.$inferSelect>();

  async createAutofixHistoryEntry(data: InsertAutofixHistoryEntry): Promise<AutofixHistoryEntry> {
    const entry: AutofixHistoryEntry = {
      id: data.id ?? randomUUID(),
      sessionId: data.sessionId,
      projectId: data.projectId ?? null,
      filePath: data.filePath ?? null,
      modelUsed: data.modelUsed ?? null,
      errorsFound: data.errorsFound ?? 0,
      errorsFixed: data.errorsFixed ?? 0,
      attempts: data.attempts ?? 1,
      success: data.success ?? false,
      strategies: data.strategies ?? [],
      errorCategories: data.errorCategories ?? [],
      fixType: data.fixType ?? "local",
      durationMs: data.durationMs ?? null,
      source: data.source ?? "static",
      createdAt: data.createdAt,
    };
    this.memAutofixHistory.push(entry);
    return entry;
  }

  async getAutofixHistory(options?: { projectId?: string; limit?: number; offset?: number; since?: number; until?: number }): Promise<AutofixHistoryEntry[]> {
    let entries = [...this.memAutofixHistory];
    if (options?.projectId) entries = entries.filter(e => e.projectId === options.projectId);
    if (options?.since) entries = entries.filter(e => e.createdAt > options.since!);
    if (options?.until) entries = entries.filter(e => e.createdAt < options.until!);
    entries.sort((a, b) => b.createdAt - a.createdAt);
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 100;
    return entries.slice(offset, offset + limit);
  }

  async deleteAutofixHistoryBefore(cutoffTimestamp: number): Promise<number> {
    const before = this.memAutofixHistory.length;
    this.memAutofixHistory = this.memAutofixHistory.filter(e => e.createdAt >= cutoffTimestamp);
    return before - this.memAutofixHistory.length;
  }

  async getLearnedErrorPatterns(): Promise<Array<typeof learnedErrorPatterns.$inferSelect>> {
    return Array.from(this.memLearnedPatterns.values());
  }

  async upsertLearnedErrorPattern(data: typeof learnedErrorPatterns.$inferInsert): Promise<typeof learnedErrorPatterns.$inferSelect> {
    const now = Date.now();
    const existing = this.memLearnedPatterns.get(data.id);
    const entry = {
      id: data.id,
      patternName: data.patternName,
      regex: data.regex,
      category: data.category,
      frequency: data.frequency ?? existing?.frequency ?? 0,
      lastSeen: data.lastSeen,
      prevention: data.prevention,
      autoFix: data.autoFix ?? null,
      modelFamily: data.modelFamily ?? null,
      createdAt: existing?.createdAt ?? data.createdAt ?? now,
      updatedAt: data.updatedAt ?? now,
    };
    this.memLearnedPatterns.set(data.id, entry);
    return entry;
  }

  async deleteLearnedErrorPattern(id: string): Promise<boolean> {
    return this.memLearnedPatterns.delete(id);
  }

  private memProjectTasks = new Map<string, ProjectTask>();

  async getProjectTasks(projectId: string): Promise<ProjectTask[]> {
    return Array.from(this.memProjectTasks.values())
      .filter(t => t.projectId === projectId)
      .sort((a, b) => a.position - b.position);
  }

  async getProjectTask(id: string): Promise<ProjectTask | undefined> {
    return this.memProjectTasks.get(id);
  }

  async createProjectTask(data: InsertProjectTask): Promise<ProjectTask> {
    const now = Date.now();
    const task: ProjectTask = {
      id: randomUUID(),
      projectId: data.projectId,
      title: data.title,
      description: data.description ?? null,
      status: (data.status as ProjectTask["status"]) ?? "draft",
      aiInstructions: data.aiInstructions ?? null,
      position: data.position ?? 0,
      dependsOn: data.dependsOn ?? [],
      createdAt: now,
      updatedAt: now,
    };
    this.memProjectTasks.set(task.id, task);
    return task;
  }

  async updateProjectTask(id: string, updates: Partial<InsertProjectTask>): Promise<ProjectTask | undefined> {
    const existing = this.memProjectTasks.get(id);
    if (!existing) return undefined;
    const updated: ProjectTask = { ...existing, ...updates, updatedAt: Date.now() } as ProjectTask;
    this.memProjectTasks.set(id, updated);
    return updated;
  }

  async deleteProjectTask(id: string): Promise<boolean> {
    return this.memProjectTasks.delete(id);
  }

  private memSnapshots = new Map<string, ProjectSnapshot>();

  async getProjectSnapshots(projectId: string, limit = 50, offset = 0): Promise<ProjectSnapshot[]> {
    return structuredClone(Array.from(this.memSnapshots.values())
      .filter(s => s.projectId === projectId)
      .sort((a, b) => b.snapshotNumber - a.snapshotNumber)
      .slice(offset, offset + limit));
  }

  async getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined> {
    return structuredClone(this.memSnapshots.get(id));
  }

  async createProjectSnapshot(data: { projectId: string; label: string; trigger: SnapshotTrigger; fileDiff: FileDiff }): Promise<ProjectSnapshot> {
    if (this.transactionContext.getStore() !== data.projectId) return this.withProjectTransaction(data.projectId, s => s.createProjectSnapshot(data));
    const existing = Array.from(this.memSnapshots.values()).filter(s => s.projectId === data.projectId);
    if (!this.projects.has(data.projectId)) throw new Error("Project not found");
    const nextNumber = existing.reduce((max, s) => Math.max(max, s.snapshotNumber), 0) + 1;
    const snapshot: ProjectSnapshot = {
      id: randomUUID(),
      projectId: data.projectId,
      snapshotNumber: nextNumber,
      label: data.label,
      trigger: data.trigger,
      fileDiff: structuredClone(data.fileDiff),
      createdAt: Date.now(),
    };
    this.memSnapshots.set(snapshot.id, snapshot);
    return structuredClone(snapshot);
  }

  async deleteProjectSnapshot(id: string): Promise<boolean> {
    const snapshot = this.memSnapshots.get(id);
    if (!snapshot) return false;
    if (this.transactionContext.getStore() !== snapshot.projectId) return this.withProjectTransaction(snapshot.projectId, s => s.deleteProjectSnapshot(id));
    return this.memSnapshots.delete(id);
  }

  async deleteProjectSnapshotsBefore(projectId: string, cutoffTimestamp: number): Promise<number> {
    if (this.transactionContext.getStore() !== projectId) return this.withProjectTransaction(projectId, s => s.deleteProjectSnapshotsBefore(projectId, cutoffTimestamp));
    let count = 0;
    for (const [id, s] of this.memSnapshots) {
      if (s.projectId === projectId && s.createdAt < cutoffTimestamp) {
        this.memSnapshots.delete(id);
        count++;
      }
    }
    return count;
  }

  private memSecurityFindings: Map<string, SecurityFinding> = new Map();

  async getSecurityFindings(projectId: string): Promise<SecurityFinding[]> {
    return Array.from(this.memSecurityFindings.values())
      .filter(f => f.projectId === projectId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async createSecurityFinding(data: InsertSecurityFinding): Promise<SecurityFinding> {
    const id = randomUUID();
    const finding: SecurityFinding = {
      id,
      projectId: data.projectId,
      ruleId: data.ruleId,
      severity: data.severity as SecurityFinding["severity"],
      category: data.category as SecurityFinding["category"],
      title: data.title,
      description: data.description,
      filePath: data.filePath || null,
      line: data.line || null,
      snippet: data.snippet || null,
      suggestedFix: data.suggestedFix || null,
      dismissed: data.dismissed ?? false,
      dismissedAt: null,
      createdAt: Date.now(),
    };
    this.memSecurityFindings.set(id, finding);
    return finding;
  }

  async dismissSecurityFinding(projectId: string, findingId: string): Promise<SecurityFinding | undefined> {
    const finding = this.memSecurityFindings.get(findingId);
    if (!finding || finding.projectId !== projectId) return undefined;
    finding.dismissed = true;
    finding.dismissedAt = Date.now();
    return finding;
  }

  async clearUndismissedSecurityFindings(projectId: string): Promise<number> {
    let count = 0;
    for (const [id, f] of this.memSecurityFindings) {
      if (f.projectId === projectId && !f.dismissed) {
        this.memSecurityFindings.delete(id);
        count++;
      }
    }
    return count;
  }

  async getSecurityFindingFingerprints(projectId: string): Promise<Map<string, boolean>> {
    const map = new Map<string, boolean>();
    for (const f of this.memSecurityFindings.values()) {
      if (f.projectId === projectId) {
        const fp = `${f.ruleId}::${f.filePath || ""}::${f.line || 0}`;
        map.set(fp, f.dismissed);
      }
    }
    return map;
  }

  private memProjectTemplates = new Map<string, ProjectTemplate>();

  async getProjectTemplates(category?: string): Promise<ProjectTemplate[]> {
    const all = Array.from(this.memProjectTemplates.values());
    return category ? all.filter(t => t.category === category) : all;
  }
  async getProjectTemplate(id: string): Promise<ProjectTemplate | undefined> {
    return this.memProjectTemplates.get(id);
  }
  async createProjectTemplate(data: InsertProjectTemplate): Promise<ProjectTemplate> {
    const id = randomUUID();
    const now = Date.now();
    const tpl: ProjectTemplate = {
      id,
      name: data.name,
      description: data.description,
      category: data.category,
      coverImage: data.coverImage ?? null,
      sourceProjectId: data.sourceProjectId ?? null,
      generatedCode: data.generatedCode ?? null,
      generatedFiles: data.generatedFiles ?? [],
      dataModel: data.dataModel ?? null,
      tags: data.tags ?? [],
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.memProjectTemplates.set(id, tpl);
    return tpl;
  }
  async updateProjectTemplate(id: string, updates: Partial<InsertProjectTemplate>): Promise<ProjectTemplate | undefined> {
    const existing = this.memProjectTemplates.get(id);
    if (!existing) return undefined;
    const updated = { ...existing, ...updates, updatedAt: Date.now() } as ProjectTemplate;
    this.memProjectTemplates.set(id, updated);
    return updated;
  }
  async deleteProjectTemplate(id: string): Promise<boolean> {
    return this.memProjectTemplates.delete(id);
  }
  async incrementProjectTemplateUsage(id: string): Promise<void> {
    const t = this.memProjectTemplates.get(id);
    if (t) this.memProjectTemplates.set(id, { ...t, usageCount: (t.usageCount ?? 0) + 1 });
  }
  async createProjectFromTemplate(templateId: string, name: string): Promise<Project | undefined> {
    const tpl = this.memProjectTemplates.get(templateId);
    if (!tpl) return undefined;
    const copied = rekeyStarterCopy(tpl.generatedCode, (tpl.generatedFiles as GeneratedFile[]) ?? []);
    const project = await this.createProject({
      name,
      description: tpl.description,
      messages: [],
      generatedCode: copied?.generatedCode ?? tpl.generatedCode ?? undefined,
      generatedFiles: copied?.generatedFiles ?? (tpl.generatedFiles as GeneratedFile[]) ?? [],
      dataModel: (tpl.dataModel as DataModel) ?? undefined,
    });
    await this.incrementProjectTemplateUsage(templateId);
    return project;
  }
}

export class DatabaseStorage implements IStorage {
  constructor(private connection = db, private lockedProjectId?: string) {}

  async withProjectTransaction<T>(projectId: string, work: (store: IStorage) => Promise<T>): Promise<T> {
    if (this.lockedProjectId === projectId) return work(this);
    return this.connection!.transaction(async tx => {
      // All project writes contend on this row, including ordinary UPDATE/DELETE.
      await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for("update");
      return work(new DatabaseStorage(tx as unknown as NonNullable<typeof db>, projectId));
    });
  }
  async getProjects(): Promise<Project[]> {
    const db = this.connection;
    const scope = getOwnerScope();
    const rows = await db!.select().from(projects)
      .where(scope === undefined ? undefined : eq(projects.ownerId, scope))
      .orderBy(projects.updatedAt);
    return rows.map(dbToProject).reverse();
  }

  async getProjectSummaries(): Promise<ProjectSummary[]> {
    const rows = await db!.select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
      messageCount: sql<number>`coalesce(jsonb_array_length(${projects.messages}), 0)`,
      fileCount: sql<number>`coalesce(jsonb_array_length(${projects.generatedFiles}), 0)`,
      hasCode: sql<boolean>`${projects.generatedCode} is not null`,
    }).from(projects)
      .where(getOwnerScope() === undefined ? undefined : eq(projects.ownerId, getOwnerScope()!))
      .orderBy(projects.updatedAt);

    return rows.reverse().map(row => ({
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messageCount: row.messageCount ?? 0,
      fileCount: row.fileCount ?? 0,
      hasCode: !!row.hasCode,
    }));
  }

  async getProject(id: string): Promise<Project | undefined> {
    const db = this.connection;
    const scope = getOwnerScope();
    const [row] = await db!.select().from(projects)
      .where(scope === undefined ? eq(projects.id, id) : and(eq(projects.id, id), eq(projects.ownerId, scope)));
    return row ? dbToProject(row) : undefined;
  }

  async createProject(insertProject: InsertProject): Promise<Project> {
    const db = this.connection;
    const id = randomUUID();
    const now = Date.now();
    
    const [row] = await db!.insert(projects).values({
      id,
      name: insertProject.name,
      description: insertProject.description ?? null,
      messages: insertProject.messages ?? [],
      generatedCode: insertProject.generatedCode ?? null,
      generatedFiles: insertProject.generatedFiles ?? [],
      dataModel: insertProject.dataModel ?? null,
      createdAt: now,
      updatedAt: now,
      ownerId: getCreatingOwnerId(),
    }).returning();
    
    return dbToProject(row);
  }

  async updateProject(id: string, updates: Partial<Project>): Promise<Project | undefined> {
    if (this.lockedProjectId !== id) return this.withProjectTransaction(id, s => s.updateProject(id, updates));
    const db = this.connection;
    const existing = await this.getProject(id);
    if (!existing) return undefined;
    
    const updateData: Partial<typeof projects.$inferInsert> = {
      updatedAt: Date.now(),
    };
    
    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.messages !== undefined) updateData.messages = updates.messages;
    if (updates.generatedCode !== undefined) updateData.generatedCode = updates.generatedCode;
    if (updates.generatedFiles !== undefined) updateData.generatedFiles = updates.generatedFiles;
    if (updates.dataModel !== undefined) updateData.dataModel = updates.dataModel;
    if (updates.lastPrompt !== undefined) updateData.lastPrompt = updates.lastPrompt;
    if (updates.validation !== undefined) updateData.validation = updates.validation;
    if ("generatedCode" in updates) updateData.generatedCode = updates.generatedCode ?? null;
    if ("generatedFiles" in updates) updateData.generatedFiles = updates.generatedFiles ?? null;
    if ("dataModel" in updates) updateData.dataModel = updates.dataModel ?? null;
    if ("plan" in updates) updateData.plan = updates.plan ?? null;
    
    const [row] = await db!.update(projects)
      .set(updateData)
      .where(eq(projects.id, id))
      .returning();
    
    return row ? dbToProject(row) : undefined;
  }

  async deleteProject(id: string): Promise<boolean> {
    const db = this.connection;
    const scope = getOwnerScope();
    const result = await db!.delete(projects)
      .where(scope === undefined ? eq(projects.id, id) : and(eq(projects.id, id), eq(projects.ownerId, scope)))
      .returning();
    return result.length > 0;
  }

  async addMessage(projectId: string, message: Omit<Message, "id" | "timestamp">): Promise<Message | undefined> {
    if (this.lockedProjectId !== projectId) return this.withProjectTransaction(projectId, s => s.addMessage(projectId, message));
    const db = this.connection;
    const project = await this.getProject(projectId);
    if (!project) return undefined;
    
    const newMessage: Message = {
      ...message,
      id: randomUUID(),
      timestamp: Date.now(),
    };
    
    const updatedMessages = [...project.messages, newMessage];
    
    await db!.update(projects)
      .set({ 
        messages: updatedMessages,
        updatedAt: Date.now(),
      })
      .where(eq(projects.id, projectId));
    
    return newMessage;
  }

  async getProjectVersions(projectId: string): Promise<ProjectVersion[]> {
    const db = this.connection;
    const rows = await db!.select()
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectId))
      .orderBy(desc(projectVersions.version));
    
    return rows.map(row => ({
      id: row.id,
      projectId: row.projectId,
      version: row.version,
      name: row.name,
      description: row.description ?? undefined,
      snapshot: row.snapshot as ProjectVersion["snapshot"],
      createdAt: row.createdAt,
      isAutoSave: row.isAutoSave === "true",
    }));
  }

  async createVersion(projectId: string, name: string, description?: string, isAutoSave = false): Promise<ProjectVersion | undefined> {
    if (this.lockedProjectId !== projectId) return this.withProjectTransaction(projectId, s => s.createVersion(projectId, name, description, isAutoSave));
    const db = this.connection;
    const project = await this.getProject(projectId);
    if (!project) return undefined;

    const [maximum] = await db!.select({ value: sql<number>`coalesce(max(${projectVersions.version}), 0)` })
      .from(projectVersions).where(eq(projectVersions.projectId, projectId));
    const nextVersion = Number(maximum.value) + 1;

    const id = randomUUID();
    const now = Date.now();

    const snapshot = {
      messages: project.messages,
      generatedCode: project.generatedCode,
      generatedFiles: project.generatedFiles,
      dataModel: project.dataModel,
      plan: project.plan,
    };

    const [row] = await db!.insert(projectVersions).values({
      id,
      projectId,
      version: nextVersion,
      name,
      description: description ?? null,
      snapshot,
      createdAt: now,
      isAutoSave: isAutoSave ? "true" : "false",
    }).returning();

    return {
      id: row.id,
      projectId: row.projectId,
      version: row.version,
      name: row.name,
      description: row.description ?? undefined,
      snapshot: row.snapshot as ProjectVersion["snapshot"],
      createdAt: row.createdAt,
      isAutoSave: row.isAutoSave === "true",
    };
  }

  async restoreVersion(projectId: string, versionId: string): Promise<Project | undefined> {
    if (this.lockedProjectId !== projectId) return this.withProjectTransaction(projectId, s => s.restoreVersion(projectId, versionId));
    const db = this.connection;
    const [versionRow] = await db!.select()
      .from(projectVersions)
      .where(eq(projectVersions.id, versionId));

    if (!versionRow || versionRow.projectId !== projectId) return undefined;

    const snapshot = versionRow.snapshot as ProjectVersion["snapshot"];

    const [row] = await db!.update(projects)
      .set({
        messages: snapshot.messages,
        generatedCode: snapshot.generatedCode ?? null,
        generatedFiles: snapshot.generatedFiles ?? [],
        dataModel: snapshot.dataModel ?? null,
        plan: snapshot.plan ?? null,
        updatedAt: Date.now(),
      })
      .where(eq(projects.id, projectId))
      .returning();

    return row ? dbToProject(row) : undefined;
  }

  async deleteVersion(projectId: string, versionId: string): Promise<boolean> {
    const db = this.connection;
    const result = await db!.delete(projectVersions)
      .where(and(eq(projectVersions.id, versionId), eq(projectVersions.projectId, projectId)))
      .returning();
    return result.length > 0;
  }

  async getPromptTemplates(category?: string): Promise<PromptTemplate[]> {
    const query = category
      ? db!.select().from(promptTemplates).where(eq(promptTemplates.category, category))
      : db!.select().from(promptTemplates);
    const rows = await query;
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      category: r.category as PromptTemplate["category"],
      prompt: r.prompt,
      tags: (r.tags as string[]) ?? [],
      difficulty: r.difficulty as PromptTemplate["difficulty"],
      designHints: r.designHints as PromptTemplate["designHints"],
      icon: r.icon,
      usageCount: r.usageCount ?? 0,
      createdAt: r.createdAt,
    }));
  }

  async getPromptTemplate(id: string): Promise<PromptTemplate | undefined> {
    const [row] = await db!.select().from(promptTemplates).where(eq(promptTemplates.id, id));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category as PromptTemplate["category"],
      prompt: row.prompt,
      tags: (row.tags as string[]) ?? [],
      difficulty: row.difficulty as PromptTemplate["difficulty"],
      designHints: row.designHints as PromptTemplate["designHints"],
      icon: row.icon,
      usageCount: row.usageCount ?? 0,
      createdAt: row.createdAt,
    };
  }

  async incrementTemplateUsage(id: string): Promise<void> {
    await db!.update(promptTemplates)
      .set({ usageCount: sql`coalesce(${promptTemplates.usageCount}, 0) + 1` })
      .where(eq(promptTemplates.id, id));
  }

  async getDesignPresets(category?: string): Promise<DesignPreset[]> {
    const query = category
      ? db!.select().from(designPresets).where(eq(designPresets.category, category))
      : db!.select().from(designPresets);
    const rows = await query;
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      category: r.category as DesignPreset["category"],
      palette: r.palette as DesignPreset["palette"],
      fontPairing: r.fontPairing as DesignPreset["fontPairing"],
      style: r.style,
      borderRadius: r.borderRadius ?? "md",
      preview: r.preview ?? undefined,
      createdAt: r.createdAt,
    }));
  }

  async getDesignPreset(id: string): Promise<DesignPreset | undefined> {
    const [row] = await db!.select().from(designPresets).where(eq(designPresets.id, id));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category as DesignPreset["category"],
      palette: row.palette as DesignPreset["palette"],
      fontPairing: row.fontPairing as DesignPreset["fontPairing"],
      style: row.style,
      borderRadius: row.borderRadius ?? "md",
      preview: row.preview ?? undefined,
      createdAt: row.createdAt,
    };
  }

  async getComponentEntries(category?: string): Promise<ComponentEntry[]> {
    const query = category
      ? db!.select().from(componentEntries).where(eq(componentEntries.category, category))
      : db!.select().from(componentEntries);
    const rows = await query;
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      category: r.category as ComponentEntry["category"],
      tags: (r.tags as string[]) ?? [],
      codeSnippet: r.codeSnippet,
      promptFragment: r.promptFragment,
      difficulty: r.difficulty as ComponentEntry["difficulty"],
      preview: r.preview ?? undefined,
      usageCount: r.usageCount ?? 0,
      createdAt: r.createdAt,
    }));
  }

  async getComponentEntry(id: string): Promise<ComponentEntry | undefined> {
    const [row] = await db!.select().from(componentEntries).where(eq(componentEntries.id, id));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category as ComponentEntry["category"],
      tags: (row.tags as string[]) ?? [],
      codeSnippet: row.codeSnippet,
      promptFragment: row.promptFragment,
      difficulty: row.difficulty as ComponentEntry["difficulty"],
      preview: row.preview ?? undefined,
      usageCount: row.usageCount ?? 0,
      createdAt: row.createdAt,
    };
  }

  async incrementComponentUsage(id: string): Promise<void> {
    await db!.update(componentEntries)
      .set({ usageCount: sql`coalesce(${componentEntries.usageCount}, 0) + 1` })
      .where(eq(componentEntries.id, id));
  }

  async createShareToken(projectId: string, expiresInMs?: number): Promise<ShareToken> {
    const id = randomUUID();
    const now = Date.now();
    const tokenStr = randomBytes(32).toString("hex");
    const [row] = await db!.insert(shareTokens).values({
      id,
      projectId,
      token: tokenStr,
      accessLevel: "read",
      expiresAt: expiresInMs ? now + expiresInMs : null,
      createdAt: now,
    }).returning();
    return {
      id: row.id,
      projectId: row.projectId,
      token: row.token,
      accessLevel: row.accessLevel,
      expiresAt: row.expiresAt ?? null,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt ?? null,
    };
  }

  async getShareTokenByToken(token: string): Promise<ShareToken | undefined> {
    const [row] = await db!.select().from(shareTokens)
      .where(and(eq(shareTokens.token, token), isNull(shareTokens.revokedAt)));
    if (!row) return undefined;
    if (row.expiresAt && row.expiresAt < Date.now()) return undefined;
    return {
      id: row.id,
      projectId: row.projectId,
      token: row.token,
      accessLevel: row.accessLevel,
      expiresAt: row.expiresAt ?? null,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt ?? null,
    };
  }

  async getShareTokensForProject(projectId: string): Promise<ShareToken[]> {
    const rows = await db!.select().from(shareTokens)
      .where(and(eq(shareTokens.projectId, projectId), isNull(shareTokens.revokedAt)));
    return rows.map(row => ({
      id: row.id,
      projectId: row.projectId,
      token: row.token,
      accessLevel: row.accessLevel,
      expiresAt: row.expiresAt ?? null,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt ?? null,
    }));
  }

  async revokeShareToken(id: string): Promise<boolean> {
    const result = await db!.update(shareTokens)
      .set({ revokedAt: Date.now() })
      .where(eq(shareTokens.id, id))
      .returning();
    return result.length > 0;
  }

  async forkProject(sourceId: string, name: string): Promise<Project | undefined> {
    const source = await this.getProject(sourceId);
    if (!source) return undefined;
    const copied = rekeyStarterCopy(source.generatedCode, source.generatedFiles);
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(projects).values({
      id,
      name,
      description: source.description ?? null,
      messages: source.messages ?? [],
      generatedCode: copied?.generatedCode ?? source.generatedCode ?? null,
      generatedFiles: copied?.generatedFiles ?? source.generatedFiles ?? [],
      dataModel: source.dataModel ?? null,
      lastPrompt: source.lastPrompt ?? null,
      validation: source.validation ?? null,
      plan: source.plan ?? null,
      createdAt: now,
      updatedAt: now,
      ownerId: getCreatingOwnerId(),
    }).returning();
    return dbToProject(row);
  }

  async createImportJob(sourceUrl: string): Promise<ImportJob> {
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(importJobs).values({
      id,
      sourceUrl,
      status: "pending",
      createdAt: now,
    }).returning();
    return {
      id: row.id,
      sourceUrl: row.sourceUrl,
      status: row.status as ImportJob["status"],
      extractedData: row.extractedData ?? null,
      generatedPrompt: row.generatedPrompt ?? null,
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt,
      completedAt: row.completedAt ?? null,
    };
  }

  async getImportJob(id: string): Promise<ImportJob | undefined> {
    const [row] = await db!.select().from(importJobs).where(eq(importJobs.id, id));
    if (!row) return undefined;
    return {
      id: row.id,
      sourceUrl: row.sourceUrl,
      status: row.status as ImportJob["status"],
      extractedData: row.extractedData ?? null,
      generatedPrompt: row.generatedPrompt ?? null,
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt,
      completedAt: row.completedAt ?? null,
    };
  }

  async updateImportJob(id: string, updates: Partial<ImportJob>): Promise<ImportJob | undefined> {
    const updateData: Record<string, unknown> = {};
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.extractedData !== undefined) updateData.extractedData = updates.extractedData;
    if (updates.generatedPrompt !== undefined) updateData.generatedPrompt = updates.generatedPrompt;
    if (updates.errorMessage !== undefined) updateData.errorMessage = updates.errorMessage;
    if (updates.completedAt !== undefined) updateData.completedAt = updates.completedAt;

    const [row] = await db!.update(importJobs)
      .set(updateData)
      .where(eq(importJobs.id, id))
      .returning();
    if (!row) return undefined;
    return {
      id: row.id,
      sourceUrl: row.sourceUrl,
      status: row.status as ImportJob["status"],
      extractedData: row.extractedData ?? null,
      generatedPrompt: row.generatedPrompt ?? null,
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt,
      completedAt: row.completedAt ?? null,
    };
  }

  private dbToCodeReview(row: typeof codeReviews.$inferSelect): CodeReview {
    return {
      id: row.id,
      projectId: row.projectId,
      status: row.status as CodeReview["status"],
      provider: row.provider,
      model: row.model,
      findings: (row.findings as ReviewFinding[]) ?? [],
      summary: row.summary ?? null,
      score: row.score ?? null,
      codeSnippetReviewed: row.codeSnippetReviewed ?? null,
      createdAt: row.createdAt,
      completedAt: row.completedAt ?? null,
      errorMessage: row.errorMessage ?? null,
    };
  }

  async createCodeReview(projectId: string, provider: string, model: string): Promise<CodeReview> {
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(codeReviews).values({
      id,
      projectId,
      status: "pending",
      provider,
      model,
      findings: [],
      createdAt: now,
    }).returning();
    return this.dbToCodeReview(row);
  }

  async getCodeReview(id: string): Promise<CodeReview | undefined> {
    const [row] = await db!.select().from(codeReviews).where(eq(codeReviews.id, id));
    if (!row) return undefined;
    return this.dbToCodeReview(row);
  }

  async getCodeReviewsForProject(projectId: string): Promise<CodeReview[]> {
    const rows = await db!.select().from(codeReviews)
      .where(eq(codeReviews.projectId, projectId))
      .orderBy(desc(codeReviews.createdAt));
    return rows.map(r => this.dbToCodeReview(r));
  }

  async updateCodeReview(id: string, updates: Partial<CodeReview>): Promise<CodeReview | undefined> {
    const updateData: Record<string, unknown> = {};
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.findings !== undefined) updateData.findings = updates.findings;
    if (updates.summary !== undefined) updateData.summary = updates.summary;
    if (updates.score !== undefined) updateData.score = updates.score;
    if (updates.codeSnippetReviewed !== undefined) updateData.codeSnippetReviewed = updates.codeSnippetReviewed;
    if (updates.completedAt !== undefined) updateData.completedAt = updates.completedAt;
    if (updates.errorMessage !== undefined) updateData.errorMessage = updates.errorMessage;

    const [row] = await db!.update(codeReviews)
      .set(updateData)
      .where(eq(codeReviews.id, id))
      .returning();
    if (!row) return undefined;
    return this.dbToCodeReview(row);
  }

  async getBusinessHub(projectId: string): Promise<BusinessHub | undefined> {
    const [row] = await db!.select().from(businessHubs).where(eq(businessHubs.projectId, projectId));
    return row ?? undefined;
  }

  async createBusinessHub(data: InsertBusinessHub): Promise<BusinessHub> {
    const now = Date.now();
    const [row] = await db!.insert(businessHubs).values({
      id: randomUUID(),
      ...data,
      createdAt: now,
      updatedAt: now,
    }).returning();
    return row;
  }

  async updateBusinessHub(id: string, updates: Partial<BusinessHub>): Promise<BusinessHub | undefined> {
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.budget !== undefined) updateData.budget = updates.budget;
    if (updates.budgetSpent !== undefined) updateData.budgetSpent = updates.budgetSpent;
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.strategy !== undefined) updateData.strategy = updates.strategy;
    if (updates.config !== undefined) updateData.config = updates.config;
    if (updates.iteration !== undefined) updateData.iteration = updates.iteration;

    const [row] = await db!.update(businessHubs).set(updateData).where(eq(businessHubs.id, id)).returning();
    return row ?? undefined;
  }

  async getHubActivities(hubId: string, limit?: number, offset?: number): Promise<HubActivity[]> {
    const effectiveLimit = limit || 500;
    const effectiveOffset = offset || 0;
    return db!.select().from(businessHubActivities)
      .where(eq(businessHubActivities.hubId, hubId))
      .orderBy(desc(businessHubActivities.createdAt))
      .limit(effectiveLimit)
      .offset(effectiveOffset);
  }

  async createHubActivity(data: InsertHubActivity): Promise<HubActivity> {
    const [row] = await db!.insert(businessHubActivities).values({
      id: randomUUID(),
      ...data,
      createdAt: Date.now(),
    }).returning();
    return row;
  }

  async getHubDeliverables(hubId: string, type?: string, limit?: number, offset?: number): Promise<HubDeliverable[]> {
    const effectiveLimit = limit || 500;
    const effectiveOffset = offset || 0;
    if (type) {
      return db!.select().from(businessHubDeliverables)
        .where(and(eq(businessHubDeliverables.hubId, hubId), eq(businessHubDeliverables.type, type)))
        .orderBy(desc(businessHubDeliverables.createdAt))
        .limit(effectiveLimit)
        .offset(effectiveOffset);
    }
    return db!.select().from(businessHubDeliverables)
      .where(eq(businessHubDeliverables.hubId, hubId))
      .orderBy(desc(businessHubDeliverables.createdAt))
      .limit(effectiveLimit)
      .offset(effectiveOffset);
  }

  async createHubDeliverable(data: InsertHubDeliverable): Promise<HubDeliverable> {
    const now = Date.now();
    const [row] = await db!.insert(businessHubDeliverables).values({
      id: randomUUID(),
      ...data,
      createdAt: now,
      updatedAt: now,
    }).returning();
    return row;
  }

  async updateHubDeliverable(id: string, updates: Partial<HubDeliverable>, hubId?: string): Promise<HubDeliverable | undefined> {
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.content !== undefined) updateData.content = updates.content;

    const [row] = await db!.update(businessHubDeliverables).set(updateData)
      .where(hubId === undefined ? eq(businessHubDeliverables.id, id) : and(eq(businessHubDeliverables.id, id), eq(businessHubDeliverables.hubId, hubId)))
      .returning();
    return row ?? undefined;
  }

  async getHubGoals(hubId: string): Promise<HubGoal[]> {
    return db!.select().from(businessHubGoals)
      .where(eq(businessHubGoals.hubId, hubId))
      .orderBy(businessHubGoals.createdAt);
  }

  async createHubGoal(data: InsertHubGoal): Promise<HubGoal> {
    const now = Date.now();
    const [row] = await db!.insert(businessHubGoals).values({
      id: randomUUID(),
      ...data,
      createdAt: now,
      updatedAt: now,
    }).returning();
    return row;
  }

  async updateHubGoal(id: string, updates: Partial<HubGoal>): Promise<HubGoal | undefined> {
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.priority !== undefined) updateData.priority = updates.priority;
    if (updates.notes !== undefined) updateData.notes = updates.notes;

    const [row] = await db!.update(businessHubGoals).set(updateData).where(eq(businessHubGoals.id, id)).returning();
    return row ?? undefined;
  }

  async deleteHubGoal(id: string): Promise<boolean> {
    const result = await db!.delete(businessHubGoals).where(eq(businessHubGoals.id, id)).returning();
    return result.length > 0;
  }

  async getKnowledgeBase(projectId: string): Promise<KnowledgeBase | undefined> {
    const [row] = await db!.select().from(knowledgeBases).where(eq(knowledgeBases.projectId, projectId)).limit(1);
    return row ?? undefined;
  }

  async createKnowledgeBase(data: InsertKnowledgeBase): Promise<KnowledgeBase> {
    const now = Date.now();
    const [row] = await db!.insert(knowledgeBases).values({
      id: randomUUID(),
      ...data,
      createdAt: now,
      updatedAt: now,
    }).returning();
    return row;
  }

  async updateKnowledgeBase(id: string, updates: Partial<KnowledgeBase>): Promise<KnowledgeBase | undefined> {
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.topicCount !== undefined) updateData.topicCount = updates.topicCount;
    if (updates.entryCount !== undefined) updateData.entryCount = updates.entryCount;
    if (updates.lastResearchedAt !== undefined) updateData.lastResearchedAt = updates.lastResearchedAt;

    const [row] = await db!.update(knowledgeBases).set(updateData).where(eq(knowledgeBases.id, id)).returning();
    return row ?? undefined;
  }

  async getKnowledgeEntries(knowledgeBaseId: string, options?: { category?: string; limit?: number; offset?: number }): Promise<KBResearchEntry[]> {
    const conditions = [eq(kbResearchEntries.knowledgeBaseId, knowledgeBaseId)];
    if (options?.category) {
      conditions.push(eq(kbResearchEntries.category, options.category));
    }

    const query = db!.select().from(kbResearchEntries)
      .where(and(...conditions))
      .orderBy(desc(kbResearchEntries.createdAt))
      .limit(options?.limit ?? 100)
      .offset(options?.offset ?? 0);

    return await query;
  }

  async createKnowledgeEntry(data: InsertKBResearchEntry): Promise<KBResearchEntry> {
    const [row] = await db!.insert(kbResearchEntries).values({
      id: randomUUID(),
      ...data,
      createdAt: Date.now(),
    }).returning();
    return row;
  }

  async deleteKnowledgeEntry(id: string, projectId?: string): Promise<boolean> {
    const result = await db!.delete(kbResearchEntries)
      .where(projectId === undefined ? eq(kbResearchEntries.id, id) : and(eq(kbResearchEntries.id, id), eq(kbResearchEntries.projectId, projectId)))
      .returning();
    return result.length > 0;
  }

  async searchKnowledgeEntries(projectId: string, query: string, limit?: number): Promise<KBResearchEntry[]> {
    const q = `%${query.toLowerCase()}%`;
    const rows = await db!.select().from(kbResearchEntries)
      .where(and(
        eq(kbResearchEntries.projectId, projectId),
        sql`(LOWER(${kbResearchEntries.title}) LIKE ${q} OR LOWER(${kbResearchEntries.content}) LIKE ${q})`
      ))
      .orderBy(desc(kbResearchEntries.relevanceScore))
      .limit(limit ?? 20);
    return rows;
  }

  async getKnowledgeEntryCount(knowledgeBaseId: string): Promise<number> {
    const [result] = await db!.select({ count: sql<number>`count(*)::int` }).from(kbResearchEntries).where(eq(kbResearchEntries.knowledgeBaseId, knowledgeBaseId));
    return result?.count ?? 0;
  }

  async createAutofixHistoryEntry(data: InsertAutofixHistoryEntry): Promise<AutofixHistoryEntry> {
    const [row] = await db!.insert(autofixHistory).values(data).returning();
    return row;
  }

  async getAutofixHistory(options?: { projectId?: string; limit?: number; offset?: number; since?: number; until?: number }): Promise<AutofixHistoryEntry[]> {
    const conditions = [];
    if (options?.projectId) conditions.push(eq(autofixHistory.projectId, options.projectId));
    if (options?.since) conditions.push(gt(autofixHistory.createdAt, options.since));
    if (options?.until) conditions.push(lt(autofixHistory.createdAt, options.until));

    const query = db!.select().from(autofixHistory)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(autofixHistory.createdAt))
      .limit(options?.limit ?? 100)
      .offset(options?.offset ?? 0);

    return await query;
  }

  async deleteAutofixHistoryBefore(cutoffTimestamp: number): Promise<number> {
    const result = await db!.delete(autofixHistory)
      .where(lt(autofixHistory.createdAt, cutoffTimestamp))
      .returning();
    return result.length;
  }

  async getLearnedErrorPatterns(): Promise<Array<typeof learnedErrorPatterns.$inferSelect>> {
    return db!.select().from(learnedErrorPatterns).orderBy(desc(learnedErrorPatterns.frequency));
  }

  async upsertLearnedErrorPattern(data: typeof learnedErrorPatterns.$inferInsert): Promise<typeof learnedErrorPatterns.$inferSelect> {
    const [row] = await db!.insert(learnedErrorPatterns).values(data)
      .onConflictDoUpdate({
        target: learnedErrorPatterns.id,
        set: {
          frequency: data.frequency ?? sql`${learnedErrorPatterns.frequency}`,
          lastSeen: data.lastSeen,
          prevention: data.prevention,
          autoFix: data.autoFix ?? null,
          modelFamily: data.modelFamily ?? null,
          updatedAt: data.updatedAt ?? Date.now(),
        },
      })
      .returning();
    return row;
  }

  async deleteLearnedErrorPattern(id: string): Promise<boolean> {
    const result = await db!.delete(learnedErrorPatterns).where(eq(learnedErrorPatterns.id, id)).returning();
    return result.length > 0;
  }

  async getProjectTasks(projectId: string): Promise<ProjectTask[]> {
    const rows = await db!.select().from(projectTasks)
      .where(eq(projectTasks.projectId, projectId))
      .orderBy(projectTasks.position);
    return rows as ProjectTask[];
  }

  async getProjectTask(id: string): Promise<ProjectTask | undefined> {
    const [row] = await db!.select().from(projectTasks).where(eq(projectTasks.id, id));
    return row as ProjectTask | undefined;
  }

  async createProjectTask(data: InsertProjectTask): Promise<ProjectTask> {
    const now = Date.now();
    const [row] = await db!.insert(projectTasks).values({
      id: randomUUID(),
      projectId: data.projectId,
      title: data.title,
      description: data.description ?? null,
      status: data.status ?? "draft",
      aiInstructions: data.aiInstructions ?? null,
      position: data.position ?? 0,
      dependsOn: data.dependsOn ?? [],
      createdAt: now,
      updatedAt: now,
    }).returning();
    return row as ProjectTask;
  }

  async updateProjectTask(id: string, updates: Partial<InsertProjectTask>): Promise<ProjectTask | undefined> {
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.aiInstructions !== undefined) updateData.aiInstructions = updates.aiInstructions;
    if (updates.position !== undefined) updateData.position = updates.position;
    if (updates.dependsOn !== undefined) updateData.dependsOn = updates.dependsOn;

    const [row] = await db!.update(projectTasks)
      .set(updateData)
      .where(eq(projectTasks.id, id))
      .returning();
    return row as ProjectTask | undefined;
  }

  async deleteProjectTask(id: string): Promise<boolean> {
    const result = await db!.delete(projectTasks).where(eq(projectTasks.id, id)).returning();
    return result.length > 0;
  }

  async getProjectSnapshots(projectId: string, limit = 50, offset = 0): Promise<ProjectSnapshot[]> {
    const db = this.connection;
    const rows = await db!.select()
      .from(projectSnapshots)
      .where(eq(projectSnapshots.projectId, projectId))
      .orderBy(desc(projectSnapshots.snapshotNumber))
      .limit(limit)
      .offset(offset);
    return rows.map(r => ({
      id: r.id,
      projectId: r.projectId,
      snapshotNumber: r.snapshotNumber,
      label: r.label,
      trigger: r.trigger as SnapshotTrigger,
      fileDiff: r.fileDiff as FileDiff,
      createdAt: r.createdAt,
    }));
  }

  async getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined> {
    const db = this.connection;
    const [row] = await db!.select().from(projectSnapshots).where(eq(projectSnapshots.id, id));
    if (!row) return undefined;
    return {
      id: row.id,
      projectId: row.projectId,
      snapshotNumber: row.snapshotNumber,
      label: row.label,
      trigger: row.trigger as SnapshotTrigger,
      fileDiff: row.fileDiff as FileDiff,
      createdAt: row.createdAt,
    };
  }

  async createProjectSnapshot(data: { projectId: string; label: string; trigger: SnapshotTrigger; fileDiff: FileDiff }): Promise<ProjectSnapshot> {
    if (this.lockedProjectId !== data.projectId) return this.withProjectTransaction(data.projectId, s => s.createProjectSnapshot(data));
    const db = this.connection;
    if (!await this.getProject(data.projectId)) throw new Error("Project not found");
    const existing = await db!.select({ max: sql<number>`coalesce(max(${projectSnapshots.snapshotNumber}), 0)` })
      .from(projectSnapshots)
      .where(eq(projectSnapshots.projectId, data.projectId));
    const nextNumber = Number(existing[0]?.max ?? 0) + 1;
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(projectSnapshots).values({
      id,
      projectId: data.projectId,
      snapshotNumber: nextNumber,
      label: data.label,
      trigger: data.trigger,
      fileDiff: data.fileDiff,
      createdAt: now,
    }).returning();
    return {
      id: row.id,
      projectId: row.projectId,
      snapshotNumber: row.snapshotNumber,
      label: row.label,
      trigger: row.trigger as SnapshotTrigger,
      fileDiff: row.fileDiff as FileDiff,
      createdAt: row.createdAt,
    };
  }

  async deleteProjectSnapshot(id: string): Promise<boolean> {
    const snapshot = await this.getProjectSnapshot(id);
    if (!snapshot) return false;
    if (this.lockedProjectId !== snapshot.projectId) return this.withProjectTransaction(snapshot.projectId, s => s.deleteProjectSnapshot(id));
    const db = this.connection;
    const result = await db!.delete(projectSnapshots).where(eq(projectSnapshots.id, id)).returning();
    return result.length > 0;
  }

  async deleteProjectSnapshotsBefore(projectId: string, cutoffTimestamp: number): Promise<number> {
    if (this.lockedProjectId !== projectId) return this.withProjectTransaction(projectId, s => s.deleteProjectSnapshotsBefore(projectId, cutoffTimestamp));
    const db = this.connection;
    const result = await db!.delete(projectSnapshots)
      .where(and(eq(projectSnapshots.projectId, projectId), lt(projectSnapshots.createdAt, cutoffTimestamp)))
      .returning();
    return result.length;
  }

  async getSecurityFindings(projectId: string): Promise<SecurityFinding[]> {
    const rows = await db!.select().from(securityFindings)
      .where(eq(securityFindings.projectId, projectId))
      .orderBy(desc(securityFindings.createdAt));
    return rows.map(r => ({
      id: r.id,
      projectId: r.projectId,
      ruleId: r.ruleId,
      severity: r.severity as SecurityFinding["severity"],
      category: r.category as SecurityFinding["category"],
      title: r.title,
      description: r.description,
      filePath: r.filePath || null,
      line: r.line || null,
      snippet: r.snippet || null,
      suggestedFix: r.suggestedFix || null,
      dismissed: r.dismissed,
      dismissedAt: r.dismissedAt || null,
      createdAt: r.createdAt,
    }));
  }

  async createSecurityFinding(data: InsertSecurityFinding): Promise<SecurityFinding> {
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(securityFindings).values({
      id,
      projectId: data.projectId,
      ruleId: data.ruleId,
      severity: data.severity,
      category: data.category,
      title: data.title,
      description: data.description,
      filePath: data.filePath || null,
      line: data.line || null,
      snippet: data.snippet || null,
      suggestedFix: data.suggestedFix || null,
      dismissed: data.dismissed ?? false,
      createdAt: now,
    }).returning();
    return {
      id: row.id,
      projectId: row.projectId,
      ruleId: row.ruleId,
      severity: row.severity as SecurityFinding["severity"],
      category: row.category as SecurityFinding["category"],
      title: row.title,
      description: row.description,
      filePath: row.filePath || null,
      line: row.line || null,
      snippet: row.snippet || null,
      suggestedFix: row.suggestedFix || null,
      dismissed: row.dismissed,
      dismissedAt: row.dismissedAt || null,
      createdAt: row.createdAt,
    };
  }

  async dismissSecurityFinding(projectId: string, findingId: string): Promise<SecurityFinding | undefined> {
    const now = Date.now();
    const [row] = await db!.update(securityFindings)
      .set({ dismissed: true, dismissedAt: now })
      .where(and(eq(securityFindings.id, findingId), eq(securityFindings.projectId, projectId)))
      .returning();
    if (!row) return undefined;
    return {
      id: row.id,
      projectId: row.projectId,
      ruleId: row.ruleId,
      severity: row.severity as SecurityFinding["severity"],
      category: row.category as SecurityFinding["category"],
      title: row.title,
      description: row.description,
      filePath: row.filePath || null,
      line: row.line || null,
      snippet: row.snippet || null,
      suggestedFix: row.suggestedFix || null,
      dismissed: row.dismissed,
      dismissedAt: row.dismissedAt || null,
      createdAt: row.createdAt,
    };
  }

  async clearUndismissedSecurityFindings(projectId: string): Promise<number> {
    const result = await db!.delete(securityFindings)
      .where(and(eq(securityFindings.projectId, projectId), eq(securityFindings.dismissed, false)))
      .returning();
    return result.length;
  }

  async getSecurityFindingFingerprints(projectId: string): Promise<Map<string, boolean>> {
    const rows = await db!.select({
      ruleId: securityFindings.ruleId,
      filePath: securityFindings.filePath,
      line: securityFindings.line,
      dismissed: securityFindings.dismissed,
    }).from(securityFindings)
      .where(eq(securityFindings.projectId, projectId));
    const map = new Map<string, boolean>();
    for (const r of rows) {
      const fp = `${r.ruleId}::${r.filePath || ""}::${r.line || 0}`;
      map.set(fp, r.dismissed);
    }
    return map;
  }

  private dbToProjectTemplate(row: typeof projectTemplates.$inferSelect): ProjectTemplate {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      coverImage: row.coverImage ?? null,
      sourceProjectId: row.sourceProjectId ?? null,
      generatedCode: row.generatedCode ?? null,
      generatedFiles: row.generatedFiles ?? [],
      dataModel: row.dataModel ?? null,
      tags: row.tags ?? [],
      usageCount: row.usageCount ?? 0,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async getProjectTemplates(category?: string): Promise<ProjectTemplate[]> {
    const q = category
      ? db!.select().from(projectTemplates).where(eq(projectTemplates.category, category))
      : db!.select().from(projectTemplates);
    const rows = await q.orderBy(desc(projectTemplates.createdAt));
    return rows.map(r => this.dbToProjectTemplate(r));
  }

  async getProjectTemplate(id: string): Promise<ProjectTemplate | undefined> {
    const [row] = await db!.select().from(projectTemplates).where(eq(projectTemplates.id, id));
    return row ? this.dbToProjectTemplate(row) : undefined;
  }

  async createProjectTemplate(data: InsertProjectTemplate): Promise<ProjectTemplate> {
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(projectTemplates).values({
      id,
      name: data.name,
      description: data.description,
      category: data.category,
      coverImage: data.coverImage ?? null,
      sourceProjectId: data.sourceProjectId ?? null,
      generatedCode: data.generatedCode ?? null,
      generatedFiles: data.generatedFiles ?? [],
      dataModel: data.dataModel ?? null,
      tags: data.tags ?? [],
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    }).returning();
    return this.dbToProjectTemplate(row);
  }

  async updateProjectTemplate(id: string, updates: Partial<InsertProjectTemplate>): Promise<ProjectTemplate | undefined> {
    const setVals: Record<string, unknown> = { updatedAt: Date.now() };
    if (updates.name !== undefined) setVals.name = updates.name;
    if (updates.description !== undefined) setVals.description = updates.description;
    if (updates.category !== undefined) setVals.category = updates.category;
    if (updates.coverImage !== undefined) setVals.coverImage = updates.coverImage;
    if (updates.tags !== undefined) setVals.tags = updates.tags;
    if (updates.generatedCode !== undefined) setVals.generatedCode = updates.generatedCode;
    if (updates.generatedFiles !== undefined) setVals.generatedFiles = updates.generatedFiles;
    if (updates.dataModel !== undefined) setVals.dataModel = updates.dataModel;
    const [row] = await db!.update(projectTemplates).set(setVals).where(eq(projectTemplates.id, id)).returning();
    return row ? this.dbToProjectTemplate(row) : undefined;
  }

  async deleteProjectTemplate(id: string): Promise<boolean> {
    const result = await db!.delete(projectTemplates).where(eq(projectTemplates.id, id)).returning();
    return result.length > 0;
  }

  async incrementProjectTemplateUsage(id: string): Promise<void> {
    await db!.update(projectTemplates)
      .set({ usageCount: sql`coalesce(${projectTemplates.usageCount}, 0) + 1` })
      .where(eq(projectTemplates.id, id));
  }

  async createProjectFromTemplate(templateId: string, name: string): Promise<Project | undefined> {
    const tpl = await this.getProjectTemplate(templateId);
    if (!tpl) return undefined;
    const copied = rekeyStarterCopy(tpl.generatedCode, (tpl.generatedFiles as GeneratedFile[]) ?? []);
    const id = randomUUID();
    const now = Date.now();
    const [row] = await db!.insert(projects).values({
      id,
      name,
      description: tpl.description,
      messages: [],
      generatedCode: copied?.generatedCode ?? tpl.generatedCode ?? null,
      generatedFiles: copied?.generatedFiles ?? (tpl.generatedFiles as GeneratedFile[]) ?? [],
      dataModel: (tpl.dataModel as DataModel) ?? null,
      createdAt: now,
      updatedAt: now,
      ownerId: getCreatingOwnerId(),
    }).returning();
    await this.incrementProjectTemplateUsage(templateId);
    return dbToProject(row);
  }
}

export const storage: IStorage = db ? new DatabaseStorage() : new MemoryStorage();

logger.info("[storage] Storage type selected", { type: db ? "DatabaseStorage" : "MemoryStorage" });
