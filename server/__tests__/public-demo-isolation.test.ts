import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import express from "express";
import request from "supertest";

// No database: storage falls back to the in-memory implementation, so these
// tests never touch real data.
vi.mock("../db", () => ({ db: null }));

const { publicDemoMiddleware, publicDemoStatus, VISITOR_COOKIE, verifyVisitorCookieValue } = await import("../middleware/public-demo");
const { default: projectRoutes } = await import("../routes/projects");
const { default: llmRoutes } = await import("../routes/llm");
const { default: businessHubRoutes } = await import("../routes/business-hub");
const { default: knowledgeBaseRoutes } = await import("../routes/knowledge-base");
const { storage } = await import("../storage");
const { runWithVisitor, getVisitorContext } = await import("../lib/public-demo");
const { encryptSettings, decryptSettings } = await import("../lib/visitor-settings-store");
const { getCloudSettings, setCloudSettings, getActiveLLMClient, RequestQueue } = await import("../llm-client");

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(publicDemoMiddleware());
  app.get("/api/visitor/status", (_req, res) => { res.json(publicDemoStatus()); });
  app.get("/api/health/live", (_req, res) => { res.json({ ok: true }); });
  app.use("/api/projects", projectRoutes);
  app.use("/api/projects", businessHubRoutes);
  app.use("/api/projects", knowledgeBaseRoutes);
  app.use("/api/llm", llmRoutes);
  app.use("/api/self-edit", (_req, res) => { res.json({ reached: true }); });
  app.use("/api/git", (_req, res) => { res.json({ reached: true }); });
  return app;
}

function cookieFrom(res: request.Response): string {
  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  const raw = header?.find(c => c.startsWith(`${VISITOR_COOKIE}=`));
  if (!raw) throw new Error("no visitor cookie issued");
  return raw.split(";")[0];
}

