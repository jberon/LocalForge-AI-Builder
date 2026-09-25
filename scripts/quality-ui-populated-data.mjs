import assert from "node:assert/strict";

// Read-only visual fixtures. All generated code is inert text; no provider calls or writes.
const now = Date.now();
const day = 86400000;
export const projects = [
  {
    id: "layout-rich-a",
    name: "An exceptionally long synthetic customer operations dashboard for responsive comparison testing — northern region",
    description: "Inert synthetic layout fixture A",
    createdAt: now - 12 * day,
    updatedAt: now - day,
    messageCount: 4,
    fileCount: 3,
    hasCode: true,
    generatedCode: "// Synthetic, never executed\nexport const dashboardTitle = 'Northern operations';\nexport const region = 'north';",
  },
  {
    id: "layout-rich-b",
    name: "An exceptionally long synthetic customer operations dashboard for responsive comparison testing — southern region",
    description: "Inert synthetic layout fixture B",
    createdAt: now - 10 * day,
    updatedAt: now - 2 * day,
    messageCount: 6,
    fileCount: 4,
    hasCode: true,
    generatedCode: "// Synthetic, never executed\nexport const dashboardTitle = 'Southern operations';\nexport const region = 'south';",
  },
];

const overview = {
  totalGenerations: 12,
  successfulGenerations: 9,
  failedGenerations: 3,
  successRate: 75,
  averageGenerationTime: 18500,
  templateUsage: { "long_synthetic_customer_operations_dashboard": 7, "synthetic_reporting_workspace": 5 },
  feedbackStats: { positive: 5, negative: 2 },
  recentTrends: Array.from({ length: 7 }, (_, i) => ({
    date: new Date(now - (6 - i) * day).toISOString().slice(0, 10),
    generations: i + 2,
    successes: i + 1,
  })),
};
const insights = [
  {
    id: "layout-insight-1",
    type: "recommendation",
    title: "Synthetic usage pattern with a deliberately long descriptive heading",
    description: "A synthetic, inert recommendation to inspect the dashboard layout across narrow and wide viewports.",
    actionable: true,
    priority: "high",
    data: {},
    generatedAt: now - day,
  },
  {
    id: "layout-insight-2",
    type: "trend",
    title: "Synthetic generation activity is increasing",
    description: "Fixture-only trend, not a real measurement.",
    actionable: false,
    priority: "medium",
    data: {},
    generatedAt: now - day,
  },
];
const events = [
  { id: "layout-event-1", type: "generation_completed", projectId: projects[0].id, data: { codeLength: 104, durationMs: 18500 }, timestamp: now - 3600000 },
  { id: "layout-event-2", type: "generation_failed", projectId: projects[1].id, data: { reason: "Synthetic layout-only failure description" }, timestamp: now - 7200000 },
  { id: "layout-event-3", type: "template_selected", projectId: projects[0].id, data: { template: "synthetic_reporting_workspace" }, timestamp: now - 10800000 },
];
const inventoryProjects = projects.map((p, i) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  prompt: "Synthetic inert project prompt for visual inspection only",
  files: [
    { path: "src/components/VeryLongSyntheticDashboardComponentForLayoutInspection.tsx", language: "TypeScript", lines: 110 + i * 20, size: 4400 + i * 800 },
    { path: "src/styles/synthetic-dashboard.css", language: "CSS", lines: 45, size: 1200 },
  ],
  totalFiles: 2,
  totalLines: 155 + i * 20,
  totalSize: 5600 + i * 800,
  languageCounts: { TypeScript: 110 + i * 20, CSS: 45 },
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
  hasCode: true,
}));
const inventory = {
  summary: {
    totalProjects: 2,
    projectsWithCode: 2,
    totalFiles: 4,
    totalLines: 330,
    totalSize: 12000,
    averageLinesPerProject: 165,
  },
  languageBreakdown: {
    TypeScript: { lines: 240, files: 2, projects: 2 },
    CSS: { lines: 90, files: 2, projects: 2 },
  },
  projects: inventoryProjects,
};

// Parent runner intercepts GETs and serializes these plain JSON-compatible values.
export function fixtures(path) {
  if (path === "/api/projects") return projects.map(({ generatedCode, ...summary }) => summary);
  const project = projects.find(p => path === `/api/projects/${p.id}`);
  if (project) return { ...project, messages: [], generatedFiles: [], versions: [] };
  if (path === "/api/analytics/overview") return overview;
  if (path === "/api/analytics/insights") return insights;
  if (path === "/api/analytics/events") return events;
  if (path === "/api/analytics/code-inventory") return inventory;
  return undefined;
}

const visible = async (page, selector) => {
  await page.locator(selector).waitFor({ state: "visible" });
  assert.equal(await page.locator(selector).isVisible(), true, `${selector} must be visible`);
};

const positiveBox = async (locator, label) => {
  const box = await locator.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, `${label} must have positive rendered width and height`);
  return box;
};

