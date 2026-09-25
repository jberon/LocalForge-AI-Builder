import { afterAll, describe, expect, it } from "vitest";
import { db } from "../../db";
import { DatabaseStorage } from "../../storage";

if (process.env.QUALITY_DB_ISOLATED !== "1" ||
    !process.env.DATABASE_URL?.includes("?host=/tmp/quality-db.") ||
    !["prepare", "verify"].includes(process.env.QUALITY_DB_PHASE ?? "")) {
  throw new Error("Refusing load qualification outside the disposable private-socket DB");
}

const storage = new DatabaseStorage();
const name = "quality-db-large-project-load";
const fileCount = 160;
const fileBytes = 2048;
const iterations = 40;
const versionCount = 8;
const budget = {
  setupMs: 15_000,
  soakMs: 60_000,
  readP95Ms: 1_000,
  updateP95Ms: 2_000,
  readMaxMs: 5_000,
  updateMaxMs: 5_000,
  rssMiB: 700,
};
const files = Array.from({ length: fileCount }, (_, i) => ({
  path: `src/components/Component${String(i).padStart(3, "0")}.tsx`,
  content: `// synthetic file ${i}\n${"x".repeat(fileBytes - 22 - String(i).length)}`,
}));
const percentile = (samples: number[], fraction: number) =>
  [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * fraction) - 1];
const elapsed = (start: number) => performance.now() - start;
const ms = (value: number) => Number(value.toFixed(1));

afterAll(async () => { await db!.$client.end(); });

describe("bounded large-project PostgreSQL load qualification", () => {
  if (process.env.QUALITY_DB_PHASE === "prepare") {
    it("persists 160 synthetic files and eight real history versions within setup budget", async () => {
      const start = performance.now();
      const project = await storage.createProject({
        name,
        messages: [],
        generatedFiles: files,
        generatedCode: "synthetic-initial",
      });
      expect(project.generatedFiles).toEqual(files);
      for (let i = 0; i < versionCount; i++) {
        const version = await storage.createVersion(project.id, `load-version-${i}`);
        expect(version?.snapshot.generatedFiles).toHaveLength(fileCount);
      }
      expect(await storage.getProjectVersions(project.id)).toHaveLength(versionCount);
      const duration = elapsed(start);
      console.log(`quality-db large setup: ${ms(duration)}ms; files=${fileCount}; contentBytes=${files.reduce((n, f) => n + Buffer.byteLength(f.content), 0)}; versions=${versionCount}; budget=${budget.setupMs}ms`);
      expect(duration).toBeLessThan(budget.setupMs);
    }, 25_000);

    it("runs a fixed 40-iteration sequential update/read/summary soak with latency and RSS budgets", async () => {
      const project = (await storage.getProjects()).find(p => p.name === name);
      expect(project).toBeDefined();
      const reads: number[] = [];
      const updates: number[] = [];
      let peakRss = process.memoryUsage().rss;
      const start = performance.now();
      for (let i = 0; i < iterations; i++) {
        const updatedAt = performance.now();
        const updated = await storage.updateProject(project!.id, {
          generatedCode: `synthetic-iteration-${i}`,
          generatedFiles: files,
        });
        expect(updated?.generatedFiles).toHaveLength(fileCount);
        updates.push(elapsed(updatedAt));

        const readAt = performance.now();
        const [read, summaries] = await Promise.all([
          storage.getProject(project!.id),
          storage.getProjectSummaries(),
        ]);
        expect(read?.generatedCode).toBe(`synthetic-iteration-${i}`);
        expect(read?.generatedFiles?.[fileCount - 1]).toEqual(files[fileCount - 1]);
        expect(summaries.find(p => p.id === project!.id)?.fileCount).toBe(fileCount);
        reads.push(elapsed(readAt));
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
      }
      const duration = elapsed(start);
      const readP95 = percentile(reads, 0.95);
      const updateP95 = percentile(updates, 0.95);
      const readMax = Math.max(...reads);
      const updateMax = Math.max(...updates);
      const rssMiB = peakRss / 1024 / 1024;
      console.log(`quality-db bounded soak: iterations=${iterations}; total=${ms(duration)}ms/${budget.soakMs}ms; update p95=${ms(updateP95)}ms/${budget.updateP95Ms}ms max=${ms(updateMax)}ms/${budget.updateMaxMs}ms; read+summary p95=${ms(readP95)}ms/${budget.readP95Ms}ms max=${ms(readMax)}ms/${budget.readMaxMs}ms; peak worker RSS=${ms(rssMiB)}MiB/${budget.rssMiB}MiB`);
      expect(duration).toBeLessThan(budget.soakMs);
      expect(readP95).toBeLessThan(budget.readP95Ms);
      expect(updateP95).toBeLessThan(budget.updateP95Ms);
      expect(readMax).toBeLessThan(budget.readMaxMs);
      expect(updateMax).toBeLessThan(budget.updateMaxMs);
      expect(rssMiB).toBeLessThan(budget.rssMiB);
    }, 75_000);
  } else {
    it("finds the final large project and versions after a database restart", async () => {
      const start = performance.now();
      const project = (await storage.getProjects()).find(p => p.name === name);
      expect(project?.generatedCode).toBe(`synthetic-iteration-${iterations - 1}`);
      expect(project?.generatedFiles).toEqual(files);
      const versions = await storage.getProjectVersions(project!.id);
      expect(versions).toHaveLength(versionCount);
      expect(versions[0].snapshot.generatedFiles).toEqual(files);
      console.log(`quality-db large restart verification: ${ms(elapsed(start))}ms; files=${project!.generatedFiles?.length}; versions=${versions.length}`);
    }, 25_000);
  }
});