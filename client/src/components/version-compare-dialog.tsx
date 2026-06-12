import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { GitCompare, FileCode, ChevronDown, ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { ProjectVersion } from "@shared/schema";

interface VersionCompareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versions: ProjectVersion[];
  initialVersionId?: string;
}

interface DiffLine {
  type: "add" | "remove" | "context";
  oldNum: number | null;
  newNum: number | null;
  content: string;
}

function filesOf(version: ProjectVersion): Array<{ path: string; content: string }> {
  const files = version.snapshot.generatedFiles;
  if (files && files.length > 0) {
    return files.map((f) => ({ path: f.path, content: f.content }));
  }
  if (version.snapshot.generatedCode) {
    return [{ path: "App.tsx", content: version.snapshot.generatedCode }];
  }
  return [];
}

function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const result: DiffLine[] = [];

  let oldIdx = 0;
  let newIdx = 0;

  const oldSet = new Set(oldLines);
  const newSet = new Set(newLines);

  while (oldIdx < oldLines.length || newIdx < newLines.length) {
    const oldLine = oldIdx < oldLines.length ? oldLines[oldIdx] : undefined;
    const newLine = newIdx < newLines.length ? newLines[newIdx] : undefined;

    if (oldLine !== undefined && newLine !== undefined && oldLine === newLine) {
      result.push({ type: "context", oldNum: oldIdx + 1, newNum: newIdx + 1, content: oldLine });
      oldIdx++;
      newIdx++;
    } else if (oldLine !== undefined && !newSet.has(oldLine)) {
      result.push({ type: "remove", oldNum: oldIdx + 1, newNum: null, content: oldLine });
      oldIdx++;
    } else if (newLine !== undefined && !oldSet.has(newLine)) {
      result.push({ type: "add", oldNum: null, newNum: newIdx + 1, content: newLine });
      newIdx++;
    } else if (oldLine !== undefined && newLine !== undefined) {
      result.push({ type: "remove", oldNum: oldIdx + 1, newNum: null, content: oldLine });
      result.push({ type: "add", oldNum: null, newNum: newIdx + 1, content: newLine });
      oldIdx++;
      newIdx++;
    } else if (oldLine !== undefined) {
      result.push({ type: "remove", oldNum: oldIdx + 1, newNum: null, content: oldLine });
      oldIdx++;
    } else if (newLine !== undefined) {
      result.push({ type: "add", oldNum: null, newNum: newIdx + 1, content: newLine });
      newIdx++;
    } else {
      break;
    }
  }

  return result;
}

interface FileDiff {
  path: string;
  status: "added" | "removed" | "modified" | "unchanged";
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
}

function computeFileDiffs(
  filesA: Array<{ path: string; content: string }>,
  filesB: Array<{ path: string; content: string }>
): FileDiff[] {
  const mapA = new Map(filesA.map((f) => [f.path, f.content]));
  const mapB = new Map(filesB.map((f) => [f.path, f.content]));
  const allPaths = new Set([...mapA.keys(), ...mapB.keys()]);
  const diffs: FileDiff[] = [];

  for (const path of Array.from(allPaths).sort()) {
    const contentA = mapA.get(path);
    const contentB = mapB.get(path);

    if (contentA === undefined && contentB !== undefined) {
      const lines = contentB.split("\n").map((line, i): DiffLine => ({
        type: "add", oldNum: null, newNum: i + 1, content: line,
      }));
      diffs.push({ path, status: "added", lines, addedCount: lines.length, removedCount: 0 });
    } else if (contentA !== undefined && contentB === undefined) {
      const lines = contentA.split("\n").map((line, i): DiffLine => ({
        type: "remove", oldNum: i + 1, newNum: null, content: line,
      }));
      diffs.push({ path, status: "removed", lines, addedCount: 0, removedCount: lines.length });
    } else if (contentA !== undefined && contentB !== undefined) {
      if (contentA === contentB) {
        diffs.push({ path, status: "unchanged", lines: [], addedCount: 0, removedCount: 0 });
      } else {
        const lines = computeLineDiff(contentA, contentB);
        const addedCount = lines.filter((l) => l.type === "add").length;
        const removedCount = lines.filter((l) => l.type === "remove").length;
        diffs.push({ path, status: "modified", lines, addedCount, removedCount });
      }
    }
  }

  return diffs.filter((d) => d.status !== "unchanged");
}

