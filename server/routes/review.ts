import { Router } from "express";
import { storage } from "../storage";
import { asyncHandler } from "../lib/async-handler";
import logger from "../lib/logger";
import { getReviewClient } from "../lib/review-client";
import { reviewLearningService } from "../services/review-learning.service";
import type { ReviewFinding } from "@shared/schema";
import { safeParseJSON } from "../services/orchestrator/json-parser";
import { llmCodeReviewResponseSchema } from "../lib/llm-response-schemas";
import { randomUUID } from "crypto";

const router = Router();

export const REVIEW_SYSTEM_PROMPT = `You are an expert senior code reviewer. Analyze the provided code and return a JSON response with your findings.

REVIEW CATEGORIES:
- bug: Logic errors, runtime exceptions, incorrect behavior
- security: XSS, injection, exposed secrets, unsafe patterns
- performance: Unnecessary re-renders, N+1 queries, memory leaks
- accessibility: Missing ARIA labels, contrast issues, keyboard navigation
- best-practice: Code style, naming, patterns, modern APIs
- error-handling: Missing try/catch, unhandled promises, silent failures
- style: CSS issues, responsive design, visual consistency
- architecture: Component structure, separation of concerns, scalability

SEVERITY LEVELS:
- critical: Must fix — will cause bugs, security issues, or crashes
- warning: Should fix — could cause problems or is clearly wrong
- suggestion: Nice to have — improvements for quality/maintainability
- praise: Something done well — acknowledge good patterns

RESPONSE FORMAT (strict JSON):
{
  "findings": [
    {
      "severity": "critical|warning|suggestion|praise",
      "category": "bug|security|performance|accessibility|best-practice|error-handling|style|architecture",
      "title": "Short title",
      "description": "Detailed explanation of the issue",
      "file": "filename if applicable",
      "line": null,
      "codeSnippet": "relevant code snippet if applicable",
      "suggestion": "How to fix it (code or description)",
      "autoFixAvailable": true
    }
  ],
  "summary": "2-3 sentence overall assessment",
  "score": 85
}

RULES:
1. Be thorough but fair — aim for 5-15 findings per review
2. Always include at least one "praise" finding for something done well
3. Score from 0-100 (100 = perfect, 70+ = good, 50-69 = needs work, <50 = significant issues)
4. Focus on actionable, specific feedback — not vague suggestions
5. When autoFixAvailable is true, the suggestion field MUST contain the corrected code
6. Return ONLY valid JSON. No markdown, no explanations outside the JSON.`;