export async function scenarios({ visit }) {
  await visit("Projects populated selection", "/agents", async (page) => {
    await page.locator('[data-testid="tab-projects"]').click();
    for (const p of projects) {
      await visible(page, `[data-testid="card-project-${p.id}"]`);
      assert.ok((await page.locator(`[data-testid="card-project-${p.id}"]`).innerText()).includes(p.name));
    }
    await page.locator('[data-testid="button-compare"]').click();
    await page.locator(`[data-testid="card-project-${projects[0].id}"]`).click();
    await page.locator(`[data-testid="card-project-${projects[1].id}"]`).click();
    await visible(page, '[data-testid="button-open-compare-view"]');
  });

  await visit("Projects populated comparison", "/agents", async (page) => {
    await page.locator('[data-testid="tab-projects"]').click();
    await visible(page, `[data-testid="card-project-${projects[0].id}"]`);
    await page.locator('[data-testid="button-compare"]').click();
    for (const p of projects) await page.locator(`[data-testid="card-project-${p.id}"]`).click();
    await page.locator('[data-testid="button-open-compare-view"]').click();
    await visible(page, '[data-testid="compare-view"]');
    await visible(page, '[data-testid="panel-compare-left"]');
    await visible(page, '[data-testid="panel-compare-right"]');
    await visible(page, '[data-testid="badge-similarity"]');
    const left = await positiveBox(page.locator('[data-testid="panel-compare-left"]'), "Left comparison panel");
    const right = await positiveBox(page.locator('[data-testid="panel-compare-right"]'), "Right comparison panel");
    assert.ok(left.x + left.width <= right.x + 2, "Comparison panels must not overlap");
    for (const side of ["left", "right"]) {
      const control = page.locator(`[data-testid="select-compare-${side}"]`);
      await control.scrollIntoViewIfNeeded();
      const box = await positiveBox(control, `${side} comparison selector`);
      const viewport = page.viewportSize();
      assert.ok(viewport && box.x >= -2 && box.x + box.width <= viewport.width + 2
        && box.y >= -2 && box.y + box.height <= viewport.height + 2,
      `${side} comparison selector must be reachable within viewport`);
    }
    for (const [side, p] of [["left", projects[0]], ["right", projects[1]]]) {
      assert.ok((await page.locator(`[data-testid="panel-compare-${side}"]`).innerText()).includes(p.name));
      assert.ok((await page.locator(`[data-testid="code-panel-${side}"]`).innerText()).includes(side === "left" ? "north" : "south"));
    }
  }, { screenshot: true });

  await visit("Analytics populated dashboard", "/analytics", async (page) => {
    await visible(page, '[data-testid="card-recent-trends"]');
    await visible(page, '[data-testid="card-template-usage"]');
    const trends = page.locator('[data-testid="card-recent-trends"] .bg-green-500');
    assert.equal(await trends.count(), 7, "Seven populated trend marks expected");
    for (let i = 0; i < 7; i++) await positiveBox(trends.nth(i), `Trend bar ${i + 1}`);
    await positiveBox(page.locator('[data-testid="card-template-usage"] .bg-primary').first(), "Template usage bar");
    await positiveBox(page.locator('[data-testid="card-performance"] .bg-green-500').first(), "Success distribution bar");
    await positiveBox(page.locator('[data-testid="card-performance"] .bg-red-500').first(), "Failure distribution bar");
    assert.ok((await page.locator('[data-testid="card-performance"]').innerText()).includes("Success: 9"));
    assert.ok((await page.locator('[data-testid="card-template-usage"]').innerText()).includes("7 (58%)"));
  }, { screenshot: true });
  await visit("Analytics populated insights", "/analytics", async (page) => {
    await page.locator('[data-testid="tab-insights"]').click();
    for (const insight of insights) {
      await visible(page, `[data-testid="insight-${insight.id}"]`);
      assert.ok((await page.locator(`[data-testid="insight-${insight.id}"]`).innerText()).includes(insight.title));
    }
  }, { screenshot: true });
  await visit("Analytics populated explorer", "/analytics", async (page) => {
    await page.locator('[data-testid="tab-explorer"]').click();
    for (const event of events) await visible(page, `[data-testid="event-${event.id}"]`);
    assert.match(await page.locator('[data-testid="event-layout-event-1"] p').first().innerText(),
      /^generation completed$/i, "Completed event must display its semantic type");
  }, { screenshot: true });
  await visit("Analytics populated portfolio", "/analytics", async (page) => {
    await page.locator('[data-testid="tab-portfolio"]').click();
    await visible(page, '[data-testid="lang-bar-typescript"]');
    await visible(page, '[data-testid="lang-bar-css"]');
    for (const language of ["typescript", "css"]) {
      await positiveBox(page.locator(`[data-testid="lang-bar-${language}"]`), `${language} language bar`);
    }
    assert.ok((await page.locator('[data-testid="stat-total-lines"]').innerText()).includes("330"));
    for (const p of projects) {
      await visible(page, `[data-testid="project-${p.id}"]`);
      assert.ok((await page.locator(`[data-testid="project-${p.id}"]`).innerText()).includes(p.name));
    }
  }, { screenshot: true });
}