import { afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import templateRouter from "./templates";
import { storage } from "../storage";
import projectsRouter from "./projects";
import { assembleProvenStarter } from "../services/proven-starters.service";

const app = express().use(express.json()).use("/api", templateRouter).use("/api/projects", projectsRouter);
afterEach(() => vi.restoreAllMocks());

describe("proven starter gallery and project creation", () => {
  it("lists first-party releases, assembles without writing and rejects unknown or malformed choices", async () => {
    const list = await request(app).get("/api/proven-starters");
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(3);
    expect(list.body.every((starter: { version: string; provenance: string }) =>
      starter.version === "1.0.0" && starter.provenance === "localforge-first-party")).toBe(true);
    expect((await request(app).get("/api/proven-starters/unknown")).status).toBe(404);
    expect((await request(app).post("/api/proven-starters/unknown/use").send({ name: "no" })).status).toBe(404);
    expect((await request(app).post("/api/proven-starters/internal-records/use").send({ name: "" })).status).toBe(400);
    expect((await request(app).post("/api/proven-starters/internal-records/assemble").send({ instanceId: "bad" })).status).toBe(400);
    const assembled = await request(app).post("/api/proven-starters/internal-records/assemble")
      .send({ instanceId: "46e0e234-58d3-4b27-97ec-3dfbc1ed384e" });
    expect(assembled.status).toBe(200);
    expect(assembled.body.files.map((file: { path: string }) => file.path))
      .toEqual(["src/App.jsx", "src/main.jsx", "index.html", "package.json", "localforge-starter.json"]);
  });

  it("creates a project from assembled files without changing saved user templates", async () => {
    const create = vi.spyOn(storage, "createProject").mockResolvedValue({
      id: "fixture", name: "Records", messages: [], createdAt: 1, updatedAt: 1,
    });
    const update = vi.spyOn(storage, "updateProject").mockImplementation(async (_id, changes) => ({
      id: "fixture", name: "Records", messages: [], createdAt: 1, updatedAt: 1, ...changes,
    }));
    const response = await request(app).post("/api/proven-starters/internal-records/use").send({ name: "Records" });
    expect(response.status).toBe(201);
    expect(response.body.generatedFiles).toHaveLength(5);
    expect(response.body.generatedCode).toContain("function App()");
    expect(create).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
    expect(response.body.generatedFiles.find((file: { path: string }) => file.path === "localforge-starter.json")).toBeTruthy();
  });

  it("legacy duplicate route starts a separate empty starter store and preserves source", async () => {
    const original = assembleProvenStarter("internal-records", "46e0e234-58d3-4b27-97ec-3dfbc1ed384e");
    const source = {
      id: "source", name: "Records", messages: [], description: "Private", createdAt: 1, updatedAt: 1,
      generatedCode: original.code, generatedFiles: original.files,
    };
    const copied = { ...source, id: "duplicate", name: "Records (copy)" };
    const get = vi.spyOn(storage, "getProject").mockImplementation(async id =>
      id === "source" ? source : id === "duplicate" ? copied : undefined);
    vi.spyOn(storage, "createProject").mockResolvedValue(copied);
    const update = vi.spyOn(storage, "updateProject").mockResolvedValue(copied);
    const response = await request(app).post("/api/projects/source/duplicate").send({});
    expect(response.status).toBe(200);
    expect(get).toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
    const changed = update.mock.calls[0][1].generatedCode!;
    expect(changed).not.toBe(original.code);
    expect(changed).not.toContain("46e0e234-58d3-4b27-97ec-3dfbc1ed384e");
    expect(source.generatedCode).toBe(original.code);
  });
});