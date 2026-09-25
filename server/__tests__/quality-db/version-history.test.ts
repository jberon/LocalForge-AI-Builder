import { afterAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as schema from "@shared/schema";
import { projects, projectVersions } from "@shared/schema";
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
const fullState = { generatedCode: files[0].content, generatedFiles: files, messages: [originalMessage], plan, dataModel: model };
const changedState = {
  generatedCode: "unsaved code distinct from entry file",
  generatedFiles: [{ path: "App.tsx", content: "unsaved file" }],
  messages: [{ ...originalMessage, id: "unsaved", content: "Unsaved context" }],
  plan: { ...plan, summary: "Unsaved plan" },
  dataModel: { entities: [], enableDatabase: false },
};
const checkpointState = (project: any) => Object.fromEntries(
  ["generatedCode", "generatedFiles", "messages", "plan", "dataModel"].map(key => [key, project[key]]),
);

// SQL triggers exercise actual transaction rollback, not mocked storage errors.
async function withFailure(table: "project_snapshots" | "projects", operation: "INSERT" | "UPDATE", work: () => Promise<void>, postRestoreOnly = false) {
  await db!.$client.query(`
    CREATE FUNCTION quality_fail_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      ${postRestoreOnly ? "IF NEW.label NOT LIKE 'Restored to snapshot #%' THEN RETURN NEW; END IF;" : ""}
      RAISE EXCEPTION 'quality injected write failure';
    END $$;
    CREATE TRIGGER quality_fail_write AFTER ${operation} ON ${table}
    FOR EACH ROW EXECUTE FUNCTION quality_fail_write();
  `);
  try {
    await work();
  } finally {
    await db!.$client.query(`DROP TRIGGER quality_fail_write ON ${table}; DROP FUNCTION quality_fail_write();`);
  }
}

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
      expect(snapshot.body.fileDiff.checkpoint).toEqual({ formatVersion: 1, ...fullState });
      expect(snapshot.body).toMatchObject({ label: "original files", trigger: "manual_edit", snapshotNumber: 1 });
      writeFileSync(`${process.env.QUALITY_DB_RESULT_FILE}.snapshot`, JSON.stringify(snapshot.body));
      expect((await request(app).get(`/api/projects/${b.id}/snapshots/${snapshot.body.id}`)).status).toBe(404);
      expect((await request(app).post(`/api/projects/${b.id}/snapshots/${snapshot.body.id}/restore`)).status).toBe(404);
      await storage.updateProject(a.id, changedState as any);
    });

    it("rolls back snapshot insertion and project update failures without partial history or state", async () => {
      const project = await storage.createProject({ name: "rollback", messages: [], generatedFiles: [] });
      await storage.updateProject(project.id, fullState as any);
      const target = await request(app).post(`/api/projects/${project.id}/snapshots`).send({ label: "target" });
      expect(target.status).toBe(201);
      await storage.updateProject(project.id, changedState as any);
      const before = await storage.getProject(project.id);
      const history = await storage.getProjectSnapshots(project.id);
      for (const [table, operation] of [["project_snapshots", "INSERT"], ["projects", "UPDATE"]] as const) {
        await withFailure(table, operation, async () => {
          const result = await request(app).post(`/api/projects/${project.id}/snapshots/${target.body.id}/restore`);
          expect(result.status).toBe(500);
          expect(result.body.error).toBeTruthy();
          expect(await storage.getProject(project.id)).toEqual(before);
          expect(await storage.getProjectSnapshots(project.id)).toEqual(history);
        });
      }
      // Fail the second checkpoint after the first insert AND project update have
      // executed: both earlier writes must disappear when the transaction aborts.
      await withFailure("project_snapshots", "INSERT", async () => {
        const result = await request(app).post(`/api/projects/${project.id}/snapshots/${target.body.id}/restore`);
        expect(result.status).toBe(500);
        expect(result.body.error).toBeTruthy();
        expect(await storage.getProject(project.id)).toEqual(before);
        expect(await storage.getProjectSnapshots(project.id)).toEqual(history);
      }, true);
      await withFailure("project_snapshots", "INSERT", async () => {
        const result = await request(app).post(`/api/projects/${project.id}/snapshots`).send({ label: "failed capture" });
        expect(result.status).toBeGreaterThanOrEqual(400);
        expect(result.body.error).toBeTruthy();
        expect(await storage.getProject(project.id)).toEqual(before);
        expect(await storage.getProjectSnapshots(project.id)).toEqual(history);
      });
      expect((await request(app).post(`/api/projects/${project.id}/snapshots/${target.body.id}/restore`)).status).toBe(200);
      expect(checkpointState(await storage.getProject(project.id))).toEqual(fullState);
    });

    it("serializes separate-connection version writers and preserves legacy duplicate numbers and IDs", async () => {
      const project = await storage.createProject({ name: "concurrent-versions", messages: [], generatedFiles: [] });
      const legacy = [0, 1].map(i => ({
        id: randomUUID(), projectId: project.id, version: 7, name: `legacy-${i}`,
        snapshot: { messages: [] }, createdAt: 100 + i, isAutoSave: "false",
      }));
      await db!.insert(projectVersions).values(legacy);
      const pools = [0, 1, 2].map(() => new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 }));
      try {
        const pids = await Promise.all(pools.map(pool => pool.query("select pg_backend_pid() as pid")));
        expect(new Set(pids.map(result => result.rows[0].pid)).size).toBe(3);
        const writers = pools.map(pool => new DatabaseStorage(drizzle(pool, { schema })));
        const versions = await Promise.all(Array.from({ length: 18 }, (_, i) => writers[i % writers.length].createVersion(project.id, `writer-${i}`)));
        expect(versions.map(v => v!.version).sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 8));
        const persisted = await storage.getProjectVersions(project.id);
        expect(persisted).toHaveLength(20);
        for (const old of legacy) expect(persisted.find(v => v.id === old.id)).toMatchObject({ ...old, isAutoSave: false });
      } finally {
        await Promise.all(pools.map(pool => pool.end()));
      }
    });

    it("serializes concurrent capture and restore with complete checkpoints and recoverable unsaved context", async () => {
      const project = await storage.createProject({ name: "capture-restore-race", messages: [], generatedFiles: [] });
      await storage.updateProject(project.id, fullState as any);
      const target = await request(app).post(`/api/projects/${project.id}/snapshots`).send({ label: "race target" });
      expect(target.status).toBe(201);
      await storage.updateProject(project.id, changedState as any);
      const results = await Promise.all([
        request(app).post(`/api/projects/${project.id}/snapshots`).send({ label: "racing capture" }),
        request(app).post(`/api/projects/${project.id}/snapshots/${target.body.id}/restore`),
        request(app).post(`/api/projects/${project.id}/snapshots`).send({ label: "racing capture 2" }),
      ]);
      expect(results[1].status).toBe(200);
      for (const index of [0, 2]) expect([201, 400]).toContain(results[index].status);
      expect(checkpointState(await storage.getProject(project.id))).toEqual(fullState);
      const history = await storage.getProjectSnapshots(project.id);
      expect(new Set(history.map(s => s.snapshotNumber)).size).toBe(history.length);
      expect(history.map(s => s.snapshotNumber).sort((a, b) => a - b)).toEqual(Array.from({ length: history.length }, (_, i) => i + 1));
      for (const item of history) {
        expect([fullState, changedState]).toContainEqual(checkpointState(item.fileDiff.checkpoint));
      }
      const unsaved = history.find(item => item.fileDiff.checkpoint?.generatedCode === changedState.generatedCode);
      expect(unsaved).toBeDefined();
      expect((await request(app).post(`/api/projects/${project.id}/snapshots/${unsaved!.id}/restore`)).status).toBe(200);
      expect(checkpointState(await storage.getProject(project.id))).toEqual(changedState);
    });

    it("restores a legacy diff-only snapshot without reverting current messages, plan or model", async () => {
      const project = await storage.createProject({ name: "legacy-snapshot", messages: [], generatedFiles: [] });
      const legacy = await storage.createProjectSnapshot({
        projectId: project.id, label: "legacy", trigger: "manual_edit",
        fileDiff: { added: files, modified: [], deleted: [] },
      });
      await storage.updateProject(project.id, changedState as any);
      expect((await request(app).post(`/api/projects/${project.id}/snapshots/${legacy.id}/restore`)).status).toBe(200);
      expect(checkpointState(await storage.getProject(project.id))).toEqual({
        ...changedState, generatedFiles: files, generatedCode: files[0].content,
      });
      expect((await storage.getProjectSnapshot(legacy.id))!.fileDiff).toEqual(legacy.fileDiff);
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
      expect(snapshots.body[0]).toEqual(JSON.parse(readFileSync(`${process.env.QUALITY_DB_RESULT_FILE}.snapshot`, "utf8")));
      expect(snapshots.body[0].fileDiff.added).toEqual(files);
      expect(snapshots.body[0].fileDiff.checkpoint).toEqual({ formatVersion: 1, ...fullState });
      const restoredSnapshot = await request(app).post(`/api/projects/${project.id}/snapshots/${snapshots.body[0].id}/restore`);
      expect(restoredSnapshot.status).toBe(200);
      expect(restoredSnapshot.body.restoredFiles).toEqual(files);
      expect(checkpointState(await storage.getProject(project.id))).toEqual(fullState);
      const restoredVersion = await request(app).post(`/api/projects/${project.id}/versions/${versionId}/restore`);
      expect(restoredVersion.status).toBe(200);
      expect(restoredVersion.body.plan).toEqual(plan);
      expect(restoredVersion.body.dataModel).toEqual(model);
      expect((await request(app).delete(`/api/projects/${project.id}/versions/${versionId}`)).status).toBe(200);
      expect((await request(app).get(`/api/projects/${project.id}/versions`)).body).toHaveLength(0);
    });
  }
});