// Read-only, intercepted visual states. The parent owns navigation, viewport,
// network isolation and screenshots; no fixture here is generated or executed.
const stamp = 1767225600000;
const longUrl = `https://example.invalid/reports/${"responsive-layout-audit/".repeat(9)}details?section=validation`;
const validationError = `Validation failed: the required destination URL ${longUrl} cannot be used until the project configuration has a valid, reachable origin.`;
const project = {
  id: "layout-state-chat",
  name: "Responsive research dashboard with long conversation history",
  description: "Synthetic read-only chat layout state",
  messages: [
    { id: "state-intro", role: "user", content: "Create a research dashboard with a responsive navigation bar and searchable results.", timestamp: stamp },
    { id: "state-reply", role: "assistant", content: `The dashboard can include a compact navigation bar, filters, and an accessible results list.\n\nReview notes: ${"Every card needs a clear title and a useful description. ".repeat(7)}\n\nThe source reference is ${longUrl}`, timestamp: stamp + 1000 },
    { id: "state-long-url", role: "user", content: `Please check this long source URL before finalizing the layout: ${longUrl}\n\n${"Keep the search field, sort controls, and results readable on a narrow screen. ".repeat(9)}`, timestamp: stamp + 2000 },
  ],
  generatedCode: "",
  generatedFiles: [],
  versions: [],
  createdAt: stamp,
  updatedAt: stamp + 2000,
  messageCount: 3,
  fileCount: 0,
  hasCode: false,
};

const job = (id, status, overrides = {}) => ({
  id, projectId: project.id, projectName: project.name,
  prompt: "Build a responsive research dashboard with validated source URLs.",
  status, priority: 1, queuedAt: stamp, startedAt: stamp + 1000,
  completedAt: status === "failed" ? stamp + 2000 : null,
  slotId: status === "running" ? "slot-1" : null,
  model: null, error: null, tokensUsed: 0, streamChunks: [],
  phase: status === "running" ? "Checking layout and validation rules" : "Validation",
  estimatedTimeMs: 120000, progress: status === "running" ? 42 : 100,
  complexityScore: 2, preferredModel: null, retryCount: 0, maxRetries: 0,
  ...overrides,
});

const jobs = [
  job("layout-state-running", "running"),
  job("layout-state-failed", "failed", {
    error: validationError,
    verification: {
      passed: false, fileCount: 0,
      errors: [{ file: "src/config/research-source.ts", line: 18, message: validationError }],
      warnings: [],
    },
  }),
];

const modelNames = [
  "local/planning-model-for-extended-responsive-navigation-and-research-tasks",
  "local/builder-model-for-detailed-dashboard-and-validation-workflows",
  "local/compact-model-for-short-follow-up-tasks",
  "local/multilingual-model-for-research-summaries",
  "local/testing-model-for-accessibility-checks",
];
const match = (name, role) => ({
  model: { id: name, name, role, parameterSize: "8B", memoryGB: 6 },
  loadedId: name, score: 0.93,
});

// Return undefined (not null) so the parent can delegate unrelated GETs to
// its baseline fixtures. These values match the data contracts consumed by
// Settings Models and the Control Center; they do not claim a live provider.
export function fixtures(path) {
  if (path === "/api/projects") return [project];
  if (path === `/api/projects/${project.id}`) return project;
  if (path.startsWith("/api/llm/models/recommend?") || path === "/api/llm/models/recommend") {
    return {
      loadedModels: modelNames,
      matches: {
        plannerMatch: match(modelNames[0], "planner"),
        builderMatch: match(modelNames[1], "builder"),
        allMatches: [match(modelNames[0], "planner"), match(modelNames[1], "builder")],
      },
      hardwareSummary: { totalMemoryGB: 32, chip: "Synthetic local hardware fixture" },
    };
  }
  if (path === "/api/projects/status/generations") return {
    activeCount: 1,
    statuses: [{ projectId: project.id, status: "generating", phase: "Checking layout", startedAt: stamp }],
  };
  if (path === "/api/agent-queue/jobs") return jobs;
  if (path === "/api/agent-queue/resources") return {
    totalMemoryGB: 32, freeMemoryGB: 14, cpuCores: 8, cpuUsagePercent: 45,
    maxConcurrentAgents: 2, currentConcurrentAgents: 1, queuedAgents: 0,
    modelSlots: { total: 2, busy: 1, available: 1 }, platform: "fixture", arch: "fixture",
  };
  if (path === "/api/agent-queue/stats") return {
    totalJobs: 2, runningJobs: 1, queuedJobs: 0, completedJobs: 0,
    failedJobs: 1, avgCompletionTimeMs: 0, throughputPerHour: 0,
  };
  if (path === "/api/agent-queue/events") return [
    { id: "layout-state-event", timestamp: stamp + 2000, projectId: project.id,
      projectName: project.name, type: "failed", message: validationError },
  ];
  if (path === "/api/parallel/pool/stats") return {
    totalSlots: 0, busySlots: 0, availableSlots: 0, models: [],
    throughput: { tasksPerMinute: 0, tokensPerMinute: 0 },
  };
  return undefined;
}

