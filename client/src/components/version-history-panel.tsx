import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  GitBranch,
  Save,
  RotateCcw,
  GitCompare,
  Clock,
  FileCode,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Loader2,
  Archive,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { ProjectVersion } from "@shared/schema";
import { VersionCompareDialog } from "./version-compare-dialog";

interface LegacyVersion {
  id: string;
  name: string;
  description?: string;
  timestamp: number;
  code: string;
  files: Array<{ path: string; content: string }>;
  prompt?: string;
}

interface VersionHistoryPanelProps {
  projectId: string;
  isGenerating?: boolean;
  onRestoreServer: (versionId: string) => void | Promise<void>;
  onRestoreLegacy: (code: string, files: Array<{ path: string; content: string }>) => void;
}

function versionFiles(version: ProjectVersion): Array<{ path: string; content: string }> {
  const files = version.snapshot.generatedFiles;
  if (files && files.length > 0) {
    return files.map((f) => ({ path: f.path, content: f.content }));
  }
  if (version.snapshot.generatedCode) {
    return [{ path: "App.tsx", content: version.snapshot.generatedCode }];
  }
  return [];
}

export function VersionHistoryPanel({
  projectId,
  isGenerating = false,
  onRestoreServer,
  onRestoreLegacy,
}: VersionHistoryPanelProps) {
  const { toast } = useToast();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareInitialId, setCompareInitialId] = useState<string | undefined>(undefined);
  const [restoreTarget, setRestoreTarget] = useState<
    { type: "server" | "legacy"; id: string; name: string } | null
  >(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [legacy, setLegacy] = useState<LegacyVersion[]>([]);
  const [legacyOpen, setLegacyOpen] = useState(false);

  const legacyKey = `localforge-project-versions-${projectId}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(legacyKey);
      const parsed = raw ? (JSON.parse(raw) as LegacyVersion[]) : [];
      setLegacy(Array.isArray(parsed) ? parsed : []);
    } catch {
      setLegacy([]);
    }
  }, [legacyKey]);

  const { data: versions = [], isLoading } = useQuery<ProjectVersion[]>({
    queryKey: ["/api/projects", projectId, "versions"],
    enabled: !!projectId,
  });

  const sortedVersions = useMemo(
    () => [...versions].sort((a, b) => b.createdAt - a.createdAt),
    [versions]
  );

  const createMutation = useMutation({
    mutationFn: async (input: { name: string; description?: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/versions`, input);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
      setShowForm(false);
      setName("");
      setDescription("");
      toast({ title: "Version saved", description: "A snapshot of your project was created." });
    },
    onError: () => {
      toast({ title: "Could not save version", description: "Please try again.", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (versionId: string) => {
      await apiRequest("DELETE", `/api/projects/${projectId}/versions/${versionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
    },
    onError: () => {
      toast({ title: "Could not delete version", description: "Please try again.", variant: "destructive" });
    },
  });

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = () => {
    if (!name.trim()) return;
    createMutation.mutate({ name: name.trim(), description: description.trim() || undefined });
  };

  const openCompare = (initialId?: string) => {
    setCompareInitialId(initialId);
    setCompareOpen(true);
  };

  const deleteLegacy = (id: string) => {
    const next = legacy.filter((v) => v.id !== id);
    setLegacy(next);
    try {
      localStorage.setItem(legacyKey, JSON.stringify(next));
    } catch {
      /* no-op */
    }
  };

  const confirmRestore = async () => {
    if (!restoreTarget) return;
    const target = restoreTarget;
    setRestoreTarget(null);
    if (target.type === "server") {
      setRestoringId(target.id);
      try {
        await onRestoreServer(target.id);
      } finally {
        setRestoringId(null);
      }
    } else {
      const v = legacy.find((l) => l.id === target.id);
      if (v) onRestoreLegacy(v.code, v.files);
    }
  };

  return (
    <div className="flex flex-col h-full" data-testid="panel-version-history">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="w-4 h-4 text-muted-foreground shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate" data-testid="text-version-history-title">
              Version History
            </p>
            <p className="text-xs text-muted-foreground">
              {sortedVersions.length} {sortedVersions.length === 1 ? "version" : "versions"} saved
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={sortedVersions.length < 2}
            onClick={() => openCompare()}
            data-testid="button-compare-versions"
          >
            <GitCompare className="w-3.5 h-3.5 mr-1.5" />
            Compare
          </Button>
          <Button
            size="sm"
            className="h-8"
            disabled={isGenerating}
            onClick={() => setShowForm((v) => !v)}
            data-testid="button-save-version"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Save
          </Button>
        </div>
      </div>

      {showForm && (
        <div className="rounded-xl border bg-muted/30 p-3 mb-3 space-y-2" data-testid="form-save-version">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Version name (e.g. Landing page v2)"
            className="h-9"
            autoFocus
            data-testid="input-version-name"
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What changed in this version? (optional)"
            className="min-h-[60px] resize-none text-sm"
            data-testid="input-version-description"
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => {
                setShowForm(false);
                setName("");
                setDescription("");
              }}
              data-testid="button-cancel-save-version"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8"
              disabled={!name.trim() || createMutation.isPending}
              onClick={handleSave}
              data-testid="button-confirm-save-version"
            >
              {createMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5" />
              )}
              Save version
            </Button>
          </div>
        </div>
      )}

      <ScrollArea className="flex-1 min-h-0 -mx-1 px-1">
        {isLoading ? (
          <div className="space-y-2" data-testid="loading-versions">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-muted/40 animate-pulse" />
            ))}
          </div>
        ) : sortedVersions.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center text-center py-12"
            data-testid="text-no-versions"
          >
            <GitBranch className="w-8 h-8 text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">No versions saved yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              Save a version to capture a snapshot you can restore later.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {sortedVersions.map((v) => {
              const isOpen = expanded.has(v.id);
              const files = versionFiles(v);
              const isRestoring = restoringId === v.id;
              return (
                <div
                  key={v.id}
                  className="rounded-xl border bg-card overflow-hidden"
                  data-testid={`card-version-${v.id}`}
                >
                  <button
                    className="w-full flex items-start gap-2 px-3 py-2.5 text-left hover-elevate"
                    onClick={() => toggleExpanded(v.id)}
                    data-testid={`button-toggle-version-${v.id}`}
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium truncate" data-testid={`text-version-name-${v.id}`}>
                          {v.name}
                        </span>
                        <Badge variant="secondary" className="text-xs shrink-0">
                          v{v.version}
                        </Badge>
                        {v.isAutoSave && (
                          <Badge variant="outline" className="text-xs shrink-0">
                            auto
                          </Badge>
                        )}
                      </div>
                      {v.description && (
                        <p
                          className="text-xs text-muted-foreground mt-0.5 line-clamp-2"
                          data-testid={`text-version-desc-${v.id}`}
                        >
                          {v.description}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1" data-testid={`text-version-time-${v.id}`}>
                          <Clock className="w-3 h-3" />
                          {formatDistanceToNow(v.createdAt, { addSuffix: true })}
                        </span>
                        <span className="flex items-center gap-1">
                          <FileCode className="w-3 h-3" />
                          {files.length} {files.length === 1 ? "file" : "files"}
                        </span>
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t px-3 py-2.5 space-y-2.5 bg-muted/20">
                      {files.length > 0 && (
                        <div className="space-y-1">
                          {files.map((f) => (
                            <div
                              key={f.path}
                              className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono"
                            >
                              <FileCode className="w-3 h-3 shrink-0" />
                              <span className="truncate">{f.path}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Button
                          size="sm"
                          variant="default"
                          className="h-8"
                          disabled={isRestoring}
                          onClick={() => setRestoreTarget({ type: "server", id: v.id, name: v.name })}
                          data-testid={`button-restore-version-${v.id}`}
                        >
                          {isRestoring ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={sortedVersions.length < 2}
                          onClick={() => openCompare(v.id)}
                          data-testid={`button-compare-version-${v.id}`}
                        >
                          <GitCompare className="w-3.5 h-3.5 mr-1.5" />
                          Compare
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-destructive hover:text-destructive ml-auto"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(v.id)}
                          data-testid={`button-delete-version-${v.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {legacy.length > 0 && (
          <div className="mt-4 border-t pt-3">
            <button
              className="w-full flex items-center gap-2 text-left"
              onClick={() => setLegacyOpen((v) => !v)}
              data-testid="button-toggle-legacy"
            >
              {legacyOpen ? (
                <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
              <Archive className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="text-sm font-medium">Saved in this browser</span>
              <Badge variant="outline" className="text-xs ml-1">
                {legacy.length}
              </Badge>
            </button>
            {legacyOpen && (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-muted-foreground">
                  These older versions were stored only in this browser. Restore one, then Save it to keep it with your project.
                </p>
                {[...legacy]
                  .sort((a, b) => b.timestamp - a.timestamp)
                  .map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border bg-muted/20 px-3 py-2.5"
                      data-testid={`card-legacy-version-${v.id}`}
                    >
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{v.name}</p>
                          {v.description && (
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{v.description}</p>
                          )}
                          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDistanceToNow(v.timestamp, { addSuffix: true })}
                            </span>
                            <span className="flex items-center gap-1">
                              <FileCode className="w-3 h-3" />
                              {(v.files?.length || 0)} {(v.files?.length || 0) === 1 ? "file" : "files"}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            onClick={() => setRestoreTarget({ type: "legacy", id: v.id, name: v.name })}
                            data-testid={`button-restore-legacy-${v.id}`}
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                            Restore
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-destructive hover:text-destructive"
                            onClick={() => deleteLegacy(v.id)}
                            data-testid={`button-delete-legacy-${v.id}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      <VersionCompareDialog
        open={compareOpen}
        onOpenChange={setCompareOpen}
        versions={sortedVersions}
        initialVersionId={compareInitialId}
      />

      <AlertDialog open={!!restoreTarget} onOpenChange={(open) => !open && setRestoreTarget(null)}>
        <AlertDialogContent data-testid="dialog-restore-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Restore "{restoreTarget?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {restoreTarget?.type === "server"
                ? "Your current code and chat history will be replaced with this version. Save the current state first if you want to keep it."
                : "Your current code will be replaced with this version."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-restore">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRestore} data-testid="button-confirm-restore">
              Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
