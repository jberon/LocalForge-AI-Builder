import { randomUUID } from "crypto";
import { db } from "../db";
import { 
  dreamTeamMembers, 
  activityLogs, 
  businessCases, 
  projectReadmes,
  CORE_DREAM_TEAM,
  type DreamTeamMember,
  type ActivityLogEntry,
  type BusinessCase,
  type ProjectReadme,
} from "@shared/schema";
import { eq, desc } from "drizzle-orm";
import { streamCompletion } from "../llm-client";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmSpecialistAnalysisSchema, llmBusinessCaseSchema } from "../lib/llm-response-schemas";
import {
  SPECIALIST_CREATION_PROMPT,
  BUSINESS_CASE_PROMPT,
  README_PROMPT,
  TEAM_COMPOSITION_ANALYST_SYSTEM,
  MARTY_PERSONA_SYSTEM,
  MARTIN_PERSONA_SYSTEM,
} from "../prompts/dream-team";
import { logger } from "../lib/logger";

export interface DreamTeamConfig {
  endpoint: string;
  reasoningModel: string;
  temperature?: number;
}

export interface TeamActivity {
  member: DreamTeamMember;
  action: ActivityLogEntry["action"];
  content: string;
  metadata?: Record<string, unknown>;
}

export class DreamTeamService {
  private config: DreamTeamConfig;
  private coreTeam: DreamTeamMember[] = CORE_DREAM_TEAM;
  
  constructor(config: DreamTeamConfig) {
    this.config = config;
  }

  getCoreTeam(): DreamTeamMember[] {
    return this.coreTeam;
  }

  getMemberById(id: string): DreamTeamMember | undefined {
    return this.coreTeam.find(m => m.id === id);
  }

  getRequiredMemberById(id: string): DreamTeamMember {
    const member = this.getMemberById(id);
    if (!member) {
      throw new Error(`[DreamTeam] Required team member not found: "${id}". Valid IDs: ${this.coreTeam.map(m => m.id).join(", ")}`);
    }
    return member;
  }

  getMemberByRole(role: string): DreamTeamMember | undefined {
    return this.coreTeam.find(m => m.role === role);
  }

  async logActivity(
    projectId: string,
    activity: TeamActivity
  ): Promise<ActivityLogEntry> {
    const entry: ActivityLogEntry = {
      id: randomUUID(),
      projectId,
      teamMemberId: activity.member.id,
      teamMemberName: activity.member.name,
      action: activity.action,
      content: activity.content,
      metadata: activity.metadata,
      timestamp: Date.now(),
    };

    if (db) {
      await db.insert(activityLogs).values(entry);
    }
    return entry;
  }

