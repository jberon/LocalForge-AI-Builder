import { afterAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { projects } from "@shared/schema";
import { db } from "../../db";
import { DatabaseStorage } from "../../storage";
import versionsRouter from "../../routes/versions";
import snapshotsRouter from "../../routes/snapshots";

if (process.env.QUALITY_DB_ISOLATED !== "1" ||
    !process.env.DATABASE_URL?.includes("?host=/tmp/quality-db.") ||
    !["prepare", "verify"].includes(process.env.QUALITY_DB_PHASE ?? "")) {
  throw new Error("Refusing DB qualification without isolated private Unix socket and phase");
}

const storage = new DatabaseStorage();
const app = express();
app.use(express.json());
app.use("/api/projects", versionsRouter, snapshotsRouter);
afterAll(async () => { await db!.$client.end(); });

const files = [
  { path: "App.tsx", content: "export default function App() { return 1; }" },
  { path: "src/secondary.ts", content: "export const secondary = true;" },
];
const model = { entities: [{ id: "entity", name: "Item", fields: [{ id: "title", name: "title", type: "text", required: true }] }], enableDatabase: true };
const plan = { summary: "Initial plan", steps: [], status: "approved", createdAt: 1 };
const originalMessage = { id: "message-1", role: "user", content: "Original brief", timestamp: 1 };

describe("real isolated PostgreSQL version and snapshot routes", () => {
  if (process.env.QUALITY_DB_PHASE === "prepare") {
    it("creates, isolates, restores and persists files and full version state through real routes", async () => {
      const a = await storage.createProject({ name: "quality-db-a", messages: [], generatedFiles: [] });
      const b = await storage.createProject({ name: "quality-db-b", messages: [], generatedFiles: [] });
      await storage.updateProject(a.id, {
        generatedCode: files[0].content,
        generatedFiles: files,
        dataModel: model,
        messages: [originalMessage],
      } as any);
      // updateProject does not accept plan updates; seed the actual project column directly.
      await db!.update(projects).set({ plan }).where(eq(projects.id, a.id));
      const created = await request(app).post(`/api/projects/${a.id}/versions`).send({ name: "before-change" });
      expect(created.status).toBe(201);
      expect(created.body.snapshot.generatedFiles).toEqual(files);
      const versionId = created.body.id;
      await storage.updateProject(a.id, {
        generatedCode: "changed",
        generatedFiles: [{ path: "App.tsx", content: "changed" }],
        dataModel: { entities: [], enableDatabase: false },
        messages: [],
      } as any);
      await db!.update(projects).set({ plan: { ...plan, summary: "Changed plan" } }).where(eq(projects.id, a.id));

      expect((await request(app).post(`/api/projects/${b.id}/versions/${versionId}/restore`)).status).toBe(404);
      expect((await request(app).delete(`/api/projects/${b.id}/versions/${versionId}`)).status).toBe(404);
      expect((await storage.getProject(a.id))?.generatedCode).toBe("changed");
      expect((await storage.getProject(b.id))?.generatedFiles).toEqual([]);

      const restored = await request(app).post(`/api/projects/${a.id}/versions/${versionId}/restore`);
      expect(restored.status).toBe(200);
      expect(restored.body).toMatchObject({
        generatedCode: files[0].content,
        generatedFiles: files,
        dataModel: model,
        messages: [originalMessage],
        plan,
      });
      const snapshot = await request(app).post(`/api/projects/${a.id}/snapshots`).send({ label: "original files" });
      expect(snapshot.status).toBe(201);
      expect(snapshot.body.fileDiff.added).toEqual(files);
      expect((await request(app).get(`/api/projects/${b.id}/snapshots/${snapshot.body.id}`)).status).toBe(404);
      expect((await request(app).post(`/api/projects/${b.id}/snapshots/${snapshot.body.id}/restore`)).status).toBe(404);
      await storage.updateProject(a.id, { generatedCode: "unsaved", generatedFiles: [{ path: "App.tsx", content: "unsaved" }] });
    });

    it("measures a bounded sequential synthetic project update/read workload", async () => {
      const project = (await storage.getProjects()).find(p => p.name === "quality-db-a")!;
      const start = performance.now();
      for (let i = 0; i < 24; i++) {
        await storage.updateProject(project.id, {
          generatedFiles: [{ path: "App.tsx", content: `synthetic-${i}` }],
          generatedCode: `synthetic-${i}`,
        });
        expect((await storage.getProject(project.id))?.generatedCode).toBe(`synthetic-${i}`);
      }
      writeFileSync(process.env.QUALITY_DB_RESULT_FILE!, `quality-db synthetic 24 update/read pairs: ${(performance.now() - start).toFixed(1)}ms\n`);
    });
  } else {
    it("reconnects after PostgreSQL restart and restores persisted version and snapshot", async () => {
      const project = (await storage.getProjects()).find(p => p.name === "quality-db-a")!;
      expect(project).toBeDefined();
      const versions = await request(app).get(`/api/projects/${project.id}/versions`);
      expect(versions.status).toBe(200);
      expect(versions.body).toHaveLength(1);
      const versionId = versions.body[0].id;
      const snapshots = await request(app).get(`/api/projects/${project.id}/snapshots`);
      expect(snapshots.status).toBe(200);
      expect(snapshots.body).toHaveLength(1);
      expect(snapshots.body[0].fileDiff.added).toEqual(files);
      const restoredSnapshot = await request(app).post(`/api/projects/${project.id}/snapshots/${snapshots.body[0].id}/restore`);
      expect(restoredSnapshot.status).toBe(200);
      expect(restoredSnapshot.body.restoredFiles).toEqual(files);
      expect((await storage.getProject(project.id))?.generatedFiles).toEqual(files);
      const restoredVersion = await request(app).post(`/api/projects/${project.id}/versions/${versionId}/restore`);
      expect(restoredVersion.status).toBe(200);
      expect(restoredVersion.body.plan).toEqual(plan);
      expect(restoredVersion.body.dataModel).toEqual(model);
      expect((await request(app).delete(`/api/projects/${project.id}/versions/${versionId}`)).status).toBe(200);
      expect((await request(app).get(`/api/projects/${project.id}/versions`)).body).toHaveLength(0);
    });
  }
});