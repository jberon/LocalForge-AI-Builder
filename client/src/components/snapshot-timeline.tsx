import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { ProjectSnapshot } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { Clock, RotateCcw, ChevronDown, ChevronRight, Plus, Minus, Pencil, GitBranch, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface SnapshotTimelineProps {
  projectId: string;
  onRestore?: () => void;
}

const triggerLabels: Record<string, { label: string; color: string }> = {
  generation: { label: "Generated", color: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  patch: { label: "Patched", color: "bg-purple-500/10 text-purple-600 dark:text-purple-400" },
  autofix: { label: "Autofix", color: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
  manual_edit: { label: "Edited", color: "bg-green-500/10 text-green-600 dark:text-green-400" },
  restore: { label: "Restored", color: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" },
};

function DiffSummary({ fileDiff }: { fileDiff: ProjectSnapshot["fileDiff"] }) {
  const added = fileDiff.added?.length ?? 0;
  const modified = fileDiff.modified?.length ?? 0;
  const deleted = fileDiff.deleted?.length ?? 0;

  return (
    <div className="flex items-center gap-2 text-xs">
      {added > 0 && (
        <span className="flex items-center gap-0.5 text-green-600 dark:text-green-400">
          <Plus className="h-3 w-3" /> {added}
        </span>
      )}
      {modified > 0 && (
        <span className="flex items-center gap-0.5 text-yellow-600 dark:text-yellow-400">
          <Pencil className="h-3 w-3" /> {modified}
        </span>
      )}
      {deleted > 0 && (
        <span className="flex items-center gap-0.5 text-red-600 dark:text-red-400">
          <Minus className="h-3 w-3" /> {deleted}
        </span>
      )}
    </div>
  );
}

function InlineDiff({ previousContent, currentContent }: { previousContent: string; currentContent: string }) {
  const prevLines = previousContent.split("\n");
  const currLines = currentContent.split("\n");
  const maxLines = 30;

  const diffLines: Array<{ type: "removed" | "added" | "unchanged"; text: string }> = [];
  const maxLen = Math.max(prevLines.length, currLines.length);

  for (let i = 0; i < Math.min(maxLen, maxLines); i++) {
    const prev = i < prevLines.length ? prevLines[i] : undefined;
    const curr = i < currLines.length ? currLines[i] : undefined;

    if (prev === curr) {
      diffLines.push({ type: "unchanged", text: curr || "" });
    } else {
      if (prev !== undefined) {
        diffLines.push({ type: "removed", text: prev });
      }
      if (curr !== undefined) {
        diffLines.push({ type: "added", text: curr });
      }
    }
  }

  if (maxLen > maxLines) {
    diffLines.push({ type: "unchanged", text: `... (${maxLen - maxLines} more lines)` });
  }

  return (
    <pre className="text-[10px] font-mono rounded p-2 overflow-x-auto max-h-48 whitespace-pre bg-muted/30">
      {diffLines.map((line, i) => (
        <div
          key={i}
          className={
            line.type === "removed" ? "bg-red-500/10 text-red-700 dark:text-red-300" :
            line.type === "added" ? "bg-green-500/10 text-green-700 dark:text-green-300" :
            "text-muted-foreground"
          }
        >
          <span className="select-none opacity-50 inline-block w-4 text-right mr-2">
            {line.type === "removed" ? "-" : line.type === "added" ? "+" : " "}
          </span>
          {line.text}
        </div>
      ))}
    </pre>
  );
}

function DiffDetails({ fileDiff }: { fileDiff: ProjectSnapshot["fileDiff"] }) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const allFiles = [
    ...(fileDiff.added || []).map(f => ({ ...f, type: "added" as const })),
    ...(fileDiff.modified || []).map(f => ({ ...f, type: "modified" as const })),
    ...(fileDiff.deleted || []).map(f => ({ ...f, type: "deleted" as const })),
  ];

  if (allFiles.length === 0) return null;

  return (
    <div className="mt-2 space-y-1">
      {allFiles.map((file) => (
        <Collapsible
          key={`${file.type}-${file.path}`}
          open={expandedFile === `${file.type}-${file.path}`}
          onOpenChange={(open) => setExpandedFile(open ? `${file.type}-${file.path}` : null)}
        >
          <CollapsibleTrigger className="flex items-center gap-2 w-full text-xs py-1 px-2 rounded hover:bg-muted/50 transition-colors" data-testid={`trigger-diff-${file.path}`}>
            {expandedFile === `${file.type}-${file.path}` ? (
              <ChevronDown className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0" />
            )}
            <span className={`shrink-0 ${
              file.type === "added" ? "text-green-600 dark:text-green-400" :
              file.type === "deleted" ? "text-red-600 dark:text-red-400" :
              "text-yellow-600 dark:text-yellow-400"
            }`}>
              {file.type === "added" ? "+" : file.type === "deleted" ? "-" : "~"}
            </span>
            <span className="truncate font-mono">{file.path}</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="ml-7 mt-1 mb-2">
              {file.type === "modified" && "previousContent" in file ? (
                <InlineDiff previousContent={file.previousContent} currentContent={file.content} />
              ) : file.type === "added" ? (
                <pre className="text-[10px] font-mono bg-green-500/5 rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap break-all">
                  {file.content.slice(0, 500)}
                  {file.content.length > 500 && "\n... (truncated)"}
                </pre>
              ) : file.type === "deleted" && "previousContent" in file ? (
                <pre className="text-[10px] font-mono bg-red-500/5 rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap break-all text-red-700 dark:text-red-300">
                  {file.previousContent.slice(0, 500)}
                  {file.previousContent.length > 500 && "\n... (truncated)"}
                </pre>
              ) : (
                <p className="text-[10px] text-muted-foreground italic">File was removed</p>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}

export function SnapshotTimeline({ projectId, onRestore }: SnapshotTimelineProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<ProjectSnapshot | null>(null);
  const [expandedSnapshot, setExpandedSnapshot] = useState<string | null>(null);
  const { toast } = useToast();

  const { data: snapshots = [], isLoading } = useQuery<ProjectSnapshot[]>({
    queryKey: ["/api/projects", projectId, "snapshots"],
    enabled: isOpen,
  });

  const restoreMutation = useMutation({
    mutationFn: async (snapshotId: string) => {
      return apiRequest("POST", `/api/projects/${projectId}/snapshots/${snapshotId}/restore`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "snapshots"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setRestoreConfirm(null);
      onRestore?.();
      toast({
        title: "Snapshot restored",
        description: "Your project has been restored to the selected snapshot.",
      });
    },
    onError: () => {
      toast({
        title: "Failed to restore",
        description: "There was an error restoring the snapshot.",
        variant: "destructive",
      });
    },
  });

  return (
    <>
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="toggle-elevate"
            data-testid="button-snapshot-timeline"
          >
            <GitBranch className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent className="w-[420px] sm:w-[560px]">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <GitBranch className="h-5 w-5" />
              Project History
            </SheetTitle>
            <SheetDescription>
              Automatic snapshots of every change. Click any snapshot to see what changed, or restore to roll back.
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="mt-6 h-[calc(100vh-180px)]">
            <div className="space-y-1 pr-4">
              {isLoading ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground" data-testid="loading-snapshots">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  Loading history...
                </div>
              ) : snapshots.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground" data-testid="empty-snapshots">
                  <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>No snapshots yet</p>
                  <p className="text-sm mt-1">Snapshots are created automatically when you make changes.</p>
                </div>
              ) : (
                snapshots.map((snapshot, index) => {
                  const trigger = triggerLabels[snapshot.trigger] || triggerLabels.manual_edit;
                  const isExpanded = expandedSnapshot === snapshot.id;
                  return (
                    <div key={snapshot.id} className="relative" data-testid={`snapshot-item-${snapshot.id}`}>
                      {index < snapshots.length - 1 && (
                        <div className="absolute left-[15px] top-10 bottom-0 w-px bg-border" />
                      )}
                      <div className="flex gap-3">
                        <div className="relative z-10 mt-1.5">
                          <div className={`w-[10px] h-[10px] rounded-full border-2 border-background ${
                            snapshot.trigger === "generation" ? "bg-blue-500" :
                            snapshot.trigger === "autofix" ? "bg-orange-500" :
                            snapshot.trigger === "restore" ? "bg-yellow-500" :
                            snapshot.trigger === "patch" ? "bg-purple-500" :
                            "bg-green-500"
                          }`} />
                        </div>
                        <div className="flex-1 pb-4">
                          <div
                            className="p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors cursor-pointer"
                            onClick={() => setExpandedSnapshot(isExpanded ? null : snapshot.id)}
                            data-testid={`snapshot-expand-${snapshot.id}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm truncate">{snapshot.label}</span>
                                  <Badge variant="secondary" className={`text-[10px] px-1.5 py-0 ${trigger.color}`}>
                                    {trigger.label}
                                  </Badge>
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                    #{snapshot.snapshotNumber}
                                  </Badge>
                                </div>
                                <div className="flex items-center gap-3 mt-1.5">
                                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <Clock className="h-3 w-3" />
                                    {formatDistanceToNow(snapshot.createdAt, { addSuffix: true })}
                                  </span>
                                  <DiffSummary fileDiff={snapshot.fileDiff} />
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={(e) => { e.stopPropagation(); setRestoreConfirm(snapshot); }}
                                  data-testid={`button-restore-snapshot-${snapshot.id}`}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                            {isExpanded && <DiffDetails fileDiff={snapshot.fileDiff} />}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <Dialog open={!!restoreConfirm} onOpenChange={() => setRestoreConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore Snapshot?</DialogTitle>
            <DialogDescription>
              This will restore snapshot #{restoreConfirm?.snapshotNumber} ({restoreConfirm?.label}).{" "}
              {restoreConfirm?.fileDiff.checkpoint
                ? "Files, generated code, messages, plan, and data model will be replaced with the saved checkpoint."
                : "This older snapshot restores file contents and generated code only. Your current messages, plan, and data model will be kept."}{" "}
              Your current state will be saved before restoring so you can undo this action.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestoreConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => restoreConfirm && restoreMutation.mutate(restoreConfirm.id)}
              disabled={restoreMutation.isPending}
              data-testid="button-confirm-restore-snapshot"
            >
              {restoreMutation.isPending ? "Restoring..." : "Restore"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
