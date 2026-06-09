import { BaseService } from "../lib/base-service";
import { lazyService } from "../lib/lazy-service";
import { storage } from "../storage";
import { getActiveLLMClient, getCloudSettings } from "../llm-client";
import { searchWeb, formatSearchResultsForContext } from "./web-search.service";
import { logger } from "../lib/logger";
import { getErrorMessage } from "../lib/errors";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmTopicSuggestionsSchema, llmSearchQueriesSchema, llmKBProcessedEntriesSchema } from "../lib/llm-response-schemas";
import {
  KB_TOPIC_SUGGESTION_SYSTEM,
  KB_RESULT_ANALYST_SYSTEM,
  buildKBTopicSuggestionUser,
  buildKBSearchQueriesSystem,
  buildKBSearchQueriesUser,
  buildKBResultAnalystUser,
} from "../prompts/knowledge-base";
import type { KnowledgeBase, KBResearchEntry } from "@shared/schema";

interface SSEWriter {
  write(event: string, data: unknown): void;
}

interface ResearchSession {
  projectId: string;
  knowledgeBaseId: string;
  abortController: AbortController;
  sseWriters: Set<SSEWriter>;
  isRunning: boolean;
  startedAt: number;
}

interface TFIDFIndex {
  vocabulary: Set<string>;
  idf: Map<string, number>;
  entryVectors: Map<string, Map<string, number>>;
}

type ResearchDepth = "quick" | "standard" | "deep";

const DEPTH_CONFIG: Record<ResearchDepth, { queriesPerTopic: number; maxResults: number }> = {
  quick: { queriesPerTopic: 1, maxResults: 3 },
  standard: { queriesPerTopic: 3, maxResults: 5 },
  deep: { queriesPerTopic: 5, maxResults: 5 },
};

const MAX_INDEX_CACHE_SIZE = 50;
const SESSION_TTL_MS = 30 * 60 * 1000;

class KnowledgeBaseService extends BaseService {
  private static instance: KnowledgeBaseService | undefined;
  private sessions = new Map<string, ResearchSession>();
  private indices = new Map<string, TFIDFIndex>();
  private sessionCleanupTimer: ReturnType<typeof setInterval> | null = null;

  private constructor() {
    super("KnowledgeBaseService");
  }

  static getInstance(): KnowledgeBaseService {
    if (!KnowledgeBaseService.instance) {
      KnowledgeBaseService.instance = new KnowledgeBaseService();
    }
    return KnowledgeBaseService.instance;
  }

  destroy(): void {
    for (const session of this.sessions.values()) {
      session.abortController.abort();
    }
    this.sessions.clear();
    this.indices.clear();
    if (this.sessionCleanupTimer) {
      clearInterval(this.sessionCleanupTimer);
      this.sessionCleanupTimer = null;
    }
  }

  protected async doInitialize(): Promise<void> {
    this.sessionCleanupTimer = setInterval(() => this.cleanupStaleSessions(), 60_000);
  }
  protected async doShutdown(): Promise<void> {
    this.destroy();
  }

  private cleanupStaleSessions(): void {
    const now = Date.now();
    for (const [projectId, session] of this.sessions) {
      if (!session.isRunning && (now - (session.startedAt || 0)) > SESSION_TTL_MS) {
        session.abortController.abort();
        this.sessions.delete(projectId);
        logger.info("[knowledge-base] Cleaned up stale session", { projectId });
      }
    }
    if (this.indices.size > MAX_INDEX_CACHE_SIZE) {
      const keysToRemove = [...this.indices.keys()].slice(0, this.indices.size - MAX_INDEX_CACHE_SIZE);
      for (const key of keysToRemove) {
        this.indices.delete(key);
      }
      logger.info("[knowledge-base] Evicted TF-IDF cache entries", { evicted: keysToRemove.length });
    }
  }

  getSession(projectId: string): ResearchSession | undefined {
    return this.sessions.get(projectId);
  }

  addSSEWriter(projectId: string, writer: SSEWriter): void {
    const session = this.sessions.get(projectId);
    if (session) {
      session.sseWriters.add(writer);
    }
  }

