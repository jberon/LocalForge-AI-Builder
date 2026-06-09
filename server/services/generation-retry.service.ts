import { BaseService } from "../lib/base-service";
import { lazyService } from "../lib/lazy-service";
import { logger } from "../lib/logger";

export type FailureType = "syntax-error" | "runtime-crash" | "truncated-output" | "quality-too-low" | "validation-error" | "empty-output" | "unknown";

export interface RetryAdjustment {
  temperatureDelta: number;
  addContext: boolean;
  switchModelTier: boolean;
  targetTier?: "balanced" | "powerful";
  reasoning: string;
}

export interface RetryAttemptRecord {
  attempt: number;
  failureType: FailureType;
  adjustment: RetryAdjustment;
  originalModel: string;
  usedModel: string;
  originalTemperature: number;
  usedTemperature: number;
  success: boolean;
  durationMs: number;
  errorCount: number;
}

export interface RetryOutcome {
  totalAttempts: number;
  succeeded: boolean;
  attempts: RetryAttemptRecord[];
  finalFailureType?: FailureType;
}

const MAX_AUTO_RETRIES = 2;

class GenerationRetryService extends BaseService {
  private static instance: GenerationRetryService;

  private constructor() {
    super("GenerationRetryService");
  }

  static getInstance(): GenerationRetryService {
    if (!GenerationRetryService.instance) {
      GenerationRetryService.instance = new GenerationRetryService();
    }
    return GenerationRetryService.instance;
  }

  destroy(): void {}

  get maxRetries(): number {
    return MAX_AUTO_RETRIES;
  }