router.post("/:id/review", asyncHandler(async (req, res) => {
  const projectId = req.params.id as string;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const codeToReview = project.generatedCode;
  if (!codeToReview || codeToReview.trim().length === 0) {
    return res.status(400).json({ error: "No generated code to review. Build an app first." });
  }

  const reviewClient = getReviewClient();
  if (!reviewClient) {
    return res.status(400).json({
      error: "No cloud LLM configured. Enable Test Mode or configure a cloud provider in Settings to use AI Code Review.",
    });
  }

  const { client, provider, model } = reviewClient;

  const review = await storage.createCodeReview(project.id, provider, model);

  await storage.updateCodeReview(review.id, { status: "running" });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  const sendSSE = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendSSE("review_started", { reviewId: review.id, provider, model });

  try {
    const truncatedCode = codeToReview.length > 15000
      ? codeToReview.substring(0, 15000) + "\n\n// ... (truncated for review)"
      : codeToReview;

    sendSSE("review_progress", { stage: "analyzing", message: "Sending code to cloud AI for analysis..." });

    const response = await client.chat.completions.create({
      model: model === "unknown" ? "gpt-4o-mini" : model,
      messages: [
        { role: "system", content: REVIEW_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Review this React application code:\n\n\`\`\`jsx\n${truncatedCode}\n\`\`\`\n\nProject name: ${project.name}\nProject description: ${project.description || "N/A"}`,
        },
      ],
      max_completion_tokens: 4096,
      response_format: { type: "json_object" },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from AI model");
    }

    sendSSE("review_progress", { stage: "parsing", message: "Processing AI feedback..." });

    const parseResult = safeParseJSON(content, llmCodeReviewResponseSchema);
    if (!parseResult.success) {
      const parseError = `Failed to parse AI review response: ${parseResult.error}`;
      logger.error("Failed to parse AI review response", { error: parseResult.error, reviewId: review.id });
      await storage.updateCodeReview(review.id, {
        status: "failed",
        errorMessage: parseError,
        completedAt: Date.now(),
      });
      sendSSE("review_error", { reviewId: review.id, error: parseError });
      return;
    }
    const parsed = parseResult.data;

    const findings: ReviewFinding[] = parsed.findings.map((f) => ({
      id: randomUUID(),
      severity: f.severity,
      category: f.category,
      title: f.title,
      description: f.description,
      file: f.file ?? undefined,
      line: f.line ?? undefined,
      codeSnippet: f.codeSnippet ?? undefined,
      suggestion: f.suggestion ?? undefined,
      autoFixAvailable: f.autoFixAvailable,
    }));

    const updatedReview = await storage.updateCodeReview(review.id, {
      status: "completed",
      findings,
      summary: parsed.summary,
      score: typeof parsed.score === "number" ? Math.min(100, Math.max(0, parsed.score)) : null,
      codeSnippetReviewed: truncatedCode,
      completedAt: Date.now(),
    });

    sendSSE("review_complete", updatedReview);

    if (updatedReview) {
      try {
        await reviewLearningService.learnFromReview(projectId, updatedReview);
      } catch (learnError) {
        logger.error("Review learning failed", { reviewId: review.id, error: String(learnError) });
      }
    }

  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error during review";
    logger.error("Code review failed", { reviewId: review.id, error: errorMessage });

    await storage.updateCodeReview(review.id, {
      status: "failed",
      errorMessage,
      completedAt: Date.now(),
    });

    sendSSE("review_error", { reviewId: review.id, error: errorMessage });
  } finally {
    res.end();
  }
}));

router.get("/:id/reviews", asyncHandler(async (req, res) => {
  const project = await storage.getProject(req.params.id as string);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const reviews = await storage.getCodeReviewsForProject(project.id);
  res.json(reviews);
}));

router.get("/:id/review/:reviewId", asyncHandler(async (req, res) => {
  const review = await storage.getCodeReview(req.params.reviewId as string);
  if (!review || review.projectId !== (req.params.id as string)) {
    return res.status(404).json({ error: "Review not found" });
  }
  res.json(review);
}));

router.post("/:id/review/:reviewId/autofix", asyncHandler(async (req, res) => {
  const { findingId } = req.body;
  if (!findingId) {
    return res.status(400).json({ error: "findingId is required" });
  }

  const review = await storage.getCodeReview(req.params.reviewId as string);
  if (!review || review.projectId !== (req.params.id as string)) {
    return res.status(404).json({ error: "Review not found" });
  }

  const finding = review.findings.find(f => f.id === findingId);
  if (!finding) {
    return res.status(404).json({ error: "Finding not found" });
  }

  if (!finding.autoFixAvailable || !finding.suggestion) {
    return res.status(400).json({ error: "No auto-fix available for this finding" });
  }

  const project = await storage.getProject(req.params.id as string);
  if (!project || !project.generatedCode) {
    return res.status(400).json({ error: "Project has no generated code" });
  }

  const reviewClient = getReviewClient();
  if (!reviewClient) {
    return res.status(400).json({ error: "No cloud LLM configured" });
  }

  const { client, model } = reviewClient;

  const response = await client.chat.completions.create({
    model: model === "unknown" ? "gpt-4o-mini" : model,
    messages: [
      {
        role: "system",
        content: `You are a code fixer. Apply the suggested fix to the code. Return ONLY the complete fixed code, no explanations, no markdown fencing.`,
      },
      {
        role: "user",
        content: `ISSUE: ${finding.title}\n${finding.description}\n\nSUGGESTED FIX: ${finding.suggestion}\n\nORIGINAL CODE:\n${project.generatedCode}`,
      },
    ],
    max_completion_tokens: 8192,
  });

  const fixedCode = response.choices[0]?.message?.content;
  if (!fixedCode) {
    return res.status(500).json({ error: "Failed to generate fix" });
  }

  await storage.updateProject(project.id, { generatedCode: fixedCode });

  res.json({ success: true, findingId, fixApplied: true });
}));

export default router;