  removeSSEWriter(projectId: string, writer: SSEWriter): void {
    const session = this.sessions.get(projectId);
    if (session) {
      session.sseWriters.delete(writer);
    }
  }

  private broadcast(projectId: string, event: string, data: unknown): void {
    const session = this.sessions.get(projectId);
    if (!session) return;
    for (const writer of session.sseWriters) {
      try {
        writer.write(event, data);
      } catch {
        session.sseWriters.delete(writer);
      }
    }
  }

  async suggestTopics(projectId: string): Promise<string[]> {
    const project = await storage.getProject(projectId);
    if (!project) throw new Error("Project not found");

    const { client, isCloud } = getActiveLLMClient();
    if (!client) {
      return this.getDefaultTopics(project.description || project.name);
    }

    try {
      const response = await client.chat.completions.create({
        model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : "local-model",
        temperature: 0.7,
        max_tokens: 500,
        messages: [
          {
            role: "system",
            content: KB_TOPIC_SUGGESTION_SYSTEM,
          },
          {
            role: "user",
            content: buildKBTopicSuggestionUser({
              projectName: project.name,
              projectDescription: project.description,
              hasCode: !!project.generatedCode,
            }),
          },
        ],
      });

      const content = response.choices[0]?.message?.content?.trim() || "[]";
      const parseResult = safeParseJSON(content, llmTopicSuggestionsSchema);
      if (parseResult.success) {
        return parseResult.data.filter((t: unknown) => typeof t === "string").slice(0, 12);
      }
    } catch (err) {
      logger.error("[knowledge-base] Topic suggestion failed", { error: getErrorMessage(err) });
    }

    return this.getDefaultTopics(project.description || project.name);
  }

  private getDefaultTopics(description: string): string[] {
    return [
      "Best practices and design patterns",
      "UI/UX patterns and accessibility",
      "Performance optimization techniques",
      "Security best practices",
      "API design and integration patterns",
      "Testing strategies",
      "SEO optimization",
      "Competitor analysis",
    ];
  }

  async startResearch(
    projectId: string,
    topics: string[],
    depth: ResearchDepth = "standard",
    serperApiKey?: string
  ): Promise<void> {
    if (this.sessions.has(projectId)) {
      throw new Error("Research session already running for this project");
    }

    const project = await storage.getProject(projectId);
    if (!project) throw new Error("Project not found");

    let kb = await storage.getKnowledgeBase(projectId);
    if (!kb) {
      kb = await storage.createKnowledgeBase({
        projectId,
        name: `${project.name} Knowledge Base`,
        status: "researching",
      });
    } else {
      kb = await storage.updateKnowledgeBase(kb.id, { status: "researching" });
    }

    if (!kb) throw new Error("Failed to create/update knowledge base");

    const apiKey = serperApiKey || "";

    const session: ResearchSession = {
      projectId,
      knowledgeBaseId: kb.id,
      abortController: new AbortController(),
      sseWriters: new Set(),
      isRunning: true,
      startedAt: Date.now(),
    };

    this.sessions.set(projectId, session);

    this.runResearch(projectId, topics, depth, project, kb, apiKey).catch((err) => {
      logger.error("[knowledge-base] Research failed", { error: getErrorMessage(err) });
      this.broadcast(projectId, "error", { message: getErrorMessage(err) });
    }).finally(() => {
      session.isRunning = false;
      this.sessions.delete(projectId);
    });
  }

