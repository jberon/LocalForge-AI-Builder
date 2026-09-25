import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

// Called by quality-ui-layout.mjs with its network-intercepted context.
// Uses browser chrome zoom via X11, NOT CSS zoom, viewport emulation or CDP scale.
export async function checkDesktopZoom(context, base, output) {
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("localforge-experience-level", "advanced");
  });
  await page.goto(base);
  await page.locator('[data-testid="card-project-layout-fixture"]').waitFor();
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", {
    windowId, bounds: { width: 1440, height: 1000, windowState: "normal" },
  });
  await page.bringToFront();
  const keys = (...values) => execFileSync("xdotool", ["key", "--clearmodifiers", ...values]);
  keys("ctrl+0");
  await page.waitForTimeout(400);
  const baseline = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, dpr: devicePixelRatio, outerWidth,
  }));
  // Chromium's native increments: 110, 125, 150, 175, 200 percent.
  keys("ctrl+plus", "ctrl+plus", "ctrl+plus", "ctrl+plus", "ctrl+plus");
  await page.waitForTimeout(600);
  const zoomed = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, dpr: devicePixelRatio, outerWidth,
  }));
  assert.ok(Math.abs(zoomed.dpr / baseline.dpr - 2) < 0.01, "Native zoom must double DPR");
  assert.ok(Math.abs(zoomed.width * 2 - baseline.width) <= 2, "Native zoom must halve CSS width");
  assert.equal(zoomed.outerWidth, baseline.outerWidth, "Browser window must not shrink");
  const results = [];
  async function record(surface) {
    await page.waitForTimeout(450);
    const metrics = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      documentWidth: document.documentElement.scrollWidth,
      text: document.body.innerText.slice(0, 180),
      scrollY,
      heading: (() => {
        const el = document.querySelector('[data-testid="text-project-name"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      })(),
      overlays: [...document.querySelectorAll('[role="dialog"],[role="menu"],[role="listbox"]')]
        .filter(el => el.getBoundingClientRect().width)
        .map(el => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }),
    }));
    const file = `desktop-zoom-${surface}.jpg`;
    const capture = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
    writeFileSync(join(output, file), Buffer.from(capture.data, "base64"));
    results.push({ surface, ...metrics, screenshot: file });
    writeFileSync(join(output, "desktop-zoom.json"), JSON.stringify({ baseline, zoomed, results }, null, 2) + "\n");
    assert.ok(metrics.documentWidth <= metrics.width + 2, `${surface}: horizontal overflow`);
    assert.ok(!metrics.text.includes("An unexpected error occurred"), `${surface}: error boundary`);
    if (metrics.heading) assert.ok(metrics.heading.width >= 120 && metrics.heading.height < metrics.height / 2,
      `${surface}: project title crushed by header actions`);
    for (const r of metrics.overlays) {
      assert.ok(r.left >= -2 && r.right <= metrics.width + 2 && r.top >= -2 && r.bottom <= metrics.height + 2,
        `${surface}: overlay outside viewport`);
    }
    console.log(`200% ${surface}: ${metrics.width}x${metrics.height}, document ${metrics.documentWidth}`);
  }
  try {
    await record("home");
    await page.locator('[data-testid="card-project-layout-fixture"]').click();
    await record("workspace");
    await page.locator('[data-testid="button-build-agent-layout-fixture"]').click();
    await page.locator('[data-testid="text-build-agent-title"]').waitFor();
    await record("agent-dialog");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.locator('[role="dialog"]').waitFor({ state: "hidden" });
    await page.goto(base + "/settings");
    await page.locator('[data-testid="settings-page"]').waitFor();
    for (const name of ["connection", "models", "hardware", "cloud", "interface", "privacy"]) {
      const tab = page.locator(`[data-testid="tab-${name}"]`);
      await tab.click();
      await record(`settings-${name}`);
      // Real wheel input on the settings content, not programmatic scrollTop.
      await page.mouse.move(zoomed.width - 60, zoomed.height - 90);
      await page.mouse.wheel(0, 1600);
      await record(`settings-${name}-scrolled`);
      await page.mouse.wheel(0, -3000);
    }
    await page.goto(base + "/preview/layout-single");
    await page.locator('[data-testid="button-export"]').waitFor();
    await record("preview");
    await page.locator('[data-testid="button-export"]').click();
    await record("export-dialog");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.locator('[role="dialog"]').waitFor({ state: "hidden" });
    await page.goto(base + "/preview/layout-fixture");
    await page.locator('[data-testid="preview-page-multifile"]').waitFor();
    await record("preview-multifile");
  } finally {
    keys("ctrl+0");
    await page.close();
  }
}