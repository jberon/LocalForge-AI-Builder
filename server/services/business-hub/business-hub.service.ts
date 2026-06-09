import { BaseService } from "../../lib/base-service";
import { lazyService } from "../../lib/lazy-service";
import { storage } from "../../storage";
import { getActiveLLMClient, LLM_DEFAULTS } from "../../llm-client";
import { searchWeb, formatSearchResultsForContext } from "../web-search.service";
import { getPhaseExecutives, getExecutivePersona, getAllExecutives, type ExecutivePersona } from "./executive-personas";
import type { BusinessHub, HubActivity, HubDeliverable, ExecutiveId, BusinessHubPhase, Strategy, SourceAttribution } from "@shared/schema";
import { logger } from "../../lib/logger";

interface HubSession {
  hubId: string;
  projectId: string;
  abortController: AbortController;
  sseWriters: Set<SSEWriter>;
  phase: BusinessHubPhase;
  lastActivityAt: number;
}

interface SSEWriter {
  write(event: string, data: unknown): void;
}

const PHASE_ORDER: BusinessHubPhase[] = ["research", "strategy", "marketing", "growth", "finance", "review"];

const PACE_DELAYS: Record<string, number> = {
  careful: 5000,
  balanced: 2000,
  fast: 500,
};

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SSE_WRITERS_PER_SESSION = 20;
const MAX_JSON_PARSE_LENGTH = 100_000;

class BusinessHubService extends BaseService {
  private static instance: BusinessHubService | undefined;
  private sessions = new Map<string, HubSession>();
  private sessionCleanupTimer: ReturnType<typeof setInterval> | null = null;

  private constructor() {
    super("BusinessHubService");
  }

  static getInstance(): BusinessHubService {
    if (!BusinessHubService.instance) {
      BusinessHubService.instance = new BusinessHubService();
    }
    return BusinessHubService.instance;
  }

  destroy(): void {
    for (const session of this.sessions.values()) {
      session.abortController.abort();
    }
    this.sessions.clear();
    if (this.sessionCleanupTimer) {
      clearInterval(this.sessionCleanupTimer);
      this.sessionCleanupTimer = null;
    }
  }

  protected async doInitialize(): Promise<void> {
    this.sessionCleanupTimer = setInterval(() => this.cleanupStaleSessions(), 60_000);
  }
  protected async doShutdown(): Promise<void> {
    const activeHubIds = Array.from(this.sessions.values()).map(s => s.hubId);
    await Promise.all(activeHubIds.map(hubId =>
      storage.updateBusinessHub(hubId, { status: "paused" }).catch(err => {
        logger.debug("[business-hub] Failed to persist paused status on shutdown", { hubId, error: String(err) });
      })
    ));
    this.destroy();
  }

  private cleanupStaleSessions(): void {
    const now = Date.now();
    for (const [projectId, session] of this.sessions) {
      if (!session.abortController.signal.aborted && (now - session.lastActivityAt) > SESSION_TTL_MS) {
        session.abortController.abort();
        this.sessions.delete(projectId);
        logger.info("[business-hub] Cleaned up stale session", { projectId });
        storage.getBusinessHub(projectId).then(hub => {
          if (hub && hub.status === "running") {
            storage.updateBusinessHub(hub.id, { status: "paused" });
          }
        }).catch(err => {
          logger.debug("[business-hub] Failed to update stale session status in storage", { projectId, error: String(err) });
        });
      }
    }
  }

  getSession(projectId: string): HubSession | undefined {
    return this.sessions.get(projectId);
  }

  addSSEWriter(projectId: string, writer: SSEWriter): void {
    const session = this.sessions.get(projectId);
    if (session) {
      if (session.sseWriters.size >= MAX_SSE_WRITERS_PER_SESSION) {
        const oldest = session.sseWriters.values().next().value;
        if (oldest) session.sseWriters.delete(oldest);
        logger.warn("[business-hub] SSE writer limit reached, evicted oldest", { projectId });
      }
      session.sseWriters.add(writer);
    }
  }

  removeSSEWriter(projectId: string, writer: SSEWriter): void {
    const session = this.sessions.get(projectId);
    if (session) {
      session.sseWriters.delete(writer);
    }
  }