  private async runResearch(
    projectId: string,
    topics: string[],
    depth: ResearchDepth,
    project: { name: string; description?: string },
    kb: KnowledgeBase,
    serperApiKey: string
  ): Promise<void> {
    const config = DEPTH_CONFIG[depth];
    const session = this.sessions.get(projectId);
    if (!session) return;

    this.broadcast(projectId, "research_started", {
      topics,
      depth,
      totalTopics: topics.length,
    });

    let totalEntries = 0;

    for (let i = 0; i < topics.length; i++) {
      if (session.abortController.signal.aborted) break;

      const topic = topics[i];
      this.broadcast(projectId, "topic_started", {
        topic,
        index: i,
        total: topics.length,
      });

      try {
        const queries = await this.generateSearchQueries(
          topic,
          project,
          config.queriesPerTopic
        );

        for (const query of queries) {
          if (session.abortController.signal.aborted) break;

          this.broadcast(projectId, "searching", { query, topic });

          const searchResult = await searchWeb(query, serperApiKey);
          if (!searchResult.success || searchResult.results.length === 0) {
            this.broadcast(projectId, "search_empty", { query });
            continue;
          }

          const entries = await this.processSearchResults(
            searchResult.results,
            topic,
            projectId,
            kb.id,
            config.maxResults
          );

          totalEntries += entries.length;
          this.broadcast(projectId, "entries_added", {
            topic,
            count: entries.length,
            totalSoFar: totalEntries,
          });
        }
      } catch (err) {
        logger.error("[knowledge-base] Topic research failed", {
          topic,
          error: getErrorMessage(err),
        });
        this.broadcast(projectId, "topic_error", {
          topic,
          error: getErrorMessage(err),
        });
      }

      this.broadcast(projectId, "topic_completed", {
        topic,
        index: i,
        total: topics.length,
      });
    }

    await storage.updateKnowledgeBase(kb.id, {
      status: "ready",
      topicCount: topics.length,
      entryCount: totalEntries,
      lastResearchedAt: Date.now(),
    });

    this.indices.delete(projectId);

    this.broadcast(projectId, "research_completed", {
      totalTopics: topics.length,
      totalEntries,
    });
  }

  private async generateSearchQueries(
    topic: string,
    project: { name: string; description?: string },
    count: number
  ): Promise<string[]> {
    const { client, isCloud } = getActiveLLMClient();
    if (!client) {
      return [`${topic} best practices ${project.name}`];
    }

    try {
      const response = await client.chat.completions.create({
        model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : "local-model",
        temperature: 0.5,
        max_tokens: 300,
        messages: [
          {
            role: "system",
            content: buildKBSearchQueriesSystem(count),
          },
          {
            role: "user",
            content: buildKBSearchQueriesUser({
              projectName: project.name,
              projectDescription: project.description,
              topic,
            }),
          },
        ],
      });

      const content = response.choices[0]?.message?.content?.trim() || "[]";
      const parseResult = safeParseJSON(content, llmSearchQueriesSchema);
      if (parseResult.success) {
        return parseResult.data.filter((q: unknown) => typeof q === "string").slice(0, count);
      }
    } catch (err) {
      logger.error("[knowledge-base] Query generation failed", { error: getErrorMessage(err) });
    }

    return [`${topic} ${project.name} best practices`];
  }

