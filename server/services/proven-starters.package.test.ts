// @vitest-environment node
import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { assembleProvenStarter } from "./proven-starters.service";

describe("exportable first-party packages", () => {
  it.each(["internal-records", "project-tracker", "workflow-dashboard"])("%s builds from disposable files with installed pinned dependencies", id => {
    const temp = mkdtempSync(path.join(tmpdir(), "localforge-starter-package-"));
    try {
      const assembled = assembleProvenStarter(id, "8b4f2ce1-bbdc-46fc-a6c2-e753df2e6221");
      for (const file of assembled.files) {
        const destination = path.join(temp, file.path);
        mkdirSync(path.dirname(destination), { recursive: true });
        writeFileSync(destination, file.content);
      }
      const installed = path.resolve("node_modules");
      symlinkSync(installed, path.join(temp, "node_modules"), "dir");
      const pin = JSON.parse(assembled.files.find(file => file.path === "package.json")!.content);
      expect(pin.dependencies.react).toBe(JSON.parse(readFileSync(path.join(installed, "react/package.json"), "utf8")).version);
      expect(pin.dependencies["react-dom"]).toBe(JSON.parse(readFileSync(path.join(installed, "react-dom/package.json"), "utf8")).version);
      expect(pin.devDependencies.vite).toBe(JSON.parse(readFileSync(path.join(installed, "vite/package.json"), "utf8")).version);
      const run = spawnSync(process.execPath, [path.join(installed, "vite/bin/vite.js"), "build"], {
        cwd: temp, encoding: "utf8", timeout: 30000,
        env: { PATH: process.env.PATH || "", HOME: temp, NODE_ENV: "production", CI: "true" },
      });
      expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
      expect(readFileSync(path.join(temp, "dist/index.html"), "utf8")).toContain("/assets/");
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }, 45000);
});