  private broadcast(session: HubSession, event: string, data: unknown): void {
    const staleWriters: SSEWriter[] = [];
    for (const writer of session.sseWriters) {
      try {
        writer.write(event, data);
      } catch {
        staleWriters.push(writer);
      }
    }
    for (const writer of staleWriters) {
      session.sseWriters.delete(writer);
    }
  }

  async startSession(projectId: string, budget: number, config?: Record<string, unknown>, serperApiKey?: string): Promise<BusinessHub> {
    if (this.sessions.has(projectId)) {
      throw new Error("Business hub session already running for this project");
    }

    let hub = await storage.getBusinessHub(projectId);
    if (!hub) {
      hub = await storage.createBusinessHub({
        projectId,
        budget,
        budgetSpent: 0,
        status: "running",
        strategy: {},
        config: config || {},
        iteration: 0,
      });
    } else {
      hub = await storage.updateBusinessHub(hub.id, {
        status: "running",
        budget,
        config: config || hub.config,
      }) || hub;
    }

    const abortController = new AbortController();
    const session: HubSession = {
      hubId: hub.id,
      projectId,
      abortController,
      sseWriters: new Set(),
      phase: "research",
      lastActivityAt: Date.now(),
    };

    this.sessions.set(projectId, session);

    this.runLoop(session, serperApiKey || "").catch(err => {
      if (!abortController.signal.aborted) {
        logger.error("Business hub loop error", { projectId, error: String(err) });
      }
    });

    return hub;
  }

  async stopSession(projectId: string): Promise<void> {
    const session = this.sessions.get(projectId);
    if (!session) return;

    session.abortController.abort();
    this.sessions.delete(projectId);

    const hub = await storage.getBusinessHub(projectId);
    if (hub) {
      await storage.updateBusinessHub(hub.id, { status: "paused" });
    }

    this.broadcast(session, "stopped", { projectId });
  }

  private async runLoop(session: HubSession, serperApiKey: string): Promise<void> {
    const signal = session.abortController.signal;
    const hub = await storage.getBusinessHub(session.projectId);
    if (!hub) return;

    const project = await storage.getProject(session.projectId);
    if (!project) return;

    const config = (hub.config || {}) as Record<string, unknown>;
    const pace = (config.pace as string) || "balanced";
    const maxIterations = (config.maxIterations as number) || 10;

    let iteration = hub.iteration || 0;

    while (!signal.aborted && iteration < maxIterations) {
      if (hub.budgetSpent >= hub.budget) {
        logger.info("Business hub budget exhausted", { projectId: session.projectId, spent: hub.budgetSpent, budget: hub.budget });
        break;
      }

      iteration++;
      session.lastActivityAt = Date.now();
      this.broadcast(session, "iteration_start", { iteration });

      await storage.updateBusinessHub(hub.id, { iteration, status: "running" });

      for (const phase of PHASE_ORDER) {
        if (signal.aborted) break;
        if (hub.budgetSpent >= hub.budget) break;

        session.phase = phase;
        session.lastActivityAt = Date.now();
        this.broadcast(session, "phase_change", { phase, iteration });

        try {
          await this.runPhase(session, hub, project, phase, iteration, serperApiKey);
        } catch (err) {
          if (signal.aborted) break;
          logger.error("Business hub phase error", { phase, projectId: session.projectId, error: String(err) });
          this.broadcast(session, "phase_error", { phase, error: String(err) });
        }

        const delay = PACE_DELAYS[pace] || 2000;
        await this.sleep(delay, signal);
      }

      this.broadcast(session, "iteration_complete", { iteration });
    }

    const budgetExhausted = hub.budgetSpent >= hub.budget;

    if (!signal.aborted) {
      if (budgetExhausted) {
        await storage.updateBusinessHub(hub.id, { status: "paused", iteration });
        this.broadcast(session, "budget_exhausted", { spent: hub.budgetSpent, budget: hub.budget, totalIterations: iteration });
      } else {
        await storage.updateBusinessHub(hub.id, { status: "idle", iteration });
        this.broadcast(session, "complete", { totalIterations: iteration });
      }
      this.sessions.delete(session.projectId);
    }
  }