  private async processSearchResults(
    results: { title: string; snippet: string; url: string }[],
    topic: string,
    projectId: string,
    knowledgeBaseId: string,
    maxResults: number
  ): Promise<KBResearchEntry[]> {
    const { client, isCloud } = getActiveLLMClient();
    const entries: KBResearchEntry[] = [];

    const resultsToProcess = results.slice(0, maxResults);

    if (!client) {
      for (const result of resultsToProcess) {
        const entry = await storage.createKnowledgeEntry({
          knowledgeBaseId,
          projectId,
          title: result.title,
          content: result.snippet,
          summary: result.snippet.substring(0, 200),
          sourceUrl: result.url,
          sourceType: "web",
          category: this.categorizeTopic(topic),
          tags: this.extractTags(topic, result.title),
          relevanceScore: 50,
          metadata: { topic, searchQuery: topic },
        });
        entries.push(entry);
      }
      return entries;
    }

    try {
      const searchContext = resultsToProcess
        .map((r, i) => `${i + 1}. ${r.title}\n   ${r.snippet}\n   URL: ${r.url}`)
        .join("\n\n");

      const response = await client.chat.completions.create({
        model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : "local-model",
        temperature: 0.3,
        max_tokens: 2000,
        messages: [
          {
            role: "system",
            content: KB_RESULT_ANALYST_SYSTEM,
          },
          {
            role: "user",
            content: buildKBResultAnalystUser(topic, searchContext),
          },
        ],
      });

      const content = response.choices[0]?.message?.content?.trim() || "[]";
      const parseResult = safeParseJSON(content, llmKBProcessedEntriesSchema);
      if (parseResult.success) {
          for (const item of parseResult.data) {
            if (!item.title || !item.content) continue;
            const itemExtra = item as { category?: string; tags?: unknown };
            const sourceResult = resultsToProcess.find(
              (r) =>
                item.title?.includes(r.title?.substring(0, 20)) ||
                r.title?.includes(item.title?.substring(0, 20))
            );

            const entry = await storage.createKnowledgeEntry({
              knowledgeBaseId,
              projectId,
              title: String(item.title),
              content: String(item.content),
              summary: String(item.summary || item.content.substring(0, 200)),
              sourceUrl: sourceResult?.url || resultsToProcess[0]?.url || null,
              sourceType: "web",
              category: String(itemExtra.category || this.categorizeTopic(topic)),
              tags: Array.isArray(itemExtra.tags) ? itemExtra.tags.map(String) : this.extractTags(topic, item.title),
              relevanceScore: typeof item.relevanceScore === "number" ? Math.min(100, Math.max(1, item.relevanceScore)) : 50,
              metadata: { topic },
            });
            entries.push(entry);
          }
      }
    } catch (err) {
      logger.error("[knowledge-base] Result processing failed", { error: getErrorMessage(err) });
      for (const result of resultsToProcess) {
        const entry = await storage.createKnowledgeEntry({
          knowledgeBaseId,
          projectId,
          title: result.title,
          content: result.snippet,
          sourceUrl: result.url,
          sourceType: "web",
          category: this.categorizeTopic(topic),
          tags: this.extractTags(topic, result.title),
          relevanceScore: 50,
          metadata: { topic },
        });
        entries.push(entry);
      }
    }

    return entries;
  }

  private categorizeTopic(topic: string): string {
    const lower = topic.toLowerCase();
    if (lower.includes("ui") || lower.includes("ux") || lower.includes("design")) return "ui-ux";
    if (lower.includes("security") || lower.includes("auth")) return "security";
    if (lower.includes("performance") || lower.includes("optim")) return "performance";
    if (lower.includes("api") || lower.includes("integration")) return "api-design";
    if (lower.includes("test")) return "testing";
    if (lower.includes("seo")) return "seo";
    if (lower.includes("market") || lower.includes("competitor")) return "market-research";
    if (lower.includes("architect") || lower.includes("pattern")) return "architecture";
    if (lower.includes("access")) return "accessibility";
    if (lower.includes("doc")) return "documentation";
    if (lower.includes("tool") || lower.includes("framework")) return "tooling";
    return "best-practices";
  }

  private extractTags(topic: string, title: string): string[] {
    const words = `${topic} ${title}`.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const unique = [...new Set(words)];
    return unique.slice(0, 5);
  }

  async addManualEntry(
    projectId: string,
    data: { title: string; content: string; sourceUrl?: string; category?: string; tags?: string[] }
  ): Promise<KBResearchEntry> {
    let kb = await storage.getKnowledgeBase(projectId);
    if (!kb) {
      const project = await storage.getProject(projectId);
      kb = await storage.createKnowledgeBase({
        projectId,
        name: `${project?.name || "Project"} Knowledge Base`,
        status: "ready",
      });
    }

    const entry = await storage.createKnowledgeEntry({
      knowledgeBaseId: kb.id,
      projectId,
      title: data.title,
      content: data.content,
      summary: data.content.substring(0, 200),
      sourceUrl: data.sourceUrl || null,
      sourceType: data.sourceUrl ? "web" : "manual",
      category: data.category || "general",
      tags: data.tags || [],
      relevanceScore: 70,
      metadata: { addedManually: true },
    });

    const count = await storage.getKnowledgeEntryCount(kb.id);
    await storage.updateKnowledgeBase(kb.id, { entryCount: count });

    this.indices.delete(projectId);

    return entry;
  }

  async stopResearch(projectId: string): Promise<void> {
    const session = this.sessions.get(projectId);
    if (session) {
      session.abortController.abort();
      this.sessions.delete(projectId);
    }
  }