  classifyFailure(
    code: string,
    validationErrors: string[],
    qualityScore?: number
  ): FailureType {
    if (!code || code.trim().length < 30) {
      return "empty-output";
    }

    const unclosedFence = (code.match(/```/g) || []).length % 2 !== 0;
    const openBraces = (code.match(/\{/g) || []).length;
    const closeBraces = (code.match(/\}/g) || []).length;
    if (unclosedFence || Math.abs(openBraces - closeBraces) > 3) {
      return "truncated-output";
    }

    const hasSyntaxErrors = validationErrors.some(e =>
      /syntax|unexpected token|unterminated|missing/i.test(e)
    );
    if (hasSyntaxErrors) {
      return "syntax-error";
    }

    const hasRuntimeErrors = validationErrors.some(e =>
      /undefined is not|cannot read|runtime|TypeError|ReferenceError/i.test(e)
    );
    if (hasRuntimeErrors) {
      return "runtime-crash";
    }

    if (qualityScore !== undefined && qualityScore < 40) {
      return "quality-too-low";
    }

    if (validationErrors.length > 0) {
      return "validation-error";
    }

    return "unknown";
  }

  selectAdjustment(
    failureType: FailureType,
    attempt: number,
    currentTier?: "fast" | "balanced" | "powerful"
  ): RetryAdjustment {
    if (attempt === 1) {
      return this.firstRetryAdjustment(failureType);
    }
    return this.secondRetryAdjustment(failureType, currentTier);
  }

  private firstRetryAdjustment(failureType: FailureType): RetryAdjustment {
    switch (failureType) {
      case "syntax-error":
        return {
          temperatureDelta: -0.15,
          addContext: true,
          switchModelTier: false,
          reasoning: "Lowering temperature and adding stricter formatting context to reduce syntax errors",
        };
      case "truncated-output":
        return {
          temperatureDelta: -0.1,
          addContext: true,
          switchModelTier: false,
          reasoning: "Lowering temperature and adding completion guidance to avoid truncation",
        };
      case "quality-too-low":
        return {
          temperatureDelta: -0.1,
          addContext: true,
          switchModelTier: false,
          reasoning: "Lowering temperature and adding quality requirements context",
        };
      case "runtime-crash":
        return {
          temperatureDelta: -0.1,
          addContext: true,
          switchModelTier: false,
          reasoning: "Lowering temperature and adding error context to prevent runtime issues",
        };
      case "empty-output":
        return {
          temperatureDelta: 0.1,
          addContext: true,
          switchModelTier: false,
          reasoning: "Slightly increasing temperature and adding more context for empty output",
        };
      default:
        return {
          temperatureDelta: -0.1,
          addContext: true,
          switchModelTier: false,
          reasoning: "Lowering temperature and adding more context for general improvement",
        };
    }
  }

  private secondRetryAdjustment(
    failureType: FailureType,
    currentTier?: "fast" | "balanced" | "powerful"
  ): RetryAdjustment {
    const canUpgrade = currentTier === "fast" || currentTier === "balanced";
    const targetTier = currentTier === "fast" ? "balanced" : "powerful";

    switch (failureType) {
      case "syntax-error":
      case "truncated-output":
      case "quality-too-low":
        return {
          temperatureDelta: -0.2,
          addContext: true,
          switchModelTier: canUpgrade,
          targetTier: canUpgrade ? targetTier as "balanced" | "powerful" : undefined,
          reasoning: canUpgrade
            ? `Switching to ${targetTier} model tier with lower temperature for better accuracy`
            : "Significantly lowering temperature with maximum context for final attempt",
        };
      case "runtime-crash":
        return {
          temperatureDelta: -0.15,
          addContext: true,
          switchModelTier: canUpgrade,
          targetTier: canUpgrade ? targetTier as "balanced" | "powerful" : undefined,
          reasoning: canUpgrade
            ? `Upgrading to ${targetTier} model for better runtime safety`
            : "Maximum safety settings for final attempt",
        };
      default:
        return {
          temperatureDelta: -0.15,
          addContext: true,
          switchModelTier: canUpgrade,
          targetTier: canUpgrade ? targetTier as "balanced" | "powerful" : undefined,
          reasoning: canUpgrade
            ? `Upgrading to ${targetTier} model tier for final retry attempt`
            : "Maximum quality settings for final attempt",
        };
    }
  }

  buildRetryContext(failureType: FailureType, errors: string[]): string {
    const errorSummary = errors.slice(0, 5).join("\n  - ");
    let context = "";

    switch (failureType) {
      case "syntax-error":
        context = `\n\nCRITICAL: The previous generation had syntax errors. You MUST output valid, parseable code.\nPrevious errors:\n  - ${errorSummary}\nDouble-check all brackets, parentheses, quotes, and semicolons.`;
        break;
      case "truncated-output":
        context = `\n\nCRITICAL: The previous output was truncated/incomplete. You MUST output complete code with all functions, components, and exports properly closed. Do not exceed the context window — keep the code concise but complete.`;
        break;
      case "quality-too-low":
        context = `\n\nIMPORTANT: The previous generation scored below the quality threshold. Focus on:\n1. Proper React patterns and hooks usage\n2. TypeScript type safety\n3. Error handling and edge cases\n4. Clean, maintainable code structure`;
        break;
      case "runtime-crash":
        context = `\n\nCRITICAL: The previous code caused runtime errors:\n  - ${errorSummary}\nEnsure all variables are defined before use, imports are correct, and null checks are in place.`;
        break;
      case "empty-output":
        context = `\n\nIMPORTANT: The previous attempt produced no output. Generate the complete working code as requested.`;
        break;
      default:
        context = `\n\nNote: A previous generation attempt failed. Please ensure the output is complete, valid code.\nPrevious issues:\n  - ${errorSummary}`;
        break;
    }

    return context;
  }

  clampTemperature(temperature: number, delta: number): number {
    return Math.round(Math.max(0, Math.min(1.0, temperature + delta)) * 1000) / 1000;
  }

  formatRetrySummary(outcome: RetryOutcome): string {
    if (outcome.totalAttempts === 0) return "No retries needed";

    const lines = outcome.attempts.map(a => {
      const modelInfo = a.originalModel !== a.usedModel
        ? ` (model: ${a.originalModel} -> ${a.usedModel})`
        : "";
      const tempInfo = a.originalTemperature !== a.usedTemperature
        ? ` (temp: ${a.originalTemperature} -> ${a.usedTemperature})`
        : "";
      return `Retry ${a.attempt}: ${a.failureType} - ${a.adjustment.reasoning}${modelInfo}${tempInfo} - ${a.success ? "succeeded" : "failed"} (${a.durationMs}ms)`;
    });

    return lines.join("\n");
  }
}

export const generationRetryService = lazyService(() => GenerationRetryService.getInstance());