function FileDiffViewer({ diff }: { diff: FileDiff }) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="rounded-md border overflow-hidden" data-testid={`diff-file-${diff.path.replace(/[\/\.]/g, "-")}`}>
      <button
        className="w-full flex items-center gap-2 px-3 py-2 bg-muted/50 border-b text-left"
        onClick={() => setExpanded(!expanded)}
        data-testid={`button-toggle-file-diff-${diff.path.replace(/[\/\.]/g, "-")}`}
      >
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        )}
        <FileCode className="w-4 h-4 text-muted-foreground shrink-0" />
        <span className="text-sm font-mono truncate flex-1">{diff.path}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {diff.status === "added" && (
            <Badge variant="secondary" className="text-green-600 dark:text-green-400 text-xs">new</Badge>
          )}
          {diff.status === "removed" && (
            <Badge variant="secondary" className="text-red-600 dark:text-red-400 text-xs">deleted</Badge>
          )}
          {diff.addedCount > 0 && (
            <span className="text-xs text-green-600 dark:text-green-400 font-mono">+{diff.addedCount}</span>
          )}
          {diff.removedCount > 0 && (
            <span className="text-xs text-red-600 dark:text-red-400 font-mono">-{diff.removedCount}</span>
          )}
        </div>
      </button>
      {expanded && diff.lines.length > 0 && (
        <ScrollArea className="max-h-80">
          <div className="text-xs font-mono leading-5">
            {diff.lines.map((line, i) => {
              let rowBg = "";
              let textClass = "text-muted-foreground";
              let indicator = " ";
              if (line.type === "add") {
                rowBg = "bg-green-500/10";
                textClass = "text-green-600 dark:text-green-400";
                indicator = "+";
              } else if (line.type === "remove") {
                rowBg = "bg-red-500/10";
                textClass = "text-red-600 dark:text-red-400";
                indicator = "-";
              }
              return (
                <div key={i} className={`flex ${rowBg}`} data-testid={`diff-line-${diff.path.replace(/[\/\.]/g, "-")}-${i}`}>
                  <span className="w-10 shrink-0 text-right pr-1 text-muted-foreground/60 select-none">
                    {line.oldNum ?? ""}
                  </span>
                  <span className="w-10 shrink-0 text-right pr-1 text-muted-foreground/60 select-none">
                    {line.newNum ?? ""}
                  </span>
                  <span className={`w-5 shrink-0 text-center select-none ${textClass}`}>
                    {indicator}
                  </span>
                  <span className={`flex-1 pr-3 whitespace-pre ${textClass}`}>
                    {line.content || "\u00A0"}
                  </span>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

export function VersionCompareDialog({
  open,
  onOpenChange,
  versions,
  initialVersionId,
}: VersionCompareDialogProps) {
  const [versionAId, setVersionAId] = useState<string>("");
  const [versionBId, setVersionBId] = useState<string>("");

  useEffect(() => {
    if (open && initialVersionId) {
      setVersionAId(initialVersionId);
      const otherVersion = versions.find((v) => v.id !== initialVersionId);
      setVersionBId(otherVersion?.id ?? "");
    }
  }, [open, initialVersionId, versions]);

  const versionA = versions.find((v) => v.id === versionAId);
  const versionB = versions.find((v) => v.id === versionBId);

  const fileDiffs = useMemo(() => {
    if (!versionA || !versionB) return [];
    return computeFileDiffs(filesOf(versionA), filesOf(versionB));
  }, [versionA, versionB]);

  const totalAdded = fileDiffs.reduce((s, d) => s + d.addedCount, 0);
  const totalRemoved = fileDiffs.reduce((s, d) => s + d.removedCount, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col" data-testid="dialog-version-compare">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitCompare className="w-5 h-5" />
            Compare Versions
          </DialogTitle>
          <DialogDescription className="sr-only">Side-by-side comparison of two project versions showing code differences</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground mb-1 block">Version A (base)</label>
            <Select value={versionAId} onValueChange={setVersionAId}>
              <SelectTrigger data-testid="select-version-a">
                <SelectValue placeholder="Select version A" />
              </SelectTrigger>
              <SelectContent>
                {versions.map((v) => (
                  <SelectItem key={v.id} value={v.id} data-testid={`option-version-a-${v.id}`}>
                    {v.name} ({formatDistanceToNow(v.createdAt, { addSuffix: true })})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground mb-1 block">Version B (compare)</label>
            <Select value={versionBId} onValueChange={setVersionBId}>
              <SelectTrigger data-testid="select-version-b">
                <SelectValue placeholder="Select version B" />
              </SelectTrigger>
              <SelectContent>
                {versions.map((v) => (
                  <SelectItem key={v.id} value={v.id} data-testid={`option-version-b-${v.id}`}>
                    {v.name} ({formatDistanceToNow(v.createdAt, { addSuffix: true })})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {versionA && versionB && (
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" data-testid="badge-files-changed">
              {fileDiffs.length} {fileDiffs.length === 1 ? "file" : "files"} changed
            </Badge>
            {totalAdded > 0 && (
              <Badge variant="secondary" className="text-green-600 dark:text-green-400" data-testid="badge-lines-added">
                +{totalAdded}
              </Badge>
            )}
            {totalRemoved > 0 && (
              <Badge variant="secondary" className="text-red-600 dark:text-red-400" data-testid="badge-lines-removed">
                -{totalRemoved}
              </Badge>
            )}
          </div>
        )}

        <ScrollArea className="flex-1 min-h-0">
          {!versionA || !versionB ? (
            <div className="flex flex-col items-center justify-center py-12 text-center" data-testid="text-select-versions">
              <GitCompare className="w-8 h-8 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">Select two versions to compare</p>
            </div>
          ) : fileDiffs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center" data-testid="text-no-differences">
              <p className="text-sm text-muted-foreground">No differences found between these versions</p>
            </div>
          ) : (
            <div className="space-y-3 pr-3" data-testid="section-file-diffs">
              {fileDiffs.map((diff) => (
                <FileDiffViewer key={diff.path} diff={diff} />
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
