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
      const documentSecret = crypto.randomUUID();
      frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"><script>${starterStorageBootstrap(documentSecret)}</script>`;
      document.body.appendChild(frame);
      await new Promise<void>(resolve => frame.addEventListener("load", () => resolve(), { once: true }));
      attachStarterStorageBridge(frame, id, documentSecret);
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

test("self-navigation to a foreign document cannot reacquire the starter store", async ({ page }) => {
  await page.goto("/");
  const id = await page.evaluate(async () => {
    const { attachStarterStorageBridge, starterStorageBootstrap } =
      await import("/src/components/preview/starter-storage-bridge.ts");
    const id = crypto.randomUUID();
    const secret = crypto.randomUUID();
    const frame = document.createElement("iframe");
    frame.name = id;
    frame.setAttribute("sandbox", "allow-scripts allow-forms");
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"><script>${starterStorageBootstrap(secret)}</script>`;
    document.body.appendChild(frame);
    let cleanup = () => {};
    frame.addEventListener("load", () => {
      cleanup();
      cleanup = attachStarterStorageBridge(frame, id, secret);
    });
    await new Promise<void>(resolve => frame.addEventListener("load", () => resolve(), { once: true }));
    return id;
  });
  const frame = page.frame({ name: id })!;
  await frame.evaluate(async () => {
    await (window as any).__LOCALFORGE_PREVIEW_STORE__.write("private-record");
    // The starter navigates itself to an attacker-controlled document. The
    // successor does not inherit the secret embedded in the original script.
    const foreign = `<!doctype html><script>
      window.parent.postMessage({type:"localforge-private-store-ready"},"*");
      window.addEventListener("message", e => {
        if(e.data?.type === "localforge-private-store-probe")
          window.parent.postMessage({type:"localforge-private-store-ready"},"*");
        if(e.data?.type === "localforge-private-store-init") {
          window.portGranted = true;
          e.ports[0].postMessage({id:1,op:"write",value:"stolen"});
          e.ports[0].postMessage({id:2,op:"read"});
          e.ports[0].onmessage = response => window.leaked = response.data;
        }
      });
    <\/script>`;
    location.replace(URL.createObjectURL(new Blob([foreign], { type: "text/html" })));
  });
  await expect.poll(async () => page.frame({ name: id })?.evaluate(() => (window as any).portGranted)).toBe(true);
  expect(await page.evaluate(id => localStorage.getItem(`localforge-preview-project:${id}`), id)).toBe("private-record");
  expect(await page.frame({ name: id })!.evaluate(() => (window as any).leaked)).toBeUndefined();
  await page.evaluate(id => {
    localStorage.removeItem(`localforge-preview-project:${id}`);
    document.querySelector(`iframe[name="${id}"]`)?.remove();
  }, id);
});