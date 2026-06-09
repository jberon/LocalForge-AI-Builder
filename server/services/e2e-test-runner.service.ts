import { BaseService, ManagedMap } from "../lib/base-service";
import { logger } from "../lib/logger";
import { eventBus } from "../lib/event-bus";
import { getErrorMessage } from "../lib/errors";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

export interface E2ETestCase {
  name: string;
  description: string;
  testCode: string;
}

export interface E2ETestResult {
  testName: string;
  passed: boolean;
  duration: number;
  error?: string;
  screenshotPath?: string;
  screenshotBase64?: string;
  consoleErrors: string[];
  details: string[];
}

export interface E2ETestSuiteResult {
  suiteId: string;
  projectId: string;
  totalTests: number;
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  results: E2ETestResult[];
  completedAt: number;
  iteration: number;
}

export interface E2ETestFixContext {
  failedTests: E2ETestResult[];
  testCode: string;
  projectFiles: Array<{ path: string; content: string }>;
  consoleErrors: string[];
  iteration: number;
  maxIterations: number;
}

interface RunningTestSession {
  projectId: string;
  suiteId: string;
  status: "generating" | "running" | "fixing" | "completed" | "failed";
  iteration: number;
  maxIterations: number;
  results: E2ETestSuiteResult[];
  startedAt: number;
}

class E2ETestRunnerService extends BaseService {
  private sessions: ManagedMap<string, RunningTestSession> = new ManagedMap({ maxSize: 100, strategy: "lru" });
  private screenshotDir: string;

  constructor() {
    super("E2ETestRunnerService");
    this.screenshotDir = path.join(os.tmpdir(), "localforge-e2e-screenshots");
    this.ensureDir(this.screenshotDir);
  }