describe("public demo: two visitors are isolated", () => {
  const app = buildApp();
  let alice = "";
  let bob = "";

  beforeAll(async () => {
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    vi.stubEnv("SESSION_SECRET", "test-secret-test-secret-test-secret");
    alice = cookieFrom(await request(app).get("/api/visitor/status"));
    bob = cookieFrom(await request(app).get("/api/visitor/status"));
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("issues a signed, HttpOnly, Secure visitor cookie without any sign-in", async () => {
    const res = await request(app).get("/api/visitor/status");
    const raw = (res.headers["set-cookie"] as unknown as string[]).join(";");
    expect(raw).toMatch(/HttpOnly/);
    expect(raw).toMatch(/Secure/);
    expect(res.body.publicDemo).toBe(true);
    expect(res.body.blockedFeatures).toEqual(expect.arrayContaining(["self-edit", "git", "deploy", "local-build", "native-export", "runtime"]));
    expect(alice).not.toEqual(bob);
  });

  it("rejects a forged visitor cookie and issues a fresh identity", async () => {
    const forged = alice.replace(/\.[^.]+$/, ".forged");
    expect(verifyVisitorCookieValue(forged.split("=")[1])).toBeUndefined();
    const res = await request(app).get("/api/projects").set("Cookie", forged);
    expect(cookieFrom(res)).not.toEqual(alice);
  });

  it("shows each visitor only their own projects; others get 404", async () => {
    const created = await request(app).post("/api/projects").set("Cookie", alice).send({ name: "Alice app" });
    expect(created.status).toBe(200);
    const id = created.body.id as string;

    const aliceList = await request(app).get("/api/projects").set("Cookie", alice);
    expect(aliceList.body.map((p: { id: string }) => p.id)).toContain(id);

    const bobList = await request(app).get("/api/projects").set("Cookie", bob);
    expect(bobList.body.map((p: { id: string }) => p.id)).not.toContain(id);

    expect((await request(app).get(`/api/projects/${id}`).set("Cookie", bob)).status).toBe(404);
    expect((await request(app).put(`/api/projects/${id}`).set("Cookie", bob).send({ name: "hijack" })).status).toBe(404);
    expect((await request(app).delete(`/api/projects/${id}`).set("Cookie", bob)).status).toBe(404);
    expect((await request(app).get(`/api/projects/${id}`).set("Cookie", alice)).body.name).toBe("Alice app");
  });

  it("keeps cloud settings per visitor and never exposes keys", async () => {
    const saved = await request(app).post("/api/llm/cloud-settings").set("Cookie", alice)
      .send({ provider: "openai", apiKey: "sk-alice-secret", model: "gpt-test" });
    expect(saved.status).toBe(200);

    const aliceView = await request(app).get("/api/llm/cloud-settings").set("Cookie", alice);
    expect(aliceView.body).toMatchObject({ provider: "openai", hasApiKey: true });
    expect(JSON.stringify(aliceView.body)).not.toContain("sk-alice-secret");

    const bobView = await request(app).get("/api/llm/cloud-settings").set("Cookie", bob);
    expect(bobView.body).toMatchObject({ provider: "none", hasApiKey: false });
  });

  it("does not let a visitor select the operator's Replit AI", async () => {
    const res = await request(app).post("/api/llm/cloud-settings").set("Cookie", bob).send({ provider: "replit" });
    expect(res.status).toBe(400);
  });

  it("never rate limits or cookies health probes and cookieless asset hits", async () => {
    for (let i = 0; i < 40; i++) {
      const res = await request(app).get("/api/health/live");
      expect(res.status).toBe(200);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
    const asset = await request(app).head("/");
    expect(asset.headers["set-cookie"]).toBeUndefined();
  });

  it("stops a visitor from changing another visitor's child records through their own project", async () => {
    const aliceProject = (await request(app).post("/api/projects").set("Cookie", alice).send({ name: "A" })).body.id as string;
    const bobProject = (await request(app).post("/api/projects").set("Cookie", bob).send({ name: "B" })).body.id as string;

    // Seed Alice's child records directly (as the app would).
    const visitor = (cookie: string) => ({ visitorId: verifyVisitorCookieValue(cookie.split("=")[1])!, cloudSettings: { provider: "none" as const } });
    const { deliverableId, entryId } = await runWithVisitor(visitor(alice), async () => {
      const hub = await storage.createBusinessHub({ projectId: aliceProject } as never);
      const deliverable = await storage.createHubDeliverable({ hubId: hub.id, type: "plan", title: "secret plan", content: "x", executiveId: "ceo" } as never);
      const kb = await storage.createKnowledgeBase({ projectId: aliceProject } as never);
      const entry = await storage.createKnowledgeEntry({ knowledgeBaseId: kb.id, projectId: aliceProject, title: "t", content: "c" } as never);
      return { deliverableId: deliverable.id, entryId: entry.id };
    });
    await runWithVisitor(visitor(bob), () => storage.createBusinessHub({ projectId: bobProject } as never));

    const patch = await request(app).patch(`/api/projects/${bobProject}/business-hub/deliverables/${deliverableId}`).set("Cookie", bob).send({ title: "hijacked" });
    expect(patch.status).toBe(404);
    const del = await request(app).delete(`/api/projects/${bobProject}/knowledge-base/entries/${entryId}`).set("Cookie", bob);
    expect(del.status).toBe(404);

    const ownPatch = await request(app).patch(`/api/projects/${aliceProject}/business-hub/deliverables/${deliverableId}`).set("Cookie", alice).send({ title: "updated" });
    expect(ownPatch.status).toBe(200);
    expect(ownPatch.body.deliverable?.title ?? ownPatch.body.title).toBe("updated");
  });

  it.each([
    "http://127.0.0.1:1234/v1", "http://localhost:1234/v1", "http://[::1]:1234/v1", "http://10.0.0.5/v1",
    "http://192.168.1.20:1234/v1", "http://169.254.169.254/latest", "http://metadata.google.internal/v1",
  ])("rejects connection checks to internal address %s", async endpoint => {
    const res = await request(app).post("/api/llm/status").set("Cookie", alice).send({ endpoint });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ connected: false, code: "SSRF_BLOCKED" });
  });

  it("requires an endpoint for the connection check instead of probing the server's own LM Studio", async () => {
    const res = await request(app).post("/api/llm/status").set("Cookie", alice).send({});
    expect(res.status).toBe(400);
    expect(res.body.connected).toBe(false);
  });

  it("rejects saving a custom provider that points at an internal address", async () => {
    const res = await request(app).post("/api/llm/cloud-settings").set("Cookie", bob)
      .send({ provider: "custom", apiKey: "k", customEndpoint: "http://10.1.2.3/v1" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("SSRF_BLOCKED");
  });

  it("lets Build use the visitor's own cloud key, and only that visitor's", async () => {
    const id = (cookie: string) => verifyVisitorCookieValue(cookie.split("=")[1])!;
    const withKey = runWithVisitor({ visitorId: id(alice), cloudSettings: { provider: "openai", apiKey: "sk-alice" } }, () => getActiveLLMClient());
    expect(withKey).toMatchObject({ isCloud: true, provider: "openai" });
    const withoutKey = runWithVisitor({ visitorId: id(bob), cloudSettings: { provider: "none" } }, () => getActiveLLMClient());
    expect(withoutKey.isCloud).toBe(false);
  });

  it("blocks server-acting tools however the path is capitalised", async () => {
    for (const path of ["/API/self-edit/files", "/Api/Git/status", "/api/SELF-EDIT/files", "/API/Deploy/x"]) {
      const res = await request(app).get(path).set("Cookie", alice);
      expect(res.status, path).toBe(403);
      expect(res.body.code).toBe("PUBLIC_DEMO_BLOCKED");
    }
  });

  it("checks project ownership however the path is capitalised", async () => {
    const id = (await request(app).post("/api/projects").set("Cookie", alice).send({ name: "Caps" })).body.id as string;
    expect((await request(app).get(`/API/Projects/${id}`).set("Cookie", bob)).status).toBe(404);
    expect((await request(app).get(`/API/Projects/${id}`).set("Cookie", alice)).status).toBe(200);
  });

  it("blocks server-acting tools with a clear message", async () => {
    for (const path of ["/api/self-edit/files", "/api/git/status"]) {
      const res = await request(app).get(path).set("Cookie", alice);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("PUBLIC_DEMO_BLOCKED");
      expect(res.body.error).toMatch(/public demo/i);
    }
  });

});

describe("local mode is unchanged", () => {
  it("issues no cookie, applies no allowlist and shows all projects", async () => {
    vi.stubEnv("REPLIT_DEPLOYMENT", "");
    try {
      const app = buildApp();
      const status = await request(app).get("/api/visitor/status");
      expect(status.headers["set-cookie"]).toBeUndefined();
      expect(status.body).toMatchObject({ publicDemo: false, blockedFeatures: [] });

      const created = await request(app).post("/api/projects").send({ name: "Local app" });
      expect(created.status).toBe(200);
      const list = await request(app).get("/api/projects");
      expect(list.body.map((p: { id: string }) => p.id)).toContain(created.body.id);
      // Projects made by public-demo visitors are not the operator's, but the
      // operator (no visitor scope) still sees everything locally.
      expect(list.body.length).toBeGreaterThanOrEqual(2);

      expect((await request(app).get("/api/self-edit/files")).body).toEqual({ reached: true });

      // Local use keeps checking the operator's own LM Studio on this computer.
      const local = await request(app).post("/api/llm/status").send({ endpoint: "http://127.0.0.1:9/v1" });
      expect(local.status).toBe(200);
      expect(local.body.code).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the operator's settings separate from visitor settings", () => {
    setCloudSettings({ provider: "groq", apiKey: "gsk-operator" });
    expect(getCloudSettings()).toMatchObject({ provider: "groq", apiKey: "gsk-operator" });
    setCloudSettings({ provider: "none" });
  });
});

describe("visitor settings encryption", () => {
  it("round-trips and does not store plaintext keys", () => {
    const env = { SESSION_SECRET: "another-test-secret-value" } as NodeJS.ProcessEnv;
    const payload = encryptSettings({ provider: "openai", apiKey: "sk-plain" }, env);
    expect(payload).not.toContain("sk-plain");
    expect(decryptSettings(payload, env)).toMatchObject({ provider: "openai", apiKey: "sk-plain" });
    expect(() => decryptSettings(payload, { SESSION_SECRET: "a-different-secret-value" } as NodeJS.ProcessEnv)).toThrow();
  });
});

describe("queued AI calls keep the caller's visitor", () => {
  it("runs each queued call with the settings of the visitor who queued it", async () => {
    const queue = new RequestQueue(1, 10);
    const alice = { visitorId: "alice-visitor-0001", cloudSettings: { provider: "openai" as const, apiKey: "sk-alice" } };
    const bob = { visitorId: "bob-visitor-00001", cloudSettings: { provider: "groq" as const, apiKey: "gsk-bob" } };
    let releaseAlice!: () => void;
    const aliceGate = new Promise<void>(resolve => { releaseAlice = resolve; });

    const aliceRun = runWithVisitor(alice, () => queue.enqueue(async () => {
      await aliceGate;
      return getVisitorContext()?.visitorId;
    }));
    // Bob's call waits in the queue and is started from Alice's completion.
    const bobRun = runWithVisitor(bob, () => queue.enqueue(async () => ({
      visitorId: getVisitorContext()?.visitorId,
      key: getCloudSettings().apiKey,
    })));
    const operatorRun = queue.enqueue(async () => getVisitorContext());

    releaseAlice();
    expect(await aliceRun).toBe("alice-visitor-0001");
    expect(await bobRun).toEqual({ visitorId: "bob-visitor-00001", key: "gsk-bob" });
    expect(await operatorRun).toBeUndefined();
  });
});
