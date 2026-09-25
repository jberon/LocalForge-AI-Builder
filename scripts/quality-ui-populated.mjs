import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Browser-only qualification: the application receives synthetic responses.
// Never allow an API request (including an unknown GET) to fall through.
export async function runPopulated({ context, base, output, fallbackFixtures }) {
  const data = await import("./quality-ui-populated-data.mjs");
  const states = await import("./quality-ui-populated-states.mjs");
  const results = [];
  const network = { mockedGets: {}, deniedMutations: {}, deniedExternal: 0 };
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) {
      network.deniedExternal++;
      return route.abort("blockedbyclient");
    }
    if (url.pathname.startsWith("/api/")) {
      if (request.method() !== "GET") {
        network.deniedMutations[url.pathname] = (network.deniedMutations[url.pathname] || 0) + 1;
        return route.fulfill({ status: 403, contentType: "application/json", body: '{"error":"Fixture blocks mutations"}' });
      }
      const body = url.pathname === "/api/projects"
        ? [...data.fixtures(url.pathname), ...states.fixtures(url.pathname)]
        : states.fixtures(url.pathname) ?? data.fixtures(url.pathname) ?? fallbackFixtures(url.pathname);
      network.mockedGets[url.pathname] = (network.mockedGets[url.pathname] || 0) + 1;
      return route.fulfill({
        status: body == null ? 404 : 200, contentType: "application/json",
        body: JSON.stringify(body ?? { error: "No synthetic fixture for this endpoint" }),
      });
    }
    if (request.method() !== "GET") return route.abort("blockedbyclient");
    return route.continue();
  });
  const widths = [320, 768, 1440];
  const requested = Number(process.argv[4]);
  const scope = process.argv[3] || "all";
  assert(["all", "data", "states"].includes(scope), "Unknown populated scope");
  assert(!requested || widths.includes(requested), "Unsupported populated width");
  for (const width of widths.filter(w => !requested || w === requested)) {
    const size = { width, height: width === 320 ? 740 : 900 };
    const visit = async (surface, path, exercise, options = {}) => {
      const page = await context.newPage();
      const entry = { surface, path, ...size, semanticAssertionsPassed: false };
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      page.setDefaultTimeout(8000);
      await page.setViewportSize(size);
      await page.addInitScript(() => {
        localStorage.clear();
        localStorage.setItem("localforge-experience-level", "advanced");
        localStorage.setItem("theme", "light");
      });
      try {
        await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 20000 });
        await page.locator('[data-testid="loader-page"]').waitFor({ state: "hidden", timeout: 15000 });
        await exercise(page);
        entry.semanticAssertionsPassed = true;
        await page.waitForTimeout(450);
        Object.assign(entry, await page.evaluate(() => {
          const visible = el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
          const overlays = [...document.querySelectorAll('[role="dialog"],[role="listbox"]')].filter(visible).map(el => {
            const r = el.getBoundingClientRect();
            return { role: el.getAttribute("role"), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          });
          return {
            viewport: innerWidth, documentWidth: document.documentElement.scrollWidth,
            overlays, textLength: document.body.innerText.length,
            errorBoundary: document.body.innerText.includes("An unexpected error occurred"),
          };
        }));
        assert(entry.textLength > 100 && !entry.errorBoundary, "Empty content or error boundary");
        assert.equal(errors.length, 0, `Uncaught browser errors: ${errors.join("; ")}`);
        assert(entry.documentWidth <= width + 3, `Document overflow: ${entry.documentWidth} > ${width}`);
        for (const rect of entry.overlays) {
          assert(rect.left >= -2 && rect.right <= width + 2 && rect.top >= -2 && rect.bottom <= size.height + 2,
            `Offscreen ${rect.role}: ${JSON.stringify(rect)}`);
        }
      } catch (error) {
        entry.error = String(error);
      } finally {
        if (options.screenshot !== false) {
          entry.screenshot = `ui-layout-populated-${surface.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${width}.jpg`;
          await page.screenshot({ path: join(output, entry.screenshot), type: "jpeg", quality: 75, fullPage: true });
        }
        results.push(entry);
        console.log(`${surface} ${width}px: ${entry.error || "PASS"}`);
        await page.close();
      }
    };
    if (scope !== "states") await data.scenarios({ visit });
    if (scope !== "data") await states.scenarios({ visit });
  }
  const failures = results.filter(result => result.error);
  writeFileSync(join(output, `ui-layout-populated-${scope}${requested ? `-${requested}` : ""}.json`), JSON.stringify({
    qualification: "Synthetic intercepted browser fixtures only; no backend/provider qualification",
    network, results, failures: failures.length,
  }, null, 2) + "\n");
  assert(results.length > 0, "No populated scenarios ran");
  console.log(`Populated visual fixture: ${results.length} visits; ${failures.length} layout/semantic failures (see evidence JSON)`);
  if (failures.length) process.exitCode = 1;
}