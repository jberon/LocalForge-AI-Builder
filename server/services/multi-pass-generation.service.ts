import logger from "../lib/logger";
import { BaseService } from "../lib/base-service";
import { M4_PRO_OPTIMIZED } from "../lib/m4-pro-config";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmMultiPassPlanSchema, llmMultiPassReviewSchema } from "../lib/llm-response-schemas";

type GenerateFunction = (systemPrompt: string, userPrompt: string) => Promise<string>;

interface MultiPassConfig {
  enablePlanPass: boolean;
  enableReviewPass: boolean;
  maxReviewFixAttempts: number;
}

interface PlanResult {
  components: string[];
  stateManagement: string;
  dataFlow: string;
  uiStructure: string;
  keyFeatures: string[];
}

interface ReviewFinding {
  type: "bug" | "missing-feature" | "ux-issue" | "code-quality";
  severity: "critical" | "major" | "minor";
  description: string;
  suggestedFix: string;
  lineReference?: string;
}

interface ReviewResult {
  findings: ReviewFinding[];
  overallScore: number;
  passesMinimumQuality: boolean;
}

interface MultiPassResult {
  finalCode: string;
  plan: PlanResult | null;
  review: ReviewResult | null;
  passesUsed: number;
  improvements: string[];
}

const DEFAULT_CONFIG: MultiPassConfig = {
  enablePlanPass: true,
  enableReviewPass: true,
  maxReviewFixAttempts: M4_PRO_OPTIMIZED.qualityBoost.enabled ? M4_PRO_OPTIMIZED.qualityBoost.maxReviewFixAttempts : 1,
};

const PLAN_PASS_PROMPT = `You are an expert software architect. Analyze the user's request and output a structured JSON plan for building the application.

Your plan must identify:
- Component breakdown: list of React components needed
- State management approach: how state will be organized
- Data flow: how data moves between components
- UI structure: layout and visual hierarchy
- Key features: the main features to implement

OUTPUT FORMAT: Respond with valid JSON only. No markdown, no code blocks, no explanation.

{
  "components": ["ComponentA", "ComponentB"],
  "stateManagement": "Description of state management approach",
  "dataFlow": "Description of how data flows between components",
  "uiStructure": "Description of the UI layout and structure",
  "keyFeatures": ["feature1", "feature2"]
}`;

const CODE_PASS_PROMPT = `You are an expert React developer. Generate complete, production-ready React code based on the provided plan.

Follow the plan closely for:
- Component structure and breakdown
- State management approach
- Data flow patterns
- UI structure and layout
- All key features listed

Generate the complete code with all components. Use modern React patterns (hooks, functional components).
Output ONLY the code. No explanations before or after.`;

const REVIEW_PASS_PROMPT = `You are a senior developer performing a thorough code review. Review the generated code against the original user request.

Evaluate the code for:
1. Bugs: syntax errors, logic errors, runtime issues
2. Missing features: features requested but not implemented
3. UX issues: poor user experience, accessibility problems, missing feedback
4. Code quality: readability, maintainability, best practices

Be critical but fair. Score the code 0-100 based on overall quality and completeness.

OUTPUT FORMAT: Respond with valid JSON only. No markdown, no code blocks.

{
  "findings": [
    {
      "type": "bug|missing-feature|ux-issue|code-quality",
      "severity": "critical|major|minor",
      "description": "What the issue is",
      "suggestedFix": "How to fix it",
      "lineReference": "optional line or section reference"
    }
  ],
  "overallScore": 75
}`;

const FIX_PASS_PROMPT = `You are an expert code fixer. You are given code and a list of review findings. Fix all the identified issues.

Rules:
1. Fix all critical and major issues
2. Fix minor issues where possible
3. Preserve existing functionality that works correctly
4. Output ONLY the complete fixed code - no explanations, no markdown fences
5. Ensure the code is complete and runnable`;