  async getActivityLog(projectId: string, limit = 50): Promise<ActivityLogEntry[]> {
    if (!db) return [];
    
    const logs = await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.projectId, projectId))
      .orderBy(desc(activityLogs.timestamp))
      .limit(limit);
    
    return logs.map(log => ({
      ...log,
      action: log.action as ActivityLogEntry["action"],
      metadata: log.metadata as Record<string, unknown> | undefined,
    }));
  }

  async analyzeAndCreateSpecialists(
    projectId: string,
    businessCase: BusinessCase,
    onThinking?: (content: string) => void,
    signal?: AbortSignal
  ): Promise<DreamTeamMember[]> {
    const marty = this.getRequiredMemberById("marty");
    
    await this.logActivity(projectId, {
      member: marty,
      action: "thinking",
      content: "Analyzing business case to determine if specialists are needed...",
    });

    const prompt = SPECIALIST_CREATION_PROMPT.replace(
      "{businessCase}",
      JSON.stringify({
        appName: businessCase.appName,
        industry: businessCase.industry,
        problemStatement: businessCase.problemStatement,
        targetAudience: businessCase.targetAudience,
        coreFeatures: businessCase.coreFeatures,
        techStack: businessCase.techStack,
      }, null, 2)
    );

    try {
      const response = await streamCompletion(
        {
          endpoint: this.config.endpoint,
          model: this.config.reasoningModel,
          temperature: this.config.temperature || 0.3,
        },
        {
          systemPrompt: TEAM_COMPOSITION_ANALYST_SYSTEM,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 2000,
          onChunk: onThinking,
          signal,
        }
      );

      const parseResult = safeParseJSON(response, llmSpecialistAnalysisSchema);
      if (!parseResult.success) {
        return [];
      }

      const result = parseResult.data;
      
      if (!result.needsSpecialists || !result.specialists?.length) {
        await this.logActivity(projectId, {
          member: marty,
          action: "deciding",
          content: `Core team is sufficient. ${result.teamStrategy || ""}`,
        });
        return [];
      }

      const specialists: DreamTeamMember[] = [];
      const specialistColors = ["amber", "cyan", "rose", "lime", "violet"];
      const specialistAvatars = ["star", "lightbulb", "zap", "target", "gem"];

      for (let i = 0; i < result.specialists.length; i++) {
        const spec = result.specialists[i];
        const specialist: DreamTeamMember = {
          id: randomUUID(),
          name: spec.name,
          title: spec.title,
          role: "specialist",
          avatar: specialistAvatars[i % specialistAvatars.length],
          color: specialistColors[i % specialistColors.length],
          expertise: spec.expertise || [],
          personality: spec.personality ?? "",
          catchphrase: spec.catchphrase,
          isCore: false,
          createdForProject: projectId,
        };

        if (db) {
          await db.insert(dreamTeamMembers).values({
            ...specialist,
            expertise: specialist.expertise,
            isCore: "false",
          });
        }

        specialists.push(specialist);

        await this.logActivity(projectId, {
          member: marty,
          action: "deciding",
          content: `Recruited ${specialist.name} (${specialist.title}) - ${spec.reasoning}`,
          metadata: { specialist },
        });
      }

      await this.logActivity(projectId, {
        member: marty,
        action: "collaborating",
        content: result.teamStrategy ?? "",
      });

      return specialists;
    } catch (error) {
      logger.error("Failed to analyze specialists", {}, error as Error);
      return [];
    }
  }

  async generateBusinessCase(
    projectId: string,
    userRequest: string,
    context?: string,
    onThinking?: (content: string) => void,
    signal?: AbortSignal
  ): Promise<BusinessCase | null> {
    const marty = this.getRequiredMemberById("marty");

    await this.logActivity(projectId, {
      member: marty,
      action: "thinking",
      content: `Analyzing request: "${userRequest.slice(0, 100)}..."`,
    });

    const prompt = BUSINESS_CASE_PROMPT
      .replace("{request}", userRequest)
      .replace("{context}", context || "Initial project creation");

    try {
      const response = await streamCompletion(
        {
          endpoint: this.config.endpoint,
          model: this.config.reasoningModel,
          temperature: this.config.temperature || 0.4,
        },
        {
          systemPrompt: MARTY_PERSONA_SYSTEM,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 3000,
          onChunk: onThinking,
          signal,
        }
      );

      const parseResult = safeParseJSON(response, llmBusinessCaseSchema);
      if (!parseResult.success) {
        return null;
      }

      const parsed = parseResult.data;
      const now = Date.now();

      const businessCase: BusinessCase = {
        id: randomUUID(),
        projectId,
        version: 1,
        appName: parsed.appName ?? "",
        tagline: parsed.tagline || undefined,
        problemStatement: parsed.problemStatement || userRequest,
        targetAudience: parsed.targetAudience ?? "",
        valueProposition: parsed.valueProposition ?? "",
        industry: parsed.industry,
        competitors: parsed.competitors,
        differentiators: parsed.differentiators,
        coreFeatures: parsed.coreFeatures as unknown as BusinessCase["coreFeatures"],
        futureFeatures: parsed.futureFeatures,
        techStack: parsed.techStack,
        integrations: [],
        monetization: parsed.monetization,
        pricingModel: parsed.pricingModel,
        status: "draft",
        createdAt: now,
        updatedAt: now,
      };

      if (db) {
        await db.insert(businessCases).values({
          ...businessCase,
          competitors: businessCase.competitors,
          differentiators: businessCase.differentiators,
          coreFeatures: businessCase.coreFeatures,
          futureFeatures: businessCase.futureFeatures,
          techStack: businessCase.techStack,
          integrations: businessCase.integrations,
        });
      }

      await this.logActivity(projectId, {
        member: marty,
        action: "deciding",
        content: `Created business case for "${businessCase.appName}" - ${businessCase.tagline || businessCase.valueProposition}`,
        metadata: { businessCaseId: businessCase.id },
      });

      return businessCase;
    } catch (error) {
      logger.error("Failed to generate business case", {}, error as Error);
      return null;
    }
  }

  async getBusinessCase(projectId: string): Promise<BusinessCase | null> {
    if (!db) return null;
    
    const cases = await db
      .select()
      .from(businessCases)
      .where(eq(businessCases.projectId, projectId))
      .orderBy(desc(businessCases.version))
      .limit(1);

    if (cases.length === 0) return null;

    const c = cases[0];
    return {
      ...c,
      version: Number(c.version),
      tagline: c.tagline || undefined,
      industry: c.industry || undefined,
      competitors: (c.competitors as string[]) || [],
      differentiators: (c.differentiators as string[]) || [],
      coreFeatures: (c.coreFeatures as BusinessCase["coreFeatures"]) || [],
      futureFeatures: (c.futureFeatures as string[]) || [],
      techStack: (c.techStack as string[]) || [],
      integrations: (c.integrations as string[]) || [],
      monetization: c.monetization || undefined,
      pricingModel: c.pricingModel || undefined,
      status: c.status as BusinessCase["status"],
      createdAt: Number(c.createdAt),
      updatedAt: Number(c.updatedAt),
    };
  }

  async generateReadme(
    projectId: string,
    businessCase: BusinessCase,
    onThinking?: (content: string) => void,
    signal?: AbortSignal
  ): Promise<ProjectReadme | null> {
    const martin = this.getRequiredMemberById("martin");

    await this.logActivity(projectId, {
      member: martin,
      action: "building",
      content: "Generating project README...",
    });

    const featuresStr = businessCase.coreFeatures
      .map(f => `- ${f.name}: ${f.description}`)
      .join("\n");

    const prompt = README_PROMPT
      .replace("{appName}", businessCase.appName)
      .replace("{description}", businessCase.valueProposition)
      .replace("{features}", featuresStr)
      .replace("{techStack}", (businessCase.techStack || []).join(", "));

    try {
      const content = await streamCompletion(
        {
          endpoint: this.config.endpoint,
          model: this.config.reasoningModel,
          temperature: 0.5,
        },
        {
          systemPrompt: MARTIN_PERSONA_SYSTEM,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 2000,
          onChunk: onThinking,
          signal,
        }
      );

      const now = Date.now();
      const readme: ProjectReadme = {
        id: randomUUID(),
        projectId,
        version: 1,
        content,
        sections: {
          overview: businessCase.valueProposition,
          features: featuresStr,
          installation: "npm install",
          usage: "npm run dev",
          techStack: (businessCase.techStack || []).join(", "),
        },
        generatedBy: martin.name,
        createdAt: now,
        updatedAt: now,
      };

      if (db) {
        await db.insert(projectReadmes).values({
          ...readme,
          sections: readme.sections,
        });
      }

      await this.logActivity(projectId, {
        member: martin,
        action: "building",
        content: "README.md generated successfully",
        metadata: { readmeId: readme.id },
      });

      return readme;
    } catch (error) {
      logger.error("Failed to generate README", {}, error as Error);
      return null;
    }
  }

  async getReadme(projectId: string): Promise<ProjectReadme | null> {
    if (!db) return null;
    
    const readmes = await db
      .select()
      .from(projectReadmes)
      .where(eq(projectReadmes.projectId, projectId))
      .orderBy(desc(projectReadmes.version))
      .limit(1);

    if (readmes.length === 0) return null;

    const r = readmes[0];
    return {
      ...r,
      version: Number(r.version),
      sections: r.sections as ProjectReadme["sections"],
      createdAt: Number(r.createdAt),
      updatedAt: Number(r.updatedAt),
    };
  }

  async getProjectSpecialists(projectId: string): Promise<DreamTeamMember[]> {
    if (!db) return [];
    
    const specialists = await db
      .select()
      .from(dreamTeamMembers)
      .where(eq(dreamTeamMembers.createdForProject, projectId));

    return specialists.map(s => ({
      ...s,
      role: s.role as DreamTeamMember["role"],
      expertise: (s.expertise as string[]) || [],
      isCore: s.isCore === "true",
      createdForProject: s.createdForProject || undefined,
      inspiration: s.inspiration || undefined,
      catchphrase: s.catchphrase || undefined,
    }));
  }

  async getFullTeam(projectId: string): Promise<{
    core: DreamTeamMember[];
    specialists: DreamTeamMember[];
  }> {
    const specialists = await this.getProjectSpecialists(projectId);
    return {
      core: this.coreTeam,
      specialists,
    };
  }
}

export function createDreamTeamService(config: DreamTeamConfig): DreamTeamService {
  return new DreamTeamService(config);
}
