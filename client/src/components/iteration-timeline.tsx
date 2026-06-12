import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { History, RotateCcw, Save, Trash2, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProjectVersion } from "@shared/schema";

interface IterationTimelineProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}

export function IterationTimeline({ open, onOpenChange, projectId }: IterationTimelineProps) {
  const { toast } = useToast();

  const { data: versions = [], isLoading } = useQuery<ProjectVersion[]>({
    queryKey: ["/api/projects", projectId, "versions"],
    enabled: open && !!projectId,
  });

  const restoreMut = useMutation({
    mutationFn: async (versionId: string) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/versions/${versionId}/restore`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      toast({ title: "Version restored", description: "Project reverted to selected version." });
    },
    onError: () => {
      toast({ title: "Restore failed", variant: "destructive" });
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/versions`, {
        name: `Snapshot ${new Date().toLocaleString()}`,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
      toast({ title: "Version saved" });
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (versionId: string) => {
      await apiRequest("DELETE", `/api/projects/${projectId}/versions/${versionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "versions"] });
      toast({ title: "Version deleted" });
    },
  });

  const formatDate = (timestamp: number) => {
    const d = new Date(timestamp);
    const now = Date.now();
    const diff = now - timestamp;
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[380px] sm:w-[420px]" data-testid="sheet-iteration-timeline">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2" data-testid="text-timeline-title">
            <History className="h-5 w-5 text-primary" />
            Iteration History
          </SheetTitle>
          <SheetDescription data-testid="text-timeline-desc">
            View and restore previous versions of your project.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-3">
          <Button
            variant="outline"
            size="sm"
            className="w-full gap-1.5"
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            data-testid="button-save-version"
          >
            {saveMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Current Version
          </Button>

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-md" />)}
            </div>
          ) : versions.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground" data-testid="text-no-versions">
              No versions saved yet. Save a snapshot to get started.
            </div>
          ) : (
            <div className="relative">
              <div className="absolute left-4 top-0 bottom-0 w-px bg-border" />
              <div className="space-y-2">
                {versions.map((version, idx) => (
                  <div key={version.id} className="relative pl-8" data-testid={`timeline-entry-${version.id}`}>
                    <div className={`absolute left-2.5 top-3 w-3 h-3 rounded-full border-2 ${idx === 0 ? "bg-primary border-primary" : "bg-background border-muted-foreground/40"}`} />
                    <Card className="overflow-visible">
                      <div className="p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-foreground truncate" data-testid={`text-version-name-${version.id}`}>
                            {version.name}
                          </span>
                          <Badge variant="secondary" className="text-xs px-1.5 py-0 flex-shrink-0" data-testid={`badge-version-number-${version.id}`}>
                            v{version.version}
                          </Badge>
                        </div>
                        {version.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2" data-testid={`text-version-desc-${version.id}`}>
                            {version.description}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground" data-testid={`text-version-time-${version.id}`}>
                            {formatDate(version.createdAt)}
                          </span>
                          <div className="flex items-center gap-1">
                            {version.isAutoSave && (
                              <Badge variant="secondary" className="text-xs px-1 py-0">auto</Badge>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => restoreMut.mutate(version.id)}
                              disabled={restoreMut.isPending}
                              data-testid={`button-restore-version-${version.id}`}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => deleteMut.mutate(version.id)}
                              disabled={deleteMut.isPending}
                              data-testid={`button-delete-version-${version.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </Card>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