const COMPLEXITY_KEYWORDS = [
  "crud", "create", "read", "update", "delete",
  "dashboard", "admin", "management",
  "multiple pages", "multi-page", "routing",
  "authentication", "login", "signup",
  "database", "api", "fetch", "backend",
  "form", "validation", "submit",
  "table", "list", "grid", "chart",
  "filter", "sort", "search", "pagination",
  "modal", "dialog", "drawer",
  "upload", "download", "file",
  "notification", "toast", "alert",
  "drag", "drop", "reorder",
  "real-time", "websocket", "streaming",
  "shopping cart", "checkout", "payment",
  "calendar", "scheduler", "booking",
];

class MultiPassGenerationService extends BaseService {
  private static instance: MultiPassGenerationService | null = null;

  private constructor() {
    super("MultiPassGenerationService");
  }

  static getInstance(): MultiPassGenerationService {
    if (!MultiPassGenerationService.instance) {
      MultiPassGenerationService.instance = new MultiPassGenerationService();
    }
    return MultiPassGenerationService.instance;
  }

  destroy(): void {
    MultiPassGenerationService.instance = null;
  }

  shouldUseMultiPass(prompt: string): boolean {
    const lower = prompt.toLowerCase();
    const wordCount = prompt.split(/\s+/).length;

    if (wordCount < 15) {
      return false;
    }

    let complexityScore = 0;

    for (const keyword of COMPLEXITY_KEYWORDS) {
      if (lower.includes(keyword)) {
        complexityScore++;
      }
    }

    if (wordCount > 80) {
      complexityScore += 2;
    } else if (wordCount > 40) {
      complexityScore++;
    }

    const componentMentions = (lower.match(/component|page|section|panel|view|screen|tab/g) || []).length;
    if (componentMentions >= 3) {
      complexityScore += 2;
    } else if (componentMentions >= 2) {
      complexityScore++;
    }

    return complexityScore >= 3;
  }

  async generatePlan(prompt: string, generateFn: GenerateFunction): Promise<PlanResult | null> {
    try {
      this.log("Pass 1: Generating plan", { promptLength: prompt.length });

      const output = await generateFn(PLAN_PASS_PROMPT, prompt);
      const plan = this.parsePlanJSON(output);

      if (plan) {
        this.log("Plan generated successfully", {
          components: plan.components.length,
          features: plan.keyFeatures.length,
        });
      } else {
        this.logWarn("Failed to parse plan JSON from LLM output");
      }

      return plan;
    } catch (error) {
      this.logError("Plan generation failed", { error: String(error) });
      return null;
    }
  }

  async generateCodeFromPlan(
    prompt: string,
    plan: PlanResult,
    generateFn: GenerateFunction
  ): Promise<string | null> {
    try {
      this.log("Pass 2: Generating code from plan");

      const planContext = `PLAN:
Components: ${plan.components.join(", ")}
State Management: ${plan.stateManagement}
Data Flow: ${plan.dataFlow}
UI Structure: ${plan.uiStructure}
Key Features: ${plan.keyFeatures.join(", ")}

USER REQUEST:
${prompt}`;

      const output = await generateFn(CODE_PASS_PROMPT, planContext);
      const code = this.extractCodeFromResponse(output);

      if (code) {
        this.log("Code generated from plan", { codeLength: code.length });
      } else {
        this.logWarn("Failed to extract code from plan-based generation");
      }

      return code;
    } catch (error) {
      this.logError("Code generation from plan failed", { error: String(error) });
      return null;
    }
  }