export async function scenarios({ visit }) {
  await visit("Settings populated model inventory", "/settings", async (page) => {
    await page.locator('[data-testid="settings-page"]').waitFor();
    await page.locator('[data-testid="tab-models"]').click();
    await page.locator('[data-testid="button-detect-models"]').click();
    await page.locator(`[data-testid="badge-loaded-${modelNames[0]}"]`).waitFor();
    if (await page.locator('[data-testid^="badge-loaded-"]').count() !== modelNames.length) {
      throw new Error("Settings model inventory did not render every intercepted model");
    }
    if ((await page.locator('[data-testid="text-planner-match"]').textContent()) !== modelNames[0]
      || (await page.locator('[data-testid="text-builder-match"]').textContent()) !== modelNames[1]) {
      throw new Error("Settings planner/builder matches do not correspond to the intercepted inventory");
    }
  });

  await visit("Settings invalid search and long endpoint", "/settings", async (page) => {
    const query = "unrecognized-validation-field-with-no-settings-matches";
    await page.locator('[data-testid="input-settings-search"]').fill(query);
    await page.locator('[data-testid="text-settings-search-summary"]').getByText("No settings match your search.").waitFor();
    await page.locator('[data-testid="input-settings-endpoint"]').fill(longUrl);
    if (await page.locator('[data-testid="input-settings-endpoint"]').inputValue() !== longUrl) {
      throw new Error("Settings endpoint input did not retain the long unsaved URL");
    }
  });

  await visit("Workspace long messages and source URL", "/", async (page) => {
    await page.locator(`[data-testid="card-project-${project.id}"]`).click();
    const user = page.locator('[data-testid="text-user-message-state-long-url"]');
    await user.waitFor();
    if (!(await user.textContent())?.includes(longUrl)) throw new Error("Long source URL missing from chat");
    const reply = page.locator('[data-testid="text-assistant-message-state-reply"]');
    await reply.waitFor();
    if (!(await reply.textContent())?.includes("Every card needs a clear title")) {
      throw new Error("Long assistant response missing from chat");
    }
    await user.scrollIntoViewIfNeeded();
    const bounds = await user.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: el.clientWidth, content: el.scrollWidth };
    });
    if (bounds.right > page.viewportSize().width + 2 || bounds.left < -2 || bounds.content > bounds.width + 2) {
      throw new Error(`Chat text is clipped despite contained document: ${JSON.stringify(bounds)}`);
    }
  });

  await visit("Agents running and validation error", "/agents", async (page) => {
    const running = page.locator('[data-testid="card-agent-job-layout-state-running"]');
    const failed = page.locator('[data-testid="card-agent-job-layout-state-failed"]');
    await running.waitFor();
    await failed.waitFor();
    await page.locator('[data-testid="badge-active-count"]').waitFor();
    if (!(await page.locator('[data-testid="badge-active-count"]').textContent())?.includes("1 active")) {
      throw new Error("Running job was not reflected in active count");
    }
    await page.locator('[data-testid="button-expand-agent-layout-state-failed"]').click();
    const details = page.locator('[data-testid="expanded-details-layout-state-failed"]');
    await details.waitFor();
    if (!(await failed.textContent())?.includes(validationError)) {
      throw new Error("Failed agent did not render the intercepted validation error");
    }
    if (!(await running.textContent())?.includes("Checking layout and validation rules")) {
      throw new Error("Running agent did not display its active phase");
    }
  }, { screenshot: true });
}