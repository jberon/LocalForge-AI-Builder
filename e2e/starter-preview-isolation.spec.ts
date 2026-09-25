import { test, expect } from "@playwright/test";

test("opaque starter preview frames cannot access host storage or each other's project records", async ({ page }) => {
  await page.goto("/");
  const [firstId, secondId] = await page.evaluate(async () => {
    const modulePath = "/src/components/preview/starter-storage-bridge.ts";
    const { attachStarterStorageBridge, starterStorageBootstrap } =
      await import(modulePath);
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) {
      const frame = document.createElement("iframe");
      frame.name = id;
      frame.setAttribute("sandbox", "allow-scripts allow-forms");
      frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"><script>${starterStorageBootstrap}</script>`;
      document.body.appendChild(frame);
      await new Promise<void>(resolve => frame.addEventListener("load", () => resolve(), { once: true }));
      attachStarterStorageBridge(frame, id);
    }
    return ids;
  });
  const first = page.frame({ name: firstId })!;
  const second = page.frame({ name: secondId })!;
  expect(await first.evaluate(() => {
    try { localStorage.getItem("anything"); return false; } catch { return true; }
  })).toBe(true);
  expect(await first.evaluate(() => {
    try { window.parent.localStorage.getItem("anything"); return false; } catch { return true; }
  })).toBe(true);
  expect(await first.evaluate(async () => {
    await (window as any).__LOCALFORGE_PREVIEW_STORE__.write(JSON.stringify({ records: ["one"] }));
    return (window as any).__LOCALFORGE_PREVIEW_STORE__.read();
  })).toBe('{"records":["one"]}');
  expect(await second.evaluate(() => (window as any).__LOCALFORGE_PREVIEW_STORE__.read())).toBeNull();
  expect(await second.evaluate(async () => {
    await (window as any).__LOCALFORGE_PREVIEW_STORE__.write(JSON.stringify({ records: ["two"] }));
    return (window as any).__LOCALFORGE_PREVIEW_STORE__.read();
  })).toBe('{"records":["two"]}');
  expect(await first.evaluate(() => (window as any).__LOCALFORGE_PREVIEW_STORE__.read())).toBe('{"records":["one"]}');
  expect(await first.evaluate(async () => {
    try { await fetch("/api/projects"); return false; } catch { return true; }
  })).toBe(true);
  await page.evaluate(ids => {
    for (const id of ids) {
      localStorage.removeItem(`localforge-preview-project:${id}`);
      document.querySelector(`iframe[name="${id}"]`)?.remove();
    }
  }, [firstId, secondId]);
});