  private buildTFIDFIndex(entries: KBResearchEntry[]): TFIDFIndex {
    const vocabulary = new Set<string>();
    const docTerms = new Map<string, string[]>();

    for (const entry of entries) {
      const text = `${entry.title} ${entry.content} ${(entry.tags || []).join(" ")}`;
      const terms = this.tokenize(text);
      docTerms.set(entry.id, terms);
      for (const term of terms) {
        vocabulary.add(term);
      }
    }

    const idf = new Map<string, number>();
    const N = entries.length;
    for (const term of vocabulary) {
      let df = 0;
      for (const terms of docTerms.values()) {
        if (terms.includes(term)) df++;
      }
      idf.set(term, Math.log((N + 1) / (df + 1)) + 1);
    }

    const entryVectors = new Map<string, Map<string, number>>();
    for (const [id, terms] of docTerms) {
      const tf = new Map<string, number>();
      for (const term of terms) {
        tf.set(term, (tf.get(term) || 0) + 1);
      }
      const vector = new Map<string, number>();
      for (const [term, count] of tf) {
        const tfidf = (count / terms.length) * (idf.get(term) || 0);
        vector.set(term, tfidf);
      }
      entryVectors.set(id, vector);
    }

    return { vocabulary, idf, entryVectors };
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  private cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (const [term, val] of a) {
      normA += val * val;
      const bVal = b.get(term);
      if (bVal) dotProduct += val * bVal;
    }
    for (const val of b.values()) {
      normB += val * val;
    }

    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  async search(projectId: string, query: string, topK: number = 5): Promise<Array<KBResearchEntry & { score: number }>> {
    let index = this.indices.get(projectId);
    if (!index) {
      const kb = await storage.getKnowledgeBase(projectId);
      if (!kb) return [];
      const entries = await storage.getKnowledgeEntries(kb.id, { limit: 1000 });
      if (entries.length === 0) return [];
      index = this.buildTFIDFIndex(entries);
      this.indices.set(projectId, index);
    }

    const queryTerms = this.tokenize(query);
    const queryTF = new Map<string, number>();
    for (const term of queryTerms) {
      queryTF.set(term, (queryTF.get(term) || 0) + 1);
    }
    const queryVector = new Map<string, number>();
    for (const [term, count] of queryTF) {
      const idfVal = index.idf.get(term) || 0;
      queryVector.set(term, (count / queryTerms.length) * idfVal);
    }

    const scores: Array<{ id: string; score: number }> = [];
    for (const [id, vector] of index.entryVectors) {
      const score = this.cosineSimilarity(queryVector, vector);
      if (score > 0) {
        scores.push({ id, score });
      }
    }

    scores.sort((a, b) => b.score - a.score);
    const topIds = scores.slice(0, topK);

    const kb = await storage.getKnowledgeBase(projectId);
    if (!kb) return [];
    const allEntries = await storage.getKnowledgeEntries(kb.id, { limit: 1000 });
    const entryMap = new Map(allEntries.map((e) => [e.id, e]));

    return topIds
      .map(({ id, score }) => {
        const entry = entryMap.get(id);
        if (!entry) return null;
        return { ...entry, score };
      })
      .filter(Boolean) as Array<KBResearchEntry & { score: number }>;
  }

  async getRelevantKnowledge(
    projectId: string,
    prompt: string,
    maxTokens: number = 2000
  ): Promise<string> {
    const results = await this.search(projectId, prompt, 8);
    if (results.length === 0) return "";

    let context = "## PROJECT KNOWLEDGE BASE\nThe following research was gathered for this project:\n\n";
    let tokenEstimate = context.length / 4;

    for (const result of results) {
      const entryText = `### ${result.title}\n${result.summary || result.content.substring(0, 300)}\n${result.sourceUrl ? `Source: ${result.sourceUrl}` : ""}\nRelevance: ${result.score.toFixed(2)}\n\n`;
      const entryTokens = entryText.length / 4;

      if (tokenEstimate + entryTokens > maxTokens) break;
      context += entryText;
      tokenEstimate += entryTokens;
    }

    return context;
  }
}

export const knowledgeBaseService = lazyService(() => KnowledgeBaseService.getInstance());
