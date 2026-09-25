import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { GitFork, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Project } from "@shared/schema";

interface ProjectForkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectName: string;
  onForked?: (newProjectId: string) => void;
}

export function ProjectForkDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  onForked,
}: ProjectForkDialogProps) {
  const [name, setName] = useState(`${projectName} (copy)`);
  const { toast } = useToast();

  const forkMut = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/fork`, { name });
      return res.json() as Promise<Project>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      const starter = data.generatedFiles?.some(file => file.path === "localforge-starter.json");
      toast({ title: "Project forked", description: starter
        ? `"${name}" starts with empty, independent browser-local records. "${projectName}" keeps its records.`
        : `Created "${name}" from "${projectName}"` });
      onOpenChange(false);
      if (onForked) onForked(data.id);
    },
    onError: () => {
      toast({ title: "Fork failed", description: "Could not fork the project. Try again.", variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="dialog-fork-project">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2" data-testid="text-fork-title">
            <GitFork className="h-5 w-5 text-primary" />
            Fork Project
          </DialogTitle>
          <DialogDescription data-testid="text-fork-desc">
            Create a copy of "{projectName}" with its code and settings. If it is a browser-local starter, records are not copied; the new fork starts empty and the original keeps its records.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="fork-name">New project name</Label>
            <Input
              id="fork-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter a name..."
              data-testid="input-fork-name"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-fork-cancel">
            Cancel
          </Button>
          <Button
            onClick={() => forkMut.mutate()}
            disabled={!name.trim() || forkMut.isPending}
            data-testid="button-fork-confirm"
          >
            {forkMut.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <GitFork className="h-4 w-4 mr-1.5" />
            )}
            Fork
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