  async reviewCode(
    prompt: string,
    code: string,
    generateFn: GenerateFunction
  ): Promise<ReviewResult | null> {
    try {
      this.log("Pass 3: Reviewing generated code");

      const reviewInput = `ORIGINAL USER REQUEST:
${prompt}

GENERATED CODE:
${code}`;

      const output = await generateFn(REVIEW_PASS_PROMPT, reviewInput);
      const review = this.parseReviewJSON(output);

      if (review) {
        this.log("Code review completed", {
          findingsCount: review.findings.length,
          overallScore: review.overallScore,
          passesMinimum: review.passesMinimumQuality,
        });
      } else {
        this.logWarn("Failed to parse review JSON from LLM output");
      }

      return review;
    } catch (error) {
      this.logError("Code review failed", { error: String(error) });
      return null;
    }
  }

  async fixFromReview(
    code: string,
    review: ReviewResult,
    generateFn: GenerateFunction
  ): Promise<string | null> {
    try {
      const criticalAndMajor = review.findings.filter(
        (f) => f.severity === "critical" || f.severity === "major"
      );

      if (criticalAndMajor.length === 0) {
        this.log("No critical/major issues to fix");
        return code;
      }

      this.log("Fix pass: Addressing review findings", {
        issueCount: criticalAndMajor.length,
      });

      const findingsText = criticalAndMajor
        .map(
          (f, i) =>
            `${i + 1}. [${f.severity.toUpperCase()}] ${f.type}: ${f.description}\n   Suggested fix: ${f.suggestedFix}${f.lineReference ? `\n   Location: ${f.lineReference}` : ""}`
        )
        .join("\n\n");

      const fixInput = `CODE TO FIX:
${code}

REVIEW FINDINGS TO ADDRESS:
${findingsText}`;

      const output = await generateFn(FIX_PASS_PROMPT, fixInput);
      const fixedCode = this.extractCodeFromResponse(output);

      if (fixedCode) {
        this.log("Code fixed from review", { fixedLength: fixedCode.length });
      } else {
        this.logWarn("Failed to extract fixed code from LLM output");
      }

      return fixedCode;
    } catch (error) {
      this.logError("Fix from review failed", { error: String(error) });
      return null;
    }
  }

  async executeMultiPass(
    prompt: string,
    generateFn: GenerateFunction,
    config?: Partial<MultiPassConfig>
  ): Promise<MultiPassResult> {
    const mergedConfig: MultiPassConfig = { ...DEFAULT_CONFIG, ...config };
    const improvements: string[] = [];
    let passesUsed = 0;
    let plan: PlanResult | null = null;
    let review: ReviewResult | null = null;
    let code: string | null = null;

    this.log("Starting multi-pass generation", {
      enablePlan: mergedConfig.enablePlanPass,
      enableReview: mergedConfig.enableReviewPass,
      maxFixAttempts: mergedConfig.maxReviewFixAttempts,
    });

    if (mergedConfig.enablePlanPass) {
      plan = await this.generatePlan(prompt, generateFn);
      passesUsed++;

      if (plan) {
        improvements.push("Generated structured plan before coding");
        code = await this.generateCodeFromPlan(prompt, plan, generateFn);
        passesUsed++;
      }
    }

    if (!code) {
      if (plan) {
        improvements.push("Plan pass produced a plan but code generation failed, falling back to direct generation");
      }
      this.log("Falling back to direct code generation");
      const directOutput = await generateFn(CODE_PASS_PROMPT, prompt);
      code = this.extractCodeFromResponse(directOutput);
      if (!plan) {
        passesUsed++;
      }
    }

    if (!code) {
      this.logError("All code generation attempts failed");
      return {
        finalCode: "",
        plan,
        review: null,
        passesUsed,
        improvements,
      };
    }

    if (mergedConfig.enableReviewPass) {
      review = await this.reviewCode(prompt, code, generateFn);
      passesUsed++;

      if (review) {
        improvements.push(`Code reviewed: score ${review.overallScore}/100 with ${review.findings.length} finding(s)`);

        const hasCritical = review.findings.some((f) => f.severity === "critical");
        const needsFix = (hasCritical || review.overallScore < 50) && !review.passesMinimumQuality;

        if (needsFix) {
          let fixAttempts = 0;
          let currentCode = code;

          while (fixAttempts < mergedConfig.maxReviewFixAttempts) {
            fixAttempts++;
            this.log("Attempting fix pass", { attempt: fixAttempts });

            const fixedCode = await this.fixFromReview(currentCode, review, generateFn);
            passesUsed++;

            if (fixedCode && fixedCode.length > 50) {
              currentCode = fixedCode;
              improvements.push(`Applied fix pass ${fixAttempts}: addressed ${review.findings.filter((f) => f.severity === "critical" || f.severity === "major").length} critical/major issue(s)`);

              const reReview = await this.reviewCode(prompt, currentCode, generateFn);
              passesUsed++;

              if (reReview) {
                review = reReview;
                improvements.push(`Re-review score: ${reReview.overallScore}/100`);

                if (reReview.passesMinimumQuality || reReview.overallScore >= 50) {
                  break;
                }
              } else {
                break;
              }
            } else {
              improvements.push(`Fix pass ${fixAttempts} failed to produce valid code`);
              break;
            }
          }

          code = currentCode;
        }
      }
    }

    this.log("Multi-pass generation complete", {
      passesUsed,
      finalCodeLength: code.length,
      reviewScore: review?.overallScore ?? null,
      improvementCount: improvements.length,
    });

    return {
      finalCode: code,
      plan,
      review,
      passesUsed,
      improvements,
    };
  }