  private async runPhase(
    session: HubSession,
    hub: BusinessHub,
    project: { name: string; description?: string; generatedCode?: string | null },
    phase: BusinessHubPhase,
    iteration: number,
    serperApiKey: string
  ): Promise<void> {
    const executiveIds = getPhaseExecutives(phase);
    const strategy = (hub.strategy || {}) as Strategy;
    const budget = hub.budget;
    let budgetSpent = hub.budgetSpent;
    let budgetRemaining = budget - budgetSpent;

    const recentActivities = await storage.getHubActivities(hub.id, 10);
    const existingDeliverables = await storage.getHubDeliverables(hub.id);
    const goals = await storage.getHubGoals(hub.id);

    const activityContext = recentActivities.length > 0
      ? `\nRecent team activities:\n${recentActivities.map(a => `- [${a.executiveId}] ${a.action}`).join("\n")}`
      : "";

    const deliverableContext = existingDeliverables.length > 0
      ? `\nExisting deliverables:\n${existingDeliverables.map(d => `- [${d.type}] ${d.title} (${d.status})`).join("\n")}`
      : "";

    let goalContext = "";
    if (goals.length > 0) {
      const total = goals.length;
      const complete = goals.filter(g => g.status === "complete").length;
      const inProgress = goals.filter(g => g.status === "in_progress").length;
      const notStarted = goals.filter(g => g.status === "not_started").length;
      const progressPct = Math.round((complete / total) * 100);
      goalContext = `\nBusiness Goals & KPIs (${progressPct}% complete — ${complete}/${total} done, ${inProgress} active, ${notStarted} pending):\n`;
      goalContext += goals.map(g => {
        const priorityTag = g.priority === "high" ? "[HIGH]" : g.priority === "low" ? "[LOW]" : "";
        const statusTag = g.status === "complete" ? "[DONE]" : g.status === "in_progress" ? "[ACTIVE]" : "[TODO]";
        return `- ${statusTag}${priorityTag} ${g.title}${g.description ? ` — ${g.description}` : ""}`;
      }).join("\n");
      goalContext += "\nAlign your analysis and recommendations with these goals. Prioritize work that advances incomplete high-priority goals.";
    }

    const strategyContext = strategy.businessModel
      ? `\nCurrent strategy:\n- Business Model: ${strategy.businessModel}\n- Target Audience: ${strategy.targetAudience || "TBD"}\n- Value Prop: ${strategy.valueProposition || "TBD"}\n- Channels: ${(strategy.keyChannels || []).join(", ") || "TBD"}\n- Pricing: ${strategy.pricingApproach || "TBD"}`
      : "";

    let webContext = "";
    let webSources: SourceAttribution[] = [];
    const hubConfig = (hub.config || {}) as Record<string, unknown>;
    const webSearchEnabled = hubConfig.webSearchEnabled !== false;
    const searchablePhases: BusinessHubPhase[] = ["research", "strategy", "marketing", "growth", "finance"];
    if (searchablePhases.includes(phase) && serperApiKey && webSearchEnabled) {
      try {
        const queries = this.getPhaseSearchQueries(project, phase, strategy);
        if (queries.length > 0) {
          const results = await Promise.all(
            queries.map(q => searchWeb(q, serperApiKey))
          );
          const validResults = results.filter(r => r.success).flatMap(r => r.results);
          if (validResults.length > 0) {
            webSources = validResults
              .filter(r => /^https?:\/\//i.test(r.url))
              .map(r => ({
                url: r.url,
                title: r.title,
                snippet: r.snippet,
                type: phase === "research"
                  ? "competitor-site" as const
                  : phase === "strategy" || phase === "finance"
                    ? "market-data" as const
                    : "web-search" as const,
              }));
            const phaseLabel = phase === "research" ? "Competitor & Market Research"
              : phase === "strategy" ? "Market Sizing & Benchmark Data"
              : phase === "marketing" ? "Marketing Channel Research"
              : phase === "growth" ? "Growth Strategy Research"
              : "Financial Benchmark Data";
            webContext = `\n\n${phaseLabel} (from live web search — cite these sources in your analysis):\n${validResults.map((r, i) => `[${i + 1}] ${r.title}: ${r.snippet} (Source: ${r.url})`).join("\n")}`;
          }
        }
      } catch (err) {
        logger.warn("Web search failed during business hub phase", { phase, error: String(err) });
      }
    }

    const dispatched = executiveIds.map(execId => {
      const persona = getExecutivePersona(execId);
      this.broadcast(session, "executive_working", {
        executiveId: execId,
        name: persona.name,
        title: persona.title,
        phase,
      });

      const prompt = this.buildPhasePrompt(
        persona, phase, project, strategy, budget, budgetSpent, budgetRemaining,
        activityContext, deliverableContext, strategyContext, webContext, goalContext, iteration
      );

      session.lastActivityAt = Date.now();
      return this.callLLM(prompt, persona.systemPrompt, session.abortController.signal)
        .then(response => ({ execId, persona, response: response as string | null, error: null as unknown }))
        .catch(error => ({ execId, persona, response: null as string | null, error: error as unknown }));
    });

    const phaseResults = await Promise.all(dispatched);
    session.lastActivityAt = Date.now();

    for (const { execId, persona, response, error } of phaseResults) {
      if (session.abortController.signal.aborted) break;

      if (error || response === null) {
        logger.warn("Executive LLM call failed during business hub phase", { phase, executiveId: execId, error: String(error) });
        this.broadcast(session, "executive_complete", {
          executiveId: execId,
          phase,
          action: "Analysis could not be completed",
          summary: "",
        });
        continue;
      }

      const parsed = this.parseJSON(response);

      if (parsed) {
        if (parsed.action) {
          await storage.createHubActivity({
            hubId: hub.id,
            executiveId: execId,
            phase,
            action: parsed.action || `${persona.title} completed ${phase} analysis`,
            result: parsed,
            budgetAllocated: parsed.budgetAllocated || 0,
            budgetSpent: parsed.budgetSpent || 0,
            category: parsed.category || null,
          });
        }

        if (parsed.deliverable) {
          const dataOrigin = webSources.length > 0 ? "web-researched" : "ai-only";
          const deliverable = await storage.createHubDeliverable({
            hubId: hub.id,
            type: parsed.deliverable.type || "competitor-analysis",
            title: parsed.deliverable.title || `${phase} deliverable`,
            content: parsed.deliverable.content || response,
            executiveId: execId,
            status: "draft",
            sources: webSources,
            dataOrigin,
          });
          this.broadcast(session, "deliverable_created", {
            id: deliverable.id,
            type: deliverable.type,
            title: deliverable.title,
            executiveId: execId,
            dataOrigin,
            sourceCount: webSources.length,
          });
        }

        if (parsed.strategyUpdate && phase === "strategy") {
          const updatedStrategy = {
            ...strategy,
            ...parsed.strategyUpdate,
            iteration,
          };
          await storage.updateBusinessHub(hub.id, { strategy: updatedStrategy });
          hub.strategy = updatedStrategy;
        }

        if (parsed.budgetSpent && parsed.budgetSpent > 0) {
          const cappedSpend = Math.round(Math.min(parsed.budgetSpent, budgetRemaining) * 100) / 100;
          if (cappedSpend <= 0) continue;
          budgetSpent = Math.round((budgetSpent + cappedSpend) * 100) / 100;
          budgetRemaining = Math.round((budget - budgetSpent) * 100) / 100;
          await storage.updateBusinessHub(hub.id, { budgetSpent });
          hub.budgetSpent = budgetSpent;
          this.broadcast(session, "budget_update", {
            spent: budgetSpent,
            remaining: budgetRemaining,
            total: budget,
          });
        }

        this.broadcast(session, "executive_complete", {
          executiveId: execId,
          phase,
          action: parsed.action || "Analysis complete",
          summary: parsed.summary || "",
        });
      }
    }
  }

  private getPhaseSearchQueries(
    project: { name: string; description?: string },
    phase: BusinessHubPhase,
    strategy: Strategy
  ): string[] {
    const appDesc = project.description || project.name;
    const audience = strategy.targetAudience || "";
    const model = strategy.businessModel || "";

    switch (phase) {
      case "research":
        return [
          `${appDesc} competitors comparison features pricing 2025`,
          `${appDesc} market size TAM SAM SOM 2025`,
          `${appDesc} industry trends growth rate analysis`,
        ];
      case "strategy":
        return [
          `${appDesc} ${model || "SaaS"} business model benchmarks revenue`,
          `${appDesc} TAM SAM SOM market sizing data ${audience}`,
          `${model || "app"} pricing benchmarks ${appDesc} category 2025`,
        ];
      case "marketing":
        return [
          `${appDesc} marketing channels customer acquisition cost ${audience}`,
          `${appDesc} content marketing SEO strategy examples`,
        ];
      case "growth":
        return [
          `${appDesc} growth hacking strategies user acquisition 2025`,
          `${appDesc} viral loop referral program benchmarks`,
        ];
      case "finance":
        return [
          `${appDesc} ${model || "SaaS"} unit economics benchmarks LTV CAC`,
        ];
      default:
        return [];
    }
  }

  private buildPhasePrompt(
    persona: ExecutivePersona,
    phase: BusinessHubPhase,
    project: { name: string; description?: string },
    strategy: Strategy,
    budget: number,
    budgetSpent: number,
    budgetRemaining: number,
    activityContext: string,
    deliverableContext: string,
    strategyContext: string,
    webContext: string,
    goalContext: string,
    iteration: number
  ): string {
    const budgetDisplay = `$${(budget / 100).toFixed(2)}`;
    const spentDisplay = `$${(budgetSpent / 100).toFixed(2)}`;
    const remainingDisplay = `$${(budgetRemaining / 100).toFixed(2)}`;

    const sourceInstruction = webContext
      ? `\nIMPORTANT: You have real web research data below. Use it to ground your analysis with actual competitor names, real pricing data, and specific market figures. Cite source URLs using [Source: URL] format in your deliverable content so the user can verify claims. Clearly distinguish between facts from web research and your own AI reasoning.`
      : "";

    const phaseInstructions: Record<string, string> = {
      research: `Analyze the app "${project.name}" and its market. ${project.description ? `App description: ${project.description}` : ""}
Research: Who are the competitors? What's the market size? Who is the target audience? What business models work in this space?
${webContext}${sourceInstruction}

When producing a competitor-analysis deliverable, use this structure:
## Competitor Landscape
| Competitor | Key Features | Pricing | Strengths | Weaknesses |
|---|---|---|---|---|
(Fill with REAL competitor data from web research when available)

## Market Sizing
- TAM (Total Addressable Market): ...
- SAM (Serviceable Available Market): ...
- SOM (Serviceable Obtainable Market): ...

## Target Audience Profile
...`,

      strategy: `Based on research, define or refine the business strategy for "${project.name}".
Decide on: business model (freemium/subscription/one-time/marketplace), target audience, value proposition, competitive positioning, and pricing approach.
Output a "strategyUpdate" object with fields: businessModel, targetAudience, valueProposition, competitiveAdvantage, pricingApproach, keyChannels (array).
${webContext}${sourceInstruction}

Use any market sizing and pricing benchmark data to justify your strategy choices with real numbers.`,

      marketing: `Create actionable marketing plans for "${project.name}".
Budget remaining: ${remainingDisplay} total. Create ACTUAL marketing copy and plans — not just descriptions of what to do.
Produce a deliverable: marketing copy, social media plan, launch plan, or brand guidelines. Include specific copy that's ready to use.
${webContext}${sourceInstruction}`,

      growth: `Design growth experiments and user acquisition strategy for "${project.name}".
Budget remaining: ${remainingDisplay}. Focus on the highest-ROI channels for this budget level.
Create specific experiment proposals with hypothesis, metric, budget, and timeline. Produce a growth roadmap or SEO strategy deliverable.
${webContext}${sourceInstruction}`,

      finance: `Review the budget allocation and financial projections for "${project.name}".
Total budget: ${budgetDisplay}. Spent: ${spentDisplay}. Remaining: ${remainingDisplay}.
Recommend how to allocate the remaining budget. Create a financial projection deliverable if one doesn't exist.
Be specific with dollar amounts and expected returns.
${webContext}${sourceInstruction}

Use benchmark data (LTV, CAC, conversion rates) from web research when available to ground projections in real industry figures.`,

      review: `Review the overall progress of the business strategy for "${project.name}".
Iteration: ${iteration}. Budget: ${budgetDisplay} total, ${spentDisplay} spent.
${strategyContext}
${deliverableContext}
${activityContext}
Assess: Is the strategy sound? Are we spending wisely? What should change? Should we continue or pause?
Provide a summary and recommendation.`,
    };

    return `You are acting as ${persona.name}, ${persona.title} for the app "${project.name}".

CURRENT PHASE: ${phase.toUpperCase()} (Iteration ${iteration})
BUDGET: Total ${budgetDisplay} | Spent ${spentDisplay} | Remaining ${remainingDisplay}
${strategyContext}
${activityContext}
${deliverableContext}
${goalContext}

TASK:
${phaseInstructions[phase] || "Provide your analysis."}

Respond in JSON with this structure:
{
  "action": "One-line summary of what you did",
  "summary": "2-3 sentence explanation of your analysis and recommendations",
  "category": "market-research|advertising|content|analytics|pricing|partnerships|tools|other",
  "budgetAllocated": 0,
  "budgetSpent": 0,
  "strategyUpdate": null | { "businessModel": "...", "targetAudience": "...", "valueProposition": "...", "competitiveAdvantage": "...", "pricingApproach": "...", "keyChannels": ["..."] },
  "deliverable": null | { "type": "marketing-copy|pricing-strategy|launch-plan|ad-campaign|competitor-analysis|growth-roadmap|brand-guidelines|press-release|social-media-plan|financial-projection|seo-strategy|partnership-proposal", "title": "...", "content": "Full deliverable text here — make it detailed and ready to use" }
}

Important: Only include "deliverable" when you have produced a substantial, ready-to-use artifact. Not every response needs a deliverable. Only include "strategyUpdate" during the strategy phase. Only include non-zero "budgetSpent" if recommending actual spend.`;
  }

  private async callLLM(prompt: string, systemPrompt: string, signal: AbortSignal): Promise<string> {
    if (signal.aborted) throw new Error("Operation cancelled");

    try {
      const { client, isCloud } = getActiveLLMClient();
      const model = isCloud ? "gpt-4o-mini" : "local-model";

      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
      });

      return response.choices[0]?.message?.content || "";
    } catch (err) {
      if (signal.aborted) throw new Error("Operation cancelled");
      throw err;
    }
  }

  private parseJSON(text: string): Record<string, any> | null {
    if (!text || text.length > MAX_JSON_PARSE_LENGTH) {
      if (text && text.length > MAX_JSON_PARSE_LENGTH) {
        logger.warn("[business-hub] LLM response too large to parse", { length: text.length });
      }
      return null;
    }

    const fencedMatch = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (fencedMatch) {
      try {
        return JSON.parse(fencedMatch[1]);
      } catch (err) {
        logger.debug("[business-hub] Fenced JSON parse failed, trying alternatives", { error: String(err) });
      }
    }

    const candidates = this.extractBalancedJSON(text);
    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate);
      } catch {
        try {
          const repaired = candidate
            .replace(/,\s*}/g, "}")
            .replace(/,\s*]/g, "]");
          return JSON.parse(repaired);
        } catch (err) {
          logger.debug("[business-hub] JSON candidate parse failed", { candidateLength: candidate.length, error: String(err) });
        }
      }
    }

    logger.warn("[business-hub] Failed to parse LLM JSON response", { textLength: text.length });
    return null;
  }

  private extractBalancedJSON(text: string): string[] {
    const results: string[] = [];
    let i = 0;
    while (i < text.length) {
      if (text[i] === "{") {
        let depth = 0;
        let inString = false;
        let escape = false;
        let j = i;
        for (; j < text.length; j++) {
          const ch = text[j];
          if (escape) { escape = false; continue; }
          if (ch === "\\") { escape = true; continue; }
          if (ch === '"') { inString = !inString; continue; }
          if (inString) continue;
          if (ch === "{") depth++;
          else if (ch === "}") {
            depth--;
            if (depth === 0) {
              results.push(text.substring(i, j + 1));
              break;
            }
          }
        }
        i = j + 1;
      } else {
        i++;
      }
    }
    return results;
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }
}

export const businessHubService = lazyService(() => BusinessHubService.getInstance());
