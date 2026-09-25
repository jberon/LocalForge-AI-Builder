import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// This is an intercepted *visual* fixture against an already-running dev server,
// not an end-to-end test. No API request or external request may reach the network.
const base = "http://127.0.0.1:5000";
const desktopZoom = process.argv[2] === "desktop-zoom";
const populatedOnly = process.argv[2] === "populated";
const secondaryOnly = process.argv[2] === "secondary";
const secondaryScope = process.argv[3] || "all";
const secondaryWidth = Number(process.argv[4]) || 0;
const phase = process.argv[2] === "after" ? "after" : "before";
const output = "docs/quality/evidence";
mkdirSync(output, { recursive: true });
const longName = "A very long synthetic project name for checking responsive layouts — 2026";
const project = {
  id: "layout-fixture",
  name: longName,
  description: "Synthetic visual fixture only",
  messages: [],
  generatedCode: "",
  generatedFiles: [
    { path: "src/components/LongUnbrokenComponentFilenameForResponsiveLayoutTesting.tsx", content: "// synthetic inert fixture\n" },
    { path: "src/App.tsx", content: "// inert, never built or executed\n" },
  ],
  versions: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
const singleProject = {
  ...project,
  id: "layout-single",
  generatedFiles: [],
  generatedCode: "<!doctype html><html><body><p>Inert visual fixture</p></body></html>",
};
const json = (value) => ({ status: 200, contentType: "application/json", body: JSON.stringify(value) });
const fixtures = (url) => {
  if (url === "/api/projects") return [project];
  if (url === "/api/projects/layout-fixture") return project;
  if (url === "/api/projects/layout-single") return singleProject;
  if (url === "/api/projects/layout-fixture/versions") return [];
  if (url === "/api/projects/layout-kb/knowledge-base") return {
    knowledgeBase: { id: "kb-fixture", projectId: "layout-kb", name: longName, status: "active", entryCount: 1 },
    isResearching: false, entryCount: 1,
  };
  if (url === "/api/projects/layout-kb/knowledge-base/entries") return {
    entries: [{
      id: "entry-fixture", knowledgeBaseId: "kb-fixture", projectId: "layout-kb",
      title: "A very long synthetic research entry about responsive layouts with additional words",
      content: "Inert synthetic notes. ".repeat(10), summary: "Inert visual fixture",
      sourceUrl: "https://example.invalid/an-extremely-long-synthetic-source-path-that-is-not-opened",
      sourceType: "manual", category: "general", tags: ["layout"],
      relevanceScore: 0.9, metadata: {}, createdAt: 1767225600000,
    }],
    total: 1,
  };
  if (url === "/api/llm/cloud-settings") return { provider: "none", hasApiKey: false };
  if (url === "/api/analytics/insights" || url === "/api/analytics/events") return [];
  if (url === "/api/analytics/code-inventory") return { summary: {
    totalProjects: 0, projectsWithCode: 0, totalFiles: 0,
    totalLines: 0, totalSize: 0, averageLinesPerProject: 0,
  }, languageBreakdown: {}, projects: [] };
  if (url === "/api/analytics/overview") return {
    totalProjects: 0, totalGenerations: 0, totalTokens: 0, totalCost: 0,
    recentActivity: [], dailyGenerations: [], modelUsage: [],
    templateUsage: {}, recentTrends: [], successRate: 0, averageGenerationTime: 0,
  };
  return null;
};
const routes = ["/", "/settings", "/analytics", "/agents", "/preview/layout-fixture", "/preview/layout-single", "/platform-editor", "/business-hub/layout-fixture", "/knowledge-base/layout-fixture", "/nonexistent"];
const sizes = [
  { width: 320, height: 680 }, { width: 390, height: 844 },
  { width: 768, height: 600 }, { width: 1024, height: 768 },
  { width: 1440, height: 900 }, { width: 768, height: 360 },
];
const browser = await chromium.launch({
  headless: !desktopZoom,
  executablePath: "/repl/tools/bin/chromium",
  args: ["--no-sandbox", "--disable-background-networking", ...(desktopZoom ? ["--window-size=1440,1000"] : [])],
});
const observations = [];
const interactions = [];
const secondary = [];
try {
  const context = await browser.newContext({ viewport: desktopZoom ? null : sizes[0], serviceWorkers: "block" });
  // Block websocket API/provider traffic too; HTTP routing does not cover it.
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== base) return route.abort("blockedbyclient");
    if (url.pathname.startsWith("/api/")) {
      if (req.method() !== "GET") return route.fulfill({ status: 403, contentType: "application/json", body: '{"error":"Fixture blocks mutations"}' });
      const result = fixtures(url.pathname);
      return route.fulfill(result === null
        ? { status: 404, contentType: "application/json", body: '{"error":"No synthetic fixture for this endpoint"}' }
        : json(result));
    }
    if (req.method() !== "GET") return route.abort("blockedbyclient");
    return route.continue();
  });
  if (desktopZoom) {
    const { checkDesktopZoom } = await import("./quality-desktop-zoom.mjs");
    await checkDesktopZoom(context, base, output);
  }
  if (populatedOnly) {
    const { runPopulated } = await import("./quality-ui-populated.mjs");
    await runPopulated({ context, base, output, fallbackFixtures: fixtures });
  }
  if (!secondaryOnly && !desktopZoom && !populatedOnly) {
  for (const size of sizes) {
    await context.setDefaultTimeout(4000);
    const page = await context.newPage();
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      localStorage.setItem("localforge-experience-level", "advanced");
      localStorage.setItem("localforge-sidebar-width", "220");
    });
    for (const path of routes) {
      let error = null;
      try {
        await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 12000 });
        await page.locator("#root").waitFor({ state: "visible", timeout: 6000 });
        await page.locator('[data-testid="loader-page"]').waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(400);
      } catch (err) {
        error = String(err);
      }
      const metrics = await page.evaluate(() => {
        const root = document.documentElement;
        const clientWidth = root.clientWidth;
        const offenders = [...document.querySelectorAll("*")].filter(el => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width && (rect.right > clientWidth + 3 || rect.left < -3)
            && !["fixed", "absolute"].includes(style.position)
            && !el.closest("[role=tablist]") && !el.closest("pre") && !el.closest("code");
        }).slice(0, 8).map(el => ({
          tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 90),
          text: (el.textContent || "").trim().slice(0, 60),
          right: Math.round(el.getBoundingClientRect().right),
        }));
        return {
          documentWidth: root.scrollWidth, viewport: clientWidth,
          offenders,
          visibleText: document.body.innerText.slice(0, 140),
        };
      });
      const entry = { phase, path, ...size, ...metrics, error };
      observations.push(entry);
      console.log(`${path.padEnd(30)} ${size.width}x${size.height}: document=${metrics.documentWidth} offenders=${metrics.offenders.length} ${error || ""}`);
      if ((size.width === 320 && ["/", "/settings", "/analytics", "/preview/layout-fixture", "/preview/layout-single", "/agents", "/platform-editor", "/business-hub/layout-fixture", "/knowledge-base/layout-fixture"].includes(path))
        || (size.width === 768 && path === "/settings")
        || (size.width === 1440 && ["/", "/preview/layout-fixture"].includes(path))) {
        const name = path === "/" ? "home" : path === "/preview/layout-single" ? "preview-single" : path.split("/")[1];
        await page.screenshot({ path: join(output, `ui-layout-${phase}-${name}-${size.width}.jpg`), type: "jpeg", quality: 75 });
      }
    }
    await page.close();
  }
  // Read-only state visits. Browser API mutations are always denied above.
  for (const size of [{ width: 320, height: 680 }, { width: 390, height: 844 }, { width: 768, height: 600 }, { width: 1024, height: 768 }]) {
    for (const level of ["beginner", "intermediate", "advanced"]) {
      const page = await context.newPage();
      await page.setViewportSize(size);
      await page.addInitScript((value) => {
        localStorage.setItem("localforge-experience-level", value.level);
        localStorage.setItem("theme", value.theme);
      }, { level, theme: size.width === 320 || size.width === 1024 ? "dark" : "light" });
      await page.goto(base + "/settings");
      await page.locator('[data-testid="settings-page"]').waitFor({ timeout: 10000 });
      const tabs = await page.locator('[data-testid^="tab-"]').all();
      for (const tab of tabs) {
        if (!(await tab.isVisible())) continue;
        const name = await tab.getAttribute("data-testid");
        await tab.click();
        await page.waitForTimeout(70);
        const metric = await page.evaluate(() => ({ documentWidth: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
        interactions.push({ path: "/settings", size, level, theme: size.width === 320 || size.width === 1024 ? "dark" : "light", tab: name, ...metric });
      }
      await page.close();
    }
  }
  for (const size of [{ width: 320, height: 680 }, { width: 320, height: 360 }, { width: 768, height: 600 }, { width: 1440, height: 900 }]) {
    const page = await context.newPage();
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      localStorage.setItem("localforge-experience-level", "advanced");
    });
    await page.goto(base + "/");
    const projectCard = page.locator('[data-testid="card-project-layout-fixture"]');
    try {
      await projectCard.waitFor({ timeout: 10000 });
      await projectCard.click();
      await page.waitForTimeout(650);
      const metric = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        visibleText: document.body.innerText.slice(0, 220),
      }));
      interactions.push({ path: "/?project=layout-fixture", size, ...metric });
      await page.screenshot({ path: join(output, `ui-layout-${phase}-workspace-${size.width}${size.height === 360 ? "-short" : ""}.jpg`), type: "jpeg", quality: 75 });
      await page.locator('[data-testid="button-build-agent-layout-fixture"]').click();
      await page.locator('[data-testid="text-build-agent-title"]').waitFor();
      await page.waitForTimeout(400);
      const dialogMetric = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        dialogWidth: document.querySelector('[role="dialog"]')?.getBoundingClientRect().width,
        dialogLeft: Math.round(document.querySelector('[role="dialog"]')?.getBoundingClientRect().left ?? -1),
        dialogRight: Math.round(document.querySelector('[role="dialog"]')?.getBoundingClientRect().right ?? -1),
        dialogHeight: Math.round(document.querySelector('[role="dialog"]')?.getBoundingClientRect().height ?? -1),
        viewportHeight: document.documentElement.clientHeight,
      }));
      interactions.push({ path: "/?project=layout-fixture", surface: "Build with Agent dialog", size, ...dialogMetric });
      if (size.width === 320) await page.screenshot({ path: join(output, `ui-layout-${phase}-dialog-320${size.height === 360 ? "-short" : ""}.jpg`), type: "jpeg", quality: 75 });
      if (size.height === 360) {
        await page.locator('[role="dialog"]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
        const cancel = await page.getByRole("button", { name: "Cancel" }).boundingBox();
        if (!cancel || cancel.y < 0 || cancel.y + cancel.height > size.height) {
          throw new Error("Short-viewport dialog Cancel action is not reachable after scrolling");
        }
        await page.screenshot({ path: join(output, `ui-layout-${phase}-dialog-320-short-scrolled.jpg`), type: "jpeg", quality: 75 });
      }
      await page.keyboard.press("Escape");
    } catch (err) {
      interactions.push({ path: "/?project=layout-fixture", size, error: String(err) });
    }
    await page.close();
  }
  }
  if (secondaryOnly) {
    const inspect = async (page, surface, size, screenshot = false) => {
      await page.waitForTimeout(370);
      if (surface === "Preview export dialog") {
        await page.waitForFunction(() => {
          const el = document.querySelector('[data-testid="dialog-export"]');
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          return Math.abs(rect.left - (innerWidth - rect.width) / 2) < 2
            && Math.abs(rect.top - (innerHeight - rect.height) / 2) < 2;
        }, null, { timeout: 2500 });
      }
      const state = await page.evaluate(() => {
        const dialog = [...document.querySelectorAll('[role="dialog"]')].find((el) => el.getAttribute("data-state") === "open");
        const rect = dialog?.getBoundingClientRect();
        const floating = [...document.querySelectorAll('[role="listbox"],[role="menu"],[role="tooltip"]')]
          .findLast((el) => el.getBoundingClientRect().width > 0);
        const floatingRect = floating?.getBoundingClientRect();
        return {
          documentWidth: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
          dialogLeft: rect ? Math.round(rect.left) : null,
          dialogRight: rect ? Math.round(rect.right) : null,
          dialogTop: rect ? Math.round(rect.top) : null,
          dialogBottom: rect ? Math.round(rect.bottom) : null,
          viewportHeight: document.documentElement.clientHeight,
          dialogScroll: dialog ? dialog.scrollHeight - dialog.clientHeight : null,
          floatingRole: floating?.getAttribute("role") || null,
          floatingLeft: floatingRect ? Math.round(floatingRect.left) : null,
          floatingRight: floatingRect ? Math.round(floatingRect.right) : null,
          visibleText: document.body.innerText.slice(0, 150),
          offenders: [...document.querySelectorAll("*")].filter((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return rect.width > 0 && rect.right > document.documentElement.clientWidth + 3
              && style.position !== "fixed" && style.position !== "absolute";
          }).slice(0, 10).map((el) => ({
            tag: el.tagName, cls: String(el.className).slice(0, 85),
            text: el.textContent?.trim().slice(0, 45), right: Math.round(el.getBoundingClientRect().right),
          })),
          sidebar: (() => {
            const el = document.querySelector('[data-testid="button-strip-more"]')?.closest('[class*="overflow-y-auto"]');
            const task = document.querySelector('[data-testid="button-strip-task-board"]');
            return el ? { client: el.clientHeight, scroll: el.scrollHeight, top: el.scrollTop, taskY: task?.getBoundingClientRect().y } : null;
          })(),
        };
      });
      secondary.push({ surface, size, ...state });
      console.log(`${surface.padEnd(36)} ${size.width}x${size.height}: doc=${state.documentWidth} overlay=${state.dialogLeft ?? "-"}..${state.dialogRight ?? "-"}`);
      if (screenshot) await page.screenshot({
        path: join(output, `ui-layout-secondary-${surface.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${size.width}.jpg`),
        type: "jpeg", quality: 75,
      });
    };
    const visit = async (size, routePath, work) => {
      const page = await context.newPage();
      await page.setViewportSize(size);
      await page.addInitScript(() => {
        localStorage.setItem("localforge-experience-level", "advanced");
        localStorage.setItem("theme", "light");
        localStorage.removeItem("localforge-session");
      });
      page.setDefaultTimeout(5500);
      try {
        await page.goto(base + routePath, { waitUntil: "domcontentloaded", timeout: 12000 });
        await page.locator('[data-testid="loader-page"]').waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
        await work(page, size, inspect);
      } catch (err) {
        secondary.push({ surface: routePath, size, error: String(err) });
        console.error(`${routePath} ${size.width}px ${String(err).slice(0, 180)}`);
      } finally {
        await page.close();
      }
    };
    if (secondaryScope === "all") for (const size of [{ width: 320, height: 680 }, { width: 768, height: 600 }, { width: 1440, height: 900 }]) {
      await visit(size, "/analytics", async (page, s, record) => {
        for (const tab of ["dashboard", "insights", "explorer", "portfolio"]) {
          await page.locator(`[data-testid="tab-${tab}"]`).click();
          await record(page, `Analytics ${tab}`, s, s.width === 320 && tab === "portfolio");
        }
        await page.locator('[data-testid="select-date-filter"]').click();
        await record(page, "Analytics date menu", s);
      });
      await visit(size, "/agents", async (page, s, record) => {
        for (const tab of ["agents", "projects", "activity", "metrics"]) {
          await page.locator(`[data-testid="tab-${tab}"]`).click();
          await record(page, `Agents ${tab}`, s);
        }
      });
      await visit(size, "/preview/layout-fixture", async (page, s, record) => {
        await page.locator('[data-testid="button-toggle-review-multi"]').click();
        await record(page, "Multifile Review", s, s.width === 320);
      });
      await visit(size, "/preview/layout-single", async (page, s, record) => {
        await page.locator('[data-testid="button-toggle-review"]').click();
        await record(page, "Single-file Review", s);
        await page.locator('[data-testid="button-export"]').click();
        await record(page, "Preview export dialog", s, s.width === 320);
      });
    }
    if (["all", "knowledge"].includes(secondaryScope)) for (const size of [{ width: 320, height: 680 }, { width: 768, height: 600 }]) {
      await visit(size, "/knowledge-base/layout-kb", async (page, s, record) => {
        await page.locator('[data-testid="card-entry-entry-fixture"]').waitFor();
        await record(page, "Knowledge populated entry", s, s.width === 320);
        await page.locator('[data-testid="button-add-entry"]').click();
        await page.locator('[data-testid="input-manual-title"]').fill("A synthetic manual title long enough to reveal cramped input text but never saved");
        await page.locator('[data-testid="input-manual-content"]').fill("A long inert synthetic validation note. ".repeat(8));
        await page.locator('[data-testid="input-manual-url"]').fill("https://example.invalid/very-long-inert-synthetic-source-url-that-is-not-visited");
        await record(page, "Knowledge manual form", s, s.width === 320);
        await page.locator('[data-testid="select-category-filter"]').click();
        await record(page, "Knowledge category menu", s);
      });
      await visit(size, "/settings", async (page, s, record) => {
        await page.locator('[data-testid="tab-connection"]').click();
        await page.locator('[data-testid="input-settings-endpoint"]').fill("https://example.invalid/a-very-long-synthetic-url-that-is-never-connected");
        await record(page, "Settings long URL input", s);
      });
    }
    if (["all", "workspace"].includes(secondaryScope)) for (const size of [{ width: 320, height: 680 }, { width: 768, height: 600 }, { width: 1024, height: 768 }].filter(s => !secondaryWidth || s.width === secondaryWidth)) {
      await visit(size, "/", async (page, s, record) => {
        await page.locator('[data-testid="card-project-layout-fixture"]').click();
        await page.locator('[data-testid="button-project-selector"]').waitFor();
        await record(page, "Workspace active", s);
        const open = async (selector, label, screenshot = false) => {
          const button = page.locator(selector).first();
          if (!(await button.isVisible())) {
            secondary.push({ surface: label, size: s, blocked: `Not rendered in ${s.width}px advanced fixture` });
            return;
          }
          try {
            await button.click({ timeout: 5500 });
            await record(page, label, s, screenshot);
          } catch (err) {
            secondary.push({ surface: label, size: s, error: String(err) });
          } finally {
            if (await page.locator('[data-testid="button-close-enhancer"]').isVisible()) {
              await page.locator('[data-testid="button-close-enhancer"]').click();
            }
            await page.keyboard.press("Escape");
            await page.waitForTimeout(250);
            for (let attempt = 0; attempt < 4 && await page.locator('[role="dialog"][data-state="open"]').count(); attempt++) {
              await page.keyboard.press("Escape");
              await page.waitForTimeout(400);
            }
            if (await page.locator('[role="dialog"][data-state="open"]').count()) {
              secondary.push({ surface: label, size: s, error: "Dialog did not close after Escape" });
            }
          }
        };
        if (s.width < 768) {
          for (const tab of ["preview", "team", "tools"]) {
            await page.locator(`[data-testid="mobile-tab-${tab}"]`).click();
            await record(page, `Mobile workspace ${tab}`, s, tab === "tools");
          }
          for (const [key, label] of [
            ["files", "Mobile Files sheet"], ["database", "Mobile Database sheet"],
            ["insights", "Mobile AI Insights sheet"], ["testing", "Mobile Testing sheet"],
            ["model", "Mobile Model Router sheet"], ["import", "Mobile Import Design dialog"],
          ]) await open(`[data-testid="mobile-tool-${key}"]`, label, key === "files" || key === "settings");
        } else {
          for (const tab of ["preview", "team", "console"]) {
            await page.locator(`[data-testid="button-tab-${tab}"]`).click();
            await record(page, `Desktop workspace ${tab}`, s);
          }
          for (const key of ["files", "versions", "errors", "search", "security", "canvas", "share"]) {
            await open(`[data-testid="button-strip-${key}"]`, `Desktop ${key} panel`, key === "files");
          }
          await page.locator('[data-testid="button-strip-more"]').click();
          await record(page, "Desktop More tools expanded", s, s.width === 768);
          for (const key of [
            "components", "database", "prompt", "pipeline", "testing", "features",
            "dashboard", "ai-insights", "intelligence", "parallel", "smart-model",
            "image-import", "hooks", "task-board",
          ]) await open(`[data-testid="button-strip-${key}"]`, `Desktop ${key} tool`, s.width === 768 && ["pipeline", "features", "dashboard"].includes(key));
        }
        await open('[data-testid="button-project-selector"]', "Project selector menu");
        await open('[data-testid="button-header-more"]', "Project More menu");
        await page.locator('[data-testid="button-header-more"]').click();
        await open('[data-testid="menu-keyboard-shortcuts"]', "Keyboard shortcuts dialog", s.width === 320);
        for (const [key, label] of [
          ["share-project", "Project Share dialog"], ["fork-project", "Project Fork dialog"],
          ["save-template", "Save as Template dialog"],
        ]) {
          await page.locator('[data-testid="button-header-more"]').click();
          await open(`[data-testid="menu-${key}"]`, label);
        }
        if (s.width < 768) {
          await page.locator('[data-testid="mobile-tool-settings"]').click();
          await page.locator('[data-testid="settings-page"]').waitFor();
          await record(page, "Mobile Tools Settings navigation", s);
        } else {
          await page.locator('[data-testid="button-strip-research"]').click();
          await page.locator('[data-testid="text-kb-title"]').waitFor();
          await record(page, "Desktop Research navigation", s);
        }
      });
    }
    if (secondaryScope === "task-board") await visit({ width: 768, height: 600 }, "/", async (page, s, record) => {
      await page.locator('[data-testid="card-project-layout-fixture"]').click();
      await page.locator('[data-testid="button-strip-more"]').click();
      await page.locator('[data-testid="button-strip-task-board"]').click();
      await record(page, "Desktop task-board tool", s, true);
    });
    if (secondaryScope === "export") await visit({ width: 768, height: 600 }, "/preview/layout-single", async (page, s, record) => {
      await page.locator('[data-testid="button-toggle-review"]').click();
      await page.locator('[data-testid="button-export"]').click();
      await record(page, "Preview export dialog", s, true);
    });
    if (["all", "home"].includes(secondaryScope)) for (const size of [{ width: 320, height: 680 }, { width: 768, height: 600 }]) {
      await visit(size, "/", async (page, s, record) => {
        if (s.width < 768) {
          await page.locator('[data-testid="button-view-all-mobile"]').click();
          await record(page, "Mobile all-projects view", s, true);
          await page.locator('[data-testid="button-back-from-projects"]').click();
          await page.locator('[data-testid="button-mobile-settings"]').click();
          await page.locator('[data-testid="settings-page"]').waitFor();
          await record(page, "Mobile Home Settings navigation", s, true);
        } else {
          for (const [nav, label] of [
            ["projects", "Home Projects control center"], ["templates", "Home Templates gallery"],
            ["autopilot", "Home Autopilot view"], ["business-hub", "Home Business Hub view"],
            ["knowledge-base", "Home Research view"], ["git-publishing", "Home Git Publishing panel"],
            ["learn", "Home Documentation view"],
          ]) {
            await page.locator(`[data-testid="nav-${nav}"]`).click();
            await record(page, label, s, nav === "git-publishing");
          }
          for (const [button, label] of [
            ["button-import", "Home Code Import dialog"],
            ["button-template-select", "Home Template Selector dialog"],
          ]) {
            await page.locator(`[data-testid="${button}"]`).click();
            await record(page, label, s);
            await page.keyboard.press("Escape");
            await page.waitForTimeout(280);
          }
        }
      });
    }
    if (["all", "home"].includes(secondaryScope)) for (const [card, path, label] of [
      ["card-quick-knowledge-base", "/knowledge-base/layout-fixture", "Mobile quick Research navigation"],
      ["card-quick-business-hub", "/business-hub/layout-fixture", "Mobile quick Business Hub navigation"],
    ]) await visit({ width: 320, height: 680 }, "/", async (page, s, record) => {
      await page.locator(`[data-testid="${card}"]`).click();
      await page.waitForURL(`**${path}`);
      await record(page, label, s);
    });
    if (["all", "extras"].includes(secondaryScope)) for (const size of [{ width: 320, height: 680 }, { width: 768, height: 600 }]) {
      await visit(size, "/platform-editor", async (page, s, record) => {
        for (const [button, surface] of [
          ["button-toggle-files", "Platform file browser"],
          ["button-toggle-history", "Platform change history"],
          ["button-toggle-snapshots", "Platform snapshots"],
        ]) {
          await page.locator(`[data-testid="${button}"]`).click();
          await record(page, surface, s, s.width === 320 && button === "button-toggle-files");
        }
      });
      await visit(size, "/business-hub/layout-fixture", async (page, s, record) => {
        await page.locator('[data-testid="toggle-hub-settings"]').click();
        await record(page, "Business Hub settings", s);
        for (const [tab, label] of [
          ["panel-tab-team", "Business Hub activity"],
          ["panel-tab-deliverables", "Business Hub deliverables"],
          ["panel-tab-goals", "Business Hub goals"],
        ]) {
          await page.locator(`[data-testid="${tab}"]`).click();
          await record(page, label, s);
        }
      });
      await visit(size, "/settings", async (page, s, record) => {
        await page.locator('[data-testid="tab-cloud"]').click();
        await page.locator('[data-testid="switch-settings-use-cloud"]').click();
        await record(page, "Settings Cloud enabled unsaved", s);
        await page.locator('[data-testid="select-settings-primary-provider"]').click();
        await record(page, "Settings provider select menu", s, s.width === 320);
        await page.keyboard.press("Escape");
      });
    }
    if (["all", "extras"].includes(secondaryScope)) await visit({ width: 320, height: 360 }, "/", async (page, s, record) => {
      await page.locator('[data-testid="card-project-layout-fixture"]').click();
      await page.locator('[data-testid="mobile-tab-tools"]').click();
      for (const key of ["files", "database"]) {
        await page.locator(`[data-testid="mobile-tool-${key}"]`).click();
        await record(page, `Mobile short ${key} sheet`, s);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
      }
    });
    if (["all", "extras"].includes(secondaryScope)) await visit({ width: 1024, height: 768 }, "/", async (page, s, record) => {
      await page.locator('[data-testid="card-project-layout-fixture"]').click();
      await page.locator('[data-testid="button-strip-files"]').hover();
      await page.locator('[role="tooltip"]').first().waitFor();
      await record(page, "Workspace Files tooltip", s);
      await page.locator('[data-testid="button-header-settings"]').hover();
      await record(page, "Workspace Settings tooltip", s);
    });
  }
  await context.close();
} finally {
  await browser.close();
}
if (!secondaryOnly && !desktopZoom && !populatedOnly) {
  writeFileSync(join(output, `ui-layout-${phase}.json`), JSON.stringify(observations, null, 2) + "\n");
  writeFileSync(join(output, `ui-layout-${phase}-interactions.json`), JSON.stringify(interactions, null, 2) + "\n");
}
if (secondaryOnly) writeFileSync(join(output, `ui-layout-secondary${secondaryScope === "all" ? "" : `-${secondaryScope}`}${secondaryWidth ? `-${secondaryWidth}` : ""}.json`), JSON.stringify(secondary, null, 2) + "\n");
const failures = [...observations, ...interactions].filter(x =>
  (x.documentWidth > x.viewport + 3) || x.error
  || (Object.hasOwn(x, "visibleText") && x.path !== "/?project=layout-fixture" && (!x.visibleText || x.visibleText.includes("An unexpected error occurred")))
  || (x.dialogWidth && (x.dialogLeft < -2 || x.dialogRight > x.viewport + 2 || x.dialogHeight > x.viewportHeight + 2)));
for (const x of secondary) {
  if (x.error || x.documentWidth > x.viewport + 3
    || (x.floatingLeft !== null && (x.floatingLeft < -2 || x.floatingRight > x.viewport + 2))
    || (x.dialogLeft !== null && (x.dialogLeft < -2 || x.dialogRight > x.viewport + 2 || x.dialogTop < -2 || x.dialogBottom > x.viewportHeight + 2))) failures.push(x);
}
if (!populatedOnly) console.log(`Visual fixture: ${observations.length} route/viewport visits, ${interactions.length} state visits, ${secondary.length} secondary visits; ${failures.length} overflow/errors`);
if (failures.length) {
  for (const x of failures) console.error(`${x.path || x.surface} ${x.width || x.size?.width}px ${x.tab || ""}: ${x.error || `document ${x.documentWidth}>${x.viewport}`}`);
  process.exitCode = 1;
}