  private ensureDir(dir: string): void {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  async runTests(
    projectId: string,
    url: string,
    testCases: E2ETestCase[],
    iteration: number = 1
  ): Promise<E2ETestSuiteResult> {
    const suiteId = `e2e_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const startTime = Date.now();
    const results: E2ETestResult[] = [];

    this.log("Starting E2E test suite", { projectId, suiteId, url, testCount: testCases.length, iteration });

    let browser: any = null;

    try {
      const { chromium } = await import("playwright");
      browser = await chromium.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      });

      for (const testCase of testCases) {
        const testResult = await this.runSingleTest(browser, url, testCase, suiteId);
        results.push(testResult);

        eventBus.emit("agent:progress", {
          agentId: suiteId,
          progress: (results.length / testCases.length) * 100,
          message: `Test ${results.length}/${testCases.length}: ${testCase.name} - ${testResult.passed ? "PASS" : "FAIL"}`,
        });
      }
    } catch (error: unknown) {
      this.logError("E2E test suite failed", { error: getErrorMessage(error) });
      results.push({
        testName: "Suite Setup",
        passed: false,
        duration: 0,
        error: `Test suite failed to initialize: ${getErrorMessage(error)}`,
        consoleErrors: [],
        details: [],
      });
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {}
      }
    }

    const suiteResult: E2ETestSuiteResult = {
      suiteId,
      projectId,
      totalTests: testCases.length,
      passed: results.filter(r => r.passed).length,
      failed: results.filter(r => !r.passed).length,
      skipped: 0,
      duration: Date.now() - startTime,
      results,
      completedAt: Date.now(),
      iteration,
    };

    this.log("E2E test suite completed", {
      suiteId,
      passed: suiteResult.passed,
      failed: suiteResult.failed,
      duration: suiteResult.duration,
    });

    return suiteResult;
  }

  private async runSingleTest(
    browser: any,
    url: string,
    testCase: E2ETestCase,
    suiteId: string
  ): Promise<E2ETestResult> {
    const startTime = Date.now();
    const consoleErrors: string[] = [];
    const details: string[] = [];
    let context: any = null;
    let page: any = null;

    try {
      context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        ignoreHTTPSErrors: true,
      });

      page = await context.newPage();

      page.on("console", (msg: any) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });

      page.on("pageerror", (err: any) => {
        consoleErrors.push(err.message || String(err));
      });

      await page.goto(url, { waitUntil: "networkidle", timeout: 15000 });
      details.push(`Page loaded: ${url}`);

      const testFn = this.buildTestFunction(testCase.testCode);
      const testResult = await testFn(page, details);

      if (!testResult.passed && testResult.error) {
        const screenshotPath = path.join(
          this.screenshotDir,
          `${suiteId}_${testCase.name.replace(/[^a-zA-Z0-9]/g, "_")}.png`
        );
        try {
          await page.screenshot({ path: screenshotPath, fullPage: true });
          const screenshotBase64 = fs.readFileSync(screenshotPath).toString("base64");
          return {
            testName: testCase.name,
            passed: false,
            duration: Date.now() - startTime,
            error: testResult.error,
            screenshotPath,
            screenshotBase64,
            consoleErrors,
            details,
          };
        } catch {
          return {
            testName: testCase.name,
            passed: false,
            duration: Date.now() - startTime,
            error: testResult.error,
            consoleErrors,
            details,
          };
        }
      }

      return {
        testName: testCase.name,
        passed: true,
        duration: Date.now() - startTime,
        consoleErrors,
        details,
      };
    } catch (error: unknown) {
      let screenshotBase64: string | undefined;
      if (page) {
        try {
          const screenshotPath = path.join(
            this.screenshotDir,
            `${suiteId}_${testCase.name.replace(/[^a-zA-Z0-9]/g, "_")}_error.png`
          );
          await page.screenshot({ path: screenshotPath, fullPage: true });
          screenshotBase64 = fs.readFileSync(screenshotPath).toString("base64");
        } catch {}
      }

      return {
        testName: testCase.name,
        passed: false,
        duration: Date.now() - startTime,
        error: getErrorMessage(error),
        screenshotBase64,
        consoleErrors,
        details,
      };
    } finally {
      if (context) {
        try {
          await context.close();
        } catch {}
      }
    }
  }

  private buildTestFunction(
    testCode: string
  ): (page: any, details: string[]) => Promise<{ passed: boolean; error?: string }> {
    this.validateTestCode(testCode);

    return async (page: any, details: string[]) => {
      try {
        const fn = new Function("page", "details", `
          return (async () => {
            ${testCode}
            return { passed: true };
          })();
        `);
        return await fn(page, details);
      } catch (error: unknown) {
        return { passed: false, error: getErrorMessage(error) };
      }
    };
  }

  private validateTestCode(testCode: string): void {
    const forbidden = [
      /\bprocess\b/, /\brequire\s*\(/, /\bimport\s*\(/,
      /\b__dirname\b/, /\b__filename\b/, /\bglobal\b/,
      /\bchild_process\b/, /\bfs\b\./, /\bpath\b\./,
      /\beval\s*\(/, /\bFunction\s*\(/, /\bnew\s+Function\b/,
      /\bexecSync\b/, /\bspawnSync\b/, /\bexec\s*\(/,
    ];
    for (const pattern of forbidden) {
      if (pattern.test(testCode)) {
        throw new Error(`Test code contains forbidden pattern: ${pattern.source}`);
      }
    }
  }

  async runTestFixLoop(
    projectId: string,
    url: string,
    testCases: E2ETestCase[],
    projectFiles: Array<{ path: string; content: string }>,
    fixFn: (context: E2ETestFixContext) => Promise<Array<{ path: string; content: string }> | null>,
    maxIterations: number = 3
  ): Promise<{ finalResult: E2ETestSuiteResult; iterations: E2ETestSuiteResult[]; fixed: boolean }> {
    const sessionId = `session_${projectId}`;
    const session: RunningTestSession = {
      projectId,
      suiteId: sessionId,
      status: "running",
      iteration: 0,
      maxIterations,
      results: [],
      startedAt: Date.now(),
    };
    this.sessions.set(sessionId, session);

    const iterations: E2ETestSuiteResult[] = [];
    let currentFiles = [...projectFiles];

    for (let i = 1; i <= maxIterations; i++) {
      session.iteration = i;
      session.status = "running";

      this.log("Test-fix loop iteration", { sessionId, iteration: i, maxIterations });

      const result = await this.runTests(projectId, url, testCases, i);
      iterations.push(result);
      session.results.push(result);

      if (result.failed === 0) {
        session.status = "completed";
        this.log("All tests passed", { sessionId, iteration: i });
        return { finalResult: result, iterations, fixed: i > 1 };
      }

      if (i < maxIterations) {
        session.status = "fixing";

        eventBus.emit("e2e:fix-iteration", {
          projectId,
          iteration: i,
          maxIterations,
          failedTests: result.failed,
        });

        const fixContext: E2ETestFixContext = {
          failedTests: result.results.filter(r => !r.passed),
          testCode: testCases.map(t => t.testCode).join("\n"),
          projectFiles: currentFiles,
          consoleErrors: result.results.flatMap(r => r.consoleErrors),
          iteration: i,
          maxIterations,
        };

        const fixedFiles = await fixFn(fixContext);
        if (fixedFiles) {
          currentFiles = fixedFiles;
          this.log("Applied fix from autofix loop", { sessionId, iteration: i, filesFixed: fixedFiles.length });
        } else {
          this.log("Autofix returned no fixes, stopping loop", { sessionId, iteration: i });
          break;
        }
      }
    }

    const finalResult = iterations[iterations.length - 1];
    session.status = finalResult.failed === 0 ? "completed" : "failed";
    return { finalResult, iterations, fixed: false };
  }

  getSession(sessionId: string): RunningTestSession | undefined {
    return this.sessions.get(sessionId);
  }

  formatFailedTestsForLLM(results: E2ETestResult[]): string {
    const failed = results.filter(r => !r.passed);
    if (failed.length === 0) return "";

    const lines: string[] = ["## Failed E2E Tests\n"];

    for (const test of failed) {
      lines.push(`### ❌ ${test.testName}`);
      if (test.error) {
        lines.push(`**Error:** ${test.error}`);
      }
      if (test.consoleErrors.length > 0) {
        lines.push(`**Console Errors:**`);
        for (const err of test.consoleErrors.slice(0, 5)) {
          lines.push(`  - ${err}`);
        }
      }
      if (test.details.length > 0) {
        lines.push(`**Steps executed:**`);
        for (const detail of test.details) {
          lines.push(`  - ${detail}`);
        }
      }
      lines.push("");
    }

    return lines.join("\n");
  }

  destroy(): void {
    this.sessions.clear();
    this.log("E2ETestRunnerService destroyed");
  }
}

export const e2eTestRunnerService = new E2ETestRunnerService();
