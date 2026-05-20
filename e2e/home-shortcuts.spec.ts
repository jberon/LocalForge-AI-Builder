import { test, expect, Page } from "@playwright/test";

const DISMISS_KEY = "localforge-tip-pill-dismissed";

async function gotoHome(page: Page, { dismissedTip = false }: { dismissedTip?: boolean } = {}) {
  if (dismissedTip) {
    // Pre-seed the dismissed flag on every navigation (including reload).
    await page.addInitScript((key) => {
      try {
        window.localStorage.setItem(key, "true");
      } catch {}
    }, DISMISS_KEY);
  }
  // Otherwise rely on the fresh Playwright context starting with empty
  // localStorage so the dismissal flag set during the test survives reload.

  await page.goto("/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("textarea-home-prompt")).toBeVisible();
}

function mod(): "Meta" | "Control" {
  return process.platform === "darwin" ? "Meta" : "Control";
}

test.describe("Home screen global shortcuts", () => {
  test("⌘, navigates to Settings", async ({ page }) => {
    await gotoHome(page);
    await page.keyboard.press(`${mod()}+,`);
    await page.waitForURL("**/settings", { timeout: 10_000 });
    expect(new URL(page.url()).pathname).toBe("/settings");
  });

  test("⌘/ focuses the home composer textarea", async ({ page }) => {
    await gotoHome(page);

    const composer = page.getByTestId("textarea-home-prompt");
    // The composer can be momentarily disabled while the connection check
    // resolves. Wait for it to be enabled so .focus() actually lands.
    await expect.poll(async () => composer.isDisabled(), { timeout: 10_000 }).toBe(false);

    // Move focus away first, then trigger the shortcut and re-check.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await expect(composer).not.toBeFocused();

    await page.keyboard.press(`${mod()}+/`);
    await expect(composer).toBeFocused({ timeout: 5_000 });
  });

  test("⌘B toggles the sidebar state", async ({ page }) => {
    await gotoHome(page);
    // The desktop sidebar wrapper carries the data-state attribute.
    const sidebar = page.locator('[data-slot="sidebar"]').first();
    await expect(sidebar).toBeAttached();

    const initialState = await sidebar.getAttribute("data-state");
    expect(initialState).not.toBeNull();

    // Click into the main area first so the keyboard target isn't an input.
    await page.mouse.move(640, 400);

    await page.keyboard.press(`${mod()}+b`);
    await expect
      .poll(async () => sidebar.getAttribute("data-state"), { timeout: 5_000 })
      .not.toBe(initialState);

    await page.keyboard.press(`${mod()}+b`);
    await expect
      .poll(async () => sidebar.getAttribute("data-state"), { timeout: 5_000 })
      .toBe(initialState);
  });

  test("⌘↓ navigates forward to the first recent project", async ({ page }) => {
    await gotoHome(page);

    const projectCards = page.locator('[data-testid^="card-recent-project-"]');
    const count = await projectCards.count();
    test.skip(count === 0, "No recent projects in this environment");

    const firstTestId = await projectCards.first().getAttribute("data-testid");
    const expectedId = firstTestId?.replace("card-recent-project-", "");
    test.skip(!expectedId, "Recent project id not discoverable");

    await page.keyboard.press(`${mod()}+ArrowDown`);
    await page.waitForFunction(
      (id) => window.location.pathname.includes(id),
      expectedId!,
      { timeout: 10_000 },
    );
    expect(page.url()).toContain(expectedId!);
  });

  test("⌘↑ navigates backward to the last recent project (wraps from -1)", async ({ page }) => {
    await gotoHome(page);

    const projectCards = page.locator('[data-testid^="card-recent-project-"]');
    const count = await projectCards.count();
    test.skip(count === 0, "No recent projects in this environment");

    // The hook starts navIdx at -1, so the first ⌘↑ press wraps to the
    // last item in the recent-projects list.
    const lastTestId = await projectCards.nth(count - 1).getAttribute("data-testid");
    const expectedId = lastTestId?.replace("card-recent-project-", "");
    test.skip(!expectedId, "Recent project id not discoverable");

    await page.keyboard.press(`${mod()}+ArrowUp`);
    await page.waitForFunction(
      (id) => window.location.pathname.includes(id),
      expectedId!,
      { timeout: 10_000 },
    );
    expect(page.url()).toContain(expectedId!);
  });
});

test.describe("Idle tip pill", () => {
  test("appears after the idle delay, hides on first interaction, and does not return", async ({
    page,
  }) => {
    await gotoHome(page);

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.mouse.move(10, 10);

    const pill = page.getByTestId("idle-tip-pill");
    await expect(pill).toBeVisible({ timeout: 15_000 });

    // First interaction after appearing must hide the pill.
    await page.keyboard.press("a");
    await expect(pill).toBeHidden({ timeout: 5_000 });

    // The dismissal flag must be persisted so it doesn't return.
    await expect
      .poll(
        async () => page.evaluate((key) => window.localStorage.getItem(key), DISMISS_KEY),
        { timeout: 5_000 },
      )
      .toBe("true");

    // Wait beyond the idle window and confirm the pill does not re-appear in
    // the same session after dismissal.
    await page.waitForTimeout(7_000);
    await expect(pill).toBeHidden();

    // Reload and confirm the pill stays gone across reload (the persisted
    // flag survives because we are reloading the same browser context).
    await page.reload();
    await expect(page.getByTestId("home-screen")).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.mouse.move(10, 10);
    await page.waitForTimeout(7_000);
    await expect(page.getByTestId("idle-tip-pill")).toHaveCount(0);
  });

  test("stays dismissed across reload when the flag is pre-seeded", async ({ page }) => {
    // Seed the dismissed flag before the first navigation so the pill should
    // never appear, even after a full idle window.
    await gotoHome(page, { dismissedTip: true });

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.mouse.move(10, 10);
    await page.waitForTimeout(7_000);
    await expect(page.getByTestId("idle-tip-pill")).toHaveCount(0);
  });
});