  parsePlanJSON(output: string): PlanResult | null {
    const result = safeParseJSON(output, llmMultiPassPlanSchema);
    if (!result.success) {
      return null;
    }
    return {
      components: result.data.components ?? [],
      stateManagement: result.data.stateManagement ?? "",
      dataFlow: result.data.dataFlow ?? "",
      uiStructure: result.data.uiStructure ?? "",
      keyFeatures: result.data.keyFeatures ?? [],
    };
  }

  parseReviewJSON(output: string): ReviewResult | null {
    const result = safeParseJSON(output, llmMultiPassReviewSchema);
    if (!result.success) {
      return null;
    }
    const { findings, overallScore } = result.data;
    return {
      findings: (findings ?? []) as ReviewFinding[],
      overallScore: overallScore ?? 0,
      passesMinimumQuality: (overallScore ?? 0) >= 60,
    };
  }

  extractCodeFromResponse(output: string): string | null {
    if (!output || output.trim().length === 0) {
      return null;
    }

    const fencedMatch = output.match(/```(?:jsx?|javascript|typescript|tsx|html|css)?\s*\n([\s\S]*?)```/);
    if (fencedMatch && fencedMatch[1].trim().length > 50) {
      return fencedMatch[1].trim();
    }

    const allFences = output.match(/```(?:\w+)?\s*\n[\s\S]*?```/g);
    if (allFences && allFences.length > 0) {
      const largest = allFences.reduce((a, b) => (a.length > b.length ? a : b));
      const extracted = largest.replace(/^```\w*\s*\n?/, "").replace(/```$/, "").trim();
      if (extracted.length > 50) {
        return extracted;
      }
    }

    const stripped = output
      .replace(/^```(?:jsx?|javascript|typescript|tsx)?\s*\n?/gm, "")
      .replace(/```\s*$/gm, "")
      .trim();

    const codeIndicators = [
      /\bfunction\s+\w+/,
      /\bconst\s+\w+\s*=/,
      /\breturn\s*\(/,
      /<\w+[\s>\/]/,
      /\buseState\b/,
      /\buseEffect\b/,
      /import\s+.*from\s+['"]/,
      /export\s+(?:default\s+)?(?:function|const|class)/,
    ];

    const score = codeIndicators.filter((p) => p.test(stripped)).length;
    if (score >= 2 && stripped.length > 50) {
      return stripped;
    }

    return null;
  }
}

export const multiPassGenerationService = MultiPassGenerationService.getInstance();
