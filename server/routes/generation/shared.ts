import { z } from "zod";
import { LLM_DEFAULTS, getActiveLLMClient } from "../../llm-client";
import { llmSettingsSchema, LLMSettings } from "@shared/schema";
import { getActivePerformanceProfile, setActivePerformanceProfile, type PerformanceProfile } from "../../lib/m4-pro-config";

export function syncPerformanceProfileFromSettings(settings: { performanceProfile?: string } | undefined | null): void {
  const profile = settings?.performanceProfile as PerformanceProfile | undefined;
  if (!profile) return;
  if (profile !== "efficiency" && profile !== "balanced" && profile !== "performance") return;
  if (profile !== getActivePerformanceProfile()) {
    setActivePerformanceProfile(profile);
  }
}
import logger from "../../lib/logger";
import { LLM } from "../../lib/constants";
import { ERROR_FIX_SYSTEM_DETAILED as ERROR_FIX_SYSTEM_PROMPT, SIMPLE_PLANNING_SYSTEM, buildAttemptCodeFixUserPrompt } from "../../prompts/generation";

export const MAX_AUTO_RETRY = 2;

export { ERROR_FIX_SYSTEM_PROMPT };

export interface ValidationOptions {
  requireRenderCall?: boolean;
}

export function validateCodeSyntax(code: string, options: ValidationOptions = {}): { valid: boolean; errors: string[]; suggestions: string[] } {
  const errors: string[] = [];
  const suggestions: string[] = [];
  
  const openBraces = (code.match(/\{/g) || []).length;
  const closeBraces = (code.match(/\}/g) || []).length;
  if (openBraces !== closeBraces) {
    errors.push(`Mismatched braces: ${openBraces} opening, ${closeBraces} closing`);
    suggestions.push("Check for missing closing braces '}'");
  }
  
  const openParens = (code.match(/\(/g) || []).length;
  const closeParens = (code.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    errors.push(`Mismatched parentheses: ${openParens} opening, ${closeParens} closing`);
    suggestions.push("Check for missing closing parentheses ')'");
  }
  
  const openBrackets = (code.match(/\[/g) || []).length;
  const closeBrackets = (code.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) {
    errors.push(`Mismatched brackets: ${openBrackets} opening, ${closeBrackets} closing`);
    suggestions.push("Check for missing closing brackets ']'");
  }
  
  if (options.requireRenderCall) {
    if (code.includes('React') || code.includes('useState') || code.includes('useEffect')) {
      if (!code.includes('ReactDOM.render') && !code.includes('createRoot') && !code.includes('ReactDOM.createRoot')) {
        errors.push("Missing React render call");
        suggestions.push("Add ReactDOM.createRoot(document.getElementById('root')).render(<App />)");
      }
    }
  }
  
  const jsxOpenTags = code.match(/<([A-Z][a-zA-Z0-9]*)[^>]*(?<!\/)>/g) || [];
  const jsxSelfClosing = code.match(/<([A-Z][a-zA-Z0-9]*)[^>]*\/>/g) || [];
  const jsxCloseTags = code.match(/<\/([A-Z][a-zA-Z0-9]*)>/g) || [];
  
  if (jsxOpenTags.length - jsxSelfClosing.length > jsxCloseTags.length + 2) {
    errors.push("Possible incomplete JSX - missing closing tags");
    suggestions.push("Check that all JSX components have matching closing tags");
  }
  
  const lastLine = code.trim().split('\n').pop() || '';
  if (lastLine.match(/^\s*\/\//)) {
    errors.push("Code appears truncated (ends with comment)");
    suggestions.push("The code may be incomplete - try regenerating");
  }
  
  if (code.trim().endsWith(',') || code.trim().endsWith('(') || code.trim().endsWith('{')) {
    errors.push("Code appears truncated (ends with incomplete statement)");
    suggestions.push("The code is incomplete - try regenerating");
  }
  
  return {
    valid: errors.length === 0,
    errors,
    suggestions
  };
}

export function isValidCodeResponse(code: string): boolean {
  if (!code || code.length < 50) return false;
  
  const hasFunction = /function\s+\w+|const\s+\w+\s*=|let\s+\w+\s*=|=>\s*{|\(\)\s*{/i.test(code);
  const hasJSX = /<[A-Za-z][A-Za-z0-9]*[\s\/>]/i.test(code);
  const hasImportExport = /import\s+|export\s+(default|const|function)/i.test(code);
  
  const sentences = code.match(/[.!?]\s+[A-Z]/g) || [];
  const looksLikeNaturalLanguage = sentences.length > 5;
  
  return (hasFunction || hasJSX || hasImportExport) && !looksLikeNaturalLanguage;
}

export interface AutoFixResult {
  fixed: boolean;
  code: string;
  message: string;
  retryCount: number;
}

export async function attemptCodeFix(
  code: string,
  errors: string[],
  settings: LLMSettings,
  phase: "planner" | "builder",
  isClientConnected: () => boolean = () => true
): Promise<AutoFixResult> {
  let currentCode = code;
  let currentErrors = errors;
  let retryCount = 0;
  
  while (retryCount < MAX_AUTO_RETRY) {
    if (!isClientConnected()) {
      return { fixed: false, code: currentCode, message: "Client disconnected", retryCount };
    }
    
    retryCount++;
    
    try {
      const modelConfig = getModelForPhase(settings, phase);
      const { client: openai, isCloud } = getActiveLLMClient({
        endpoint: settings.endpoint || LLM.DEFAULT_ENDPOINT,
        model: modelConfig.model,
        temperature: 0.2,
      });
      
      const fixPrompt = buildAttemptCodeFixUserPrompt(currentCode, currentErrors);
      
      const response = await openai.chat.completions.create({
        model: isCloud ? (modelConfig.model || "gpt-4o-mini") : (modelConfig.model || "local-model"),
        messages: [
          { role: "system", content: ERROR_FIX_SYSTEM_PROMPT },
          { role: "user", content: fixPrompt }
        ],
        temperature: 0.2,
        max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
      });
      
      const fixedCode = response.choices[0]?.message?.content || "";
      const cleanedFixed = fixedCode
        .replace(/^```(?:jsx?|javascript|typescript|tsx)?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();
      
      if (!isValidCodeResponse(cleanedFixed)) {
        continue;
      }
      
      const revalidation = validateCodeSyntax(cleanedFixed);
      
      if (revalidation.valid) {
        return { 
          fixed: true, 
          code: cleanedFixed, 
          message: `Code was automatically fixed after ${retryCount} attempt(s)`,
          retryCount 
        };
      }
      
      currentCode = cleanedFixed;
      currentErrors = revalidation.errors;
      
    } catch (error: unknown) {
      continue;
    }
  }
  
  return { 
    fixed: false, 
    code: currentCode, 
    message: `Could not fix after ${retryCount} attempts`,
    retryCount 
  };
}

export const PLANNING_SYSTEM_PROMPT = SIMPLE_PLANNING_SYSTEM;

export const chatRequestSchema = z.object({
  content: z.string().min(1, "Message content is required"),
  settings: llmSettingsSchema,
  buildMode: z.enum(["quick-fix", "build", "deep-build"]).optional(),
});

export function extractCodeFromLLMResponse(fullContent: string): string {
  if (!fullContent || fullContent.trim().length === 0) {
    logger.warn("Empty LLM response");
    return "";
  }

  const codeBlockMatch = fullContent.match(/```(?:jsx?|javascript|typescript|tsx|html|css)?\s*\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    logger.info("Code extracted from markdown fence", { length: codeBlockMatch[1].trim().length });
    return codeBlockMatch[1].trim();
  }
  
  const allFences = fullContent.match(/```(?:\w+)?\s*\n[\s\S]*?```/g);
  if (allFences && allFences.length > 0) {
    const largest = allFences.reduce((a, b) => a.length > b.length ? a : b);
    const extracted = largest.replace(/^```\w*\s*\n?/, '').replace(/```$/, '').trim();
    logger.info("Code extracted from largest fence", { length: extracted.length });
    return extracted;
  }

  const functionStart = fullContent.match(/^.*?((?:function\s+[A-Z]\w*|const\s+[A-Z]\w*\s*=)\s*\()/m);
  if (functionStart) {
    const startIdx = fullContent.indexOf(functionStart[1]);
    if (startIdx > 0) {
      const codeOnly = fullContent.substring(startIdx).trim();
      const trailingTextMatch = codeOnly.match(/\n\s*(?:This |Note:|I |You |The |Feel free|Let me|Hope |Here's|---)/);
      const cleaned = trailingTextMatch 
        ? codeOnly.substring(0, trailingTextMatch.index).trim()
        : codeOnly;
      if (cleaned.length > 50) {
        logger.info("Code extracted by finding function start after preamble", { length: cleaned.length, skippedChars: startIdx });
        return cleaned;
      }
    }
  }
  
  const stripped = fullContent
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
    /ReactDOM/,
    /import\s+.*from\s+['"]/,
    /export\s+(?:default\s+)?(?:function|const|class)/,
    /className\s*=/,
  ];
  
  const codeScore = codeIndicators.filter(p => p.test(stripped)).length;
  if (codeScore >= 2) {
    logger.info("Code detected via indicators", { score: codeScore, length: stripped.length });
    return stripped;
  }
  
  logger.warn("No code extracted from LLM response", { 
    contentLength: fullContent.length, 
    firstChars: fullContent.substring(0, 200),
    hasBackticks: fullContent.includes('```'),
    codeScore
  });
  return "";
}

export const LLM_LIMITATION_PATTERNS = [
  /(?:\/\/|\/\*)\s*(?:Note:|NOTE:|Warning:|WARNING:|Important:|IMPORTANT:)\s*(?:I\s+)?(?:can(?:not|'t)|cannot|am\s+(?:not\s+)?able\s+to|don'?t\s+have\s+(?:access|the\s+ability))\s+(?:to\s+)?(?:access|fetch|retrieve|browse|connect\s+to)\s+(?:live|real(?:-time)?|external|actual)\s+(?:data|APIs?|internet|web)[^*\n]{0,100}(?:\*\/|$)/gim,
  /{\/\*\s*(?:Note:|NOTE:)\s*(?:I\s+)?(?:can(?:not|'t)|don'?t\s+have)\s+[^*]{0,100}\s*\*\/}/gim,
];

export function extractLLMLimitations(code: string): { cleanedCode: string; limitations: string[] } {
  const limitations: string[] = [];
  let cleanedCode = code;

  for (const pattern of LLM_LIMITATION_PATTERNS) {
    const matches = Array.from(code.matchAll(pattern));
    for (const match of matches) {
      let limitation = match[0]
        .replace(/^(?:\/\/|\/\*|{\/\*)\s*/, "")
        .replace(/(?:\*\/|}\s*)$/, "")
        .replace(/^(?:Note:|NOTE:|Warning:|WARNING:|Important:|IMPORTANT:)\s*/i, "")
        .trim();
      
      if (limitation.length > 10 && limitation.length < 500) {
        if (!limitations.some(l => l.toLowerCase() === limitation.toLowerCase())) {
          limitations.push(limitation);
        }
      }
    }
    cleanedCode = cleanedCode.replace(pattern, "");
  }

  cleanedCode = cleanedCode.replace(/\n{3,}/g, "\n\n").trim();

  return { cleanedCode, limitations };
}

export function getModelForPhase(settings: z.infer<typeof llmSettingsSchema>, phase: "planner" | "builder") {
  if (settings.useDualModels) {
    if (phase === "planner") {
      return {
        model: settings.plannerModel || settings.model || "",
        temperature: settings.plannerTemperature ?? LLM_DEFAULTS.temperature.planner,
      };
    } else {
      return {
        model: settings.builderModel || settings.model || "",
        temperature: settings.builderTemperature ?? LLM_DEFAULTS.temperature.builder,
      };
    }
  }
  return {
    model: settings.model || "",
    temperature: settings.temperature ?? 0.7,
  };
}
