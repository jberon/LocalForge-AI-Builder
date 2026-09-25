import { BaseService } from "../lib/base-service";
import { storage, type IStorage } from "../storage";
import { eventBus } from "../lib/event-bus";
import type { GeneratedFile, FileDiff, SnapshotTrigger, ProjectSnapshot, Project } from "@shared/schema";
import { isDeepStrictEqual } from "node:util";

const SINGLE_FILE_PATH = "App.tsx";

class SnapshotService extends BaseService {
  constructor() {
    super("SnapshotService");
    this.listenForEvents();
  }

  destroy(): void {
    this.log("SnapshotService destroyed");
  }

  private listenForEvents(): void {
    eventBus.on("generation:completed", async (payload) => {
      try {
        await this.captureSnapshot(payload.projectId, "generation", "Code generation completed");
      } catch (err) {
        this.logError("Failed to capture generation snapshot", { error: String(err) });
      }
    });

    eventBus.on("autofix:completed", async (payload) => {
      if (!payload.projectId || !payload.success) return;
      try {
        const label = `Autofix: ${payload.errorsFixed}/${payload.errorsFound} errors fixed`;
        await this.captureSnapshot(payload.projectId, "autofix", label);
      } catch (err) {
        this.logError("Failed to capture autofix snapshot", { error: String(err) });
      }
    });
  }

  private getProjectFiles(project: { generatedFiles?: GeneratedFile[] | null; generatedCode?: string | null }): GeneratedFile[] {
    const files = project.generatedFiles;
    if (files && files.length > 0) return files;

    if (project.generatedCode) {
      return [{ path: SINGLE_FILE_PATH, content: project.generatedCode }];
    }

    return [];
  }

  private checkpoint(project: Pick<Project, "messages" | "generatedCode" | "generatedFiles" | "dataModel" | "plan">): NonNullable<FileDiff["checkpoint"]> {
    return structuredClone({
      formatVersion: 1 as const,
      messages: project.messages,
      generatedCode: project.generatedCode,
      generatedFiles: project.generatedFiles,
      dataModel: project.dataModel,
      plan: project.plan,
    });
  }

