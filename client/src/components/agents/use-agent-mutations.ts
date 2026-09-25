import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Project } from "@shared/schema";

export function useAgentMutations() {
  const { toast } = useToast();

  const cancelMutation = useMutation({ mutationFn: async (jobId: string) => { await apiRequest("POST", `/api/agent-queue/jobs/${jobId}/cancel`); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); queryClient.invalidateQueries({ queryKey: ["/api/projects/status/generations"] }); toast({ title: "Agent stopped" }); } });
  const pauseMutation = useMutation({ mutationFn: async (jobId: string) => { await apiRequest("POST", `/api/agent-queue/jobs/${jobId}/pause`); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); toast({ title: "Agent paused" }); } });
  const resumeMutation = useMutation({ mutationFn: async (jobId: string) => { await apiRequest("POST", `/api/agent-queue/jobs/${jobId}/resume`); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); toast({ title: "Agent resumed" }); } });
  const retryMutation = useMutation({ mutationFn: async (jobId: string) => { await apiRequest("POST", `/api/agent-queue/jobs/${jobId}/retry`); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); toast({ title: "Retrying agent..." }); } });
  const duplicateMutation = useMutation({ mutationFn: async (projectId: string) => { const res = await apiRequest("POST", `/api/projects/${projectId}/duplicate`); return res.json() as Promise<Project>; }, onSuccess: (project) => { queryClient.invalidateQueries({ queryKey: ["/api/projects"] }); toast({ title: "Project duplicated", description: project.generatedFiles?.some(file => file.path === "localforge-starter.json") ? "This copy starts with empty, independent browser-local records. The original records are unchanged." : undefined }); } });
  const deleteMutation = useMutation({ mutationFn: async (projectId: string) => { await apiRequest("DELETE", `/api/projects/${projectId}`); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/projects"] }); toast({ title: "Project deleted" }); } });
  const clearCompletedMutation = useMutation({ mutationFn: async () => { const res = await apiRequest("POST", "/api/agent-queue/clear-completed"); return res.json(); }, onSuccess: (data: { cleared: number }) => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); toast({ title: `Cleared ${data.cleared} completed jobs` }); } });
  const reorderMutation = useMutation({ mutationFn: async ({ jobId, newPriority }: { jobId: string; newPriority: number }) => { await apiRequest("POST", `/api/agent-queue/jobs/${jobId}/reorder`, { newPriority }); }, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); } });

  return {
    cancelMutation,
    pauseMutation,
    resumeMutation,
    retryMutation,
    duplicateMutation,
    deleteMutation,
    clearCompletedMutation,
    reorderMutation,
  };
}