  private async history(store: IStorage, projectId: string): Promise<ProjectSnapshot[]> {
    const snapshots: ProjectSnapshot[] = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const page = await store.getProjectSnapshots(projectId, pageSize, offset);
      snapshots.push(...page);
      if (page.length < pageSize) return snapshots;
    }
  }

  async captureSnapshot(
    projectId: string,
    trigger: SnapshotTrigger,
    label: string
  ): Promise<ProjectSnapshot | null> {
    return storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      if (!project) return null;

      const currentFiles = this.getProjectFiles(project);

      const allSnapshots = await this.history(store, projectId);
      const previousFiles = this.replaySnapshots(allSnapshots);
      const diff = this.computeDiff(previousFiles, currentFiles);

      const checkpoint = this.checkpoint(project);
      const latest = allSnapshots[0]?.fileDiff.checkpoint;
      if (latest && isDeepStrictEqual(this.checkpoint(latest), checkpoint)) {
        return null;
      }

      const snapshot = await store.createProjectSnapshot({
        projectId,
        label,
        trigger,
        fileDiff: { ...diff, checkpoint },
      });

      this.log("Snapshot created", {
        projectId,
        snapshotNumber: snapshot.snapshotNumber,
        trigger,
        added: diff.added.length,
        modified: diff.modified.length,
        deleted: diff.deleted.length,
      });

      return snapshot;
    });
  }

  computeDiff(
    previousFiles: GeneratedFile[],
    currentFiles: GeneratedFile[]
  ): FileDiff {
    const prevMap = new Map(previousFiles.map(f => [f.path, f.content]));
    const currMap = new Map(currentFiles.map(f => [f.path, f.content]));

    const added: FileDiff["added"] = [];
    const modified: FileDiff["modified"] = [];
    const deleted: FileDiff["deleted"] = [];

    for (const [path, content] of currMap) {
      const prev = prevMap.get(path);
      if (prev === undefined) {
        added.push({ path, content });
      } else if (prev !== content) {
        modified.push({ path, content, previousContent: prev });
      }
    }

    for (const [path, content] of prevMap) {
      if (!currMap.has(path)) {
        deleted.push({ path, previousContent: content });
      }
    }

    return { added, modified, deleted };
  }

  private replaySnapshots(snapshots: ProjectSnapshot[]): GeneratedFile[] {
    if (snapshots.length === 0) return [];

    const sorted = [...snapshots].sort((a, b) => a.snapshotNumber - b.snapshotNumber);
    const fileMap = new Map<string, GeneratedFile>();

    for (const snapshot of sorted) {
      const diff = snapshot.fileDiff;
      if (diff.checkpoint) {
        if (diff.checkpoint.formatVersion !== 1) throw new Error("Unsupported snapshot checkpoint format");
        fileMap.clear();
        for (const file of this.getProjectFiles(diff.checkpoint)) fileMap.set(file.path, structuredClone(file));
        continue;
      }
      for (const added of diff.added) {
        fileMap.set(added.path, { ...added });
      }
      for (const mod of diff.modified) {
        fileMap.set(mod.path, { ...fileMap.get(mod.path), path: mod.path, content: mod.content });
      }
      for (const del of diff.deleted) {
        fileMap.delete(del.path);
      }
    }

    return Array.from(fileMap.values());
  }

  async restoreSnapshot(
    projectId: string,
    snapshotId: string
  ): Promise<{ success: boolean; restoredFiles: GeneratedFile[] } | null> {
    return storage.withProjectTransaction(projectId, async store => {
      const targetSnapshot = await store.getProjectSnapshot(snapshotId);
      if (!targetSnapshot || targetSnapshot.projectId !== projectId) return null;

      const project = await store.getProject(projectId);
      if (!project) return null;

      const currentFiles = this.getProjectFiles(project);
      const allSnapshots = await this.history(store, projectId);
      if (!allSnapshots.some(s => s.id === snapshotId)) throw new Error("Snapshot is missing from project history");
      const checkpoint = targetSnapshot.fileDiff.checkpoint;
      if (checkpoint && checkpoint.formatVersion !== 1) throw new Error("Unsupported snapshot checkpoint format");
      const restoredFiles = checkpoint
        ? structuredClone(checkpoint.generatedFiles ?? [])
        : this.replaySnapshots(allSnapshots.filter(s => s.snapshotNumber <= targetSnapshot.snapshotNumber));

      const entryFile = restoredFiles.find(f => f.path === SINGLE_FILE_PATH) || restoredFiles[0];
      const updatePayload: Partial<Project> = checkpoint ? {
        messages: structuredClone(checkpoint.messages),
        generatedCode: checkpoint.generatedCode,
        generatedFiles: structuredClone(checkpoint.generatedFiles),
        dataModel: structuredClone(checkpoint.dataModel),
        plan: structuredClone(checkpoint.plan),
      } : {
        generatedFiles: restoredFiles,
        generatedCode: entryFile?.content ?? "",
      };
      // Save unsnapshotted work too: this checkpoint is the restore's undo target.
      await store.createProjectSnapshot({
        projectId,
        label: `Before restoring snapshot #${targetSnapshot.snapshotNumber}`,
        trigger: "restore",
        fileDiff: {
          ...this.computeDiff(this.replaySnapshots(allSnapshots), currentFiles),
          checkpoint: this.checkpoint(project),
        },
      });
      const updated = await store.updateProject(projectId, updatePayload);
      if (!updated) throw new Error("Project disappeared during snapshot restore");
      await store.createProjectSnapshot({
        projectId,
        label: `Restored to snapshot #${targetSnapshot.snapshotNumber}`,
        trigger: "restore",
        fileDiff: {
          ...this.computeDiff(currentFiles, this.getProjectFiles(updated)),
          checkpoint: this.checkpoint(updated),
        },
      });

      return { success: true, restoredFiles };
    });
  }

  async getTimeline(projectId: string, limit = 50, offset = 0): Promise<ProjectSnapshot[]> {
    return storage.getProjectSnapshots(projectId, limit, offset);
  }
}

export const snapshotService = new SnapshotService();
