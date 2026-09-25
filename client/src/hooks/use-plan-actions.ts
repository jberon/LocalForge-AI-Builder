import { useCallback } from "react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useGeneration } from "@/contexts/generation-context";
import { useHomePanels } from "@/contexts/home-panels-context";
import { generateProjectName } from "@/hooks/use-generation-orchestrator";
import { getErrorMessage } from "@/lib/errors";
import type { Action } from "@/components/action-group-row";
import type { MobileTab } from "@/components/mobile-tab-bar";
import type { RequestIntent } from "@/lib/request-classifier";
import type { LLMSettings, DataModel, Plan, DualModelSettings as DualModelSettingsType } from "@shared/schema";
import type { AgentMode } from "@/components/plan-build-mode-toggle";

export interface UsePlanActionsOptions {
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  dualModelSettings: DualModelSettingsType;
  isMobile: boolean;
  setPreviewReady: (v: boolean) => void;
  handleMobileTabChange: (tab: MobileTab) => void;
  setOrchestratorPhase: (v: string | null) => void;
  setOrchestratorThinking: (v: { model: string; content: string } | null) => void;
  setIsPlanning: (v: boolean) => void;
  setIsBuilding: (v: boolean) => void;
  setIsApproving: (v: boolean) => void;
  setStreamingPlan: React.Dispatch<React.SetStateAction<string>>;
  setDetectedIntent: (v: RequestIntent | null) => void;
  setAgentMode: (v: AgentMode) => void;
  setCurrentPlanTaskIndex: (v: number) => void;
  setPlanTasks: (v: any[]) => void;
  setCurrentActions: React.Dispatch<React.SetStateAction<Action[]>>;
  generationRequestRef: React.MutableRefObject<string | null>;
  handleSendMessage: (
    content: string,
    dataModel?: DataModel,
    attachments?: any[],
    templateTemperature?: number,
    overrideSettings?: LLMSettings,
    skipDedup?: boolean,
    projectIdOverride?: string,
  ) => Promise<void>;
}

export function usePlanActions(options: UsePlanActionsOptions) {
  const {
    activeProjectId,
    setActiveProjectId,
    dualModelSettings,
    isMobile,
    setPreviewReady,
    handleMobileTabChange,
    setIsPlanning,
    setIsBuilding,
    setIsApproving,
    setStreamingPlan,
    setDetectedIntent,
    setAgentMode,
    setCurrentPlanTaskIndex,
    setPlanTasks,
    setCurrentActions,
    generationRequestRef,
    handleSendMessage,
  } = options;

  const { toast } = useToast();
  const {
    setGenerationPhase,
    setStreamingCode,
    setShowCelebration,
  } = useGeneration();
  const { setPanel } = useHomePanels();

  const handleCreatePlan = useCallback(async (prompt: string, dataModel?: DataModel) => {
    let projectId = activeProjectId;
    const projectName = generateProjectName(prompt);

    if (!projectId) {
      const response = await apiRequest("POST", "/api/projects", {
        name: projectName,
        messages: [],
      });
      const newProject = await response.json();
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      projectId = newProject.id;
      setActiveProjectId(projectId);
    }

    setIsPlanning(true);
    setStreamingPlan("");
    setGenerationPhase("Creating plan...");

    try {
      const response = await fetch(`/api/projects/${projectId}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          plannerSettings: dualModelSettings.planner,
        }),
      });

      if (!response.ok && !response.headers.get("content-type")?.includes("text/event-stream")) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Server error: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value);
        const lines = text.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            let data: { type: string; content?: string; error?: string };
            try {
              data = JSON.parse(line.slice(6));
            } catch { continue; }
            if (data.type === "chunk") {
              setStreamingPlan((prev: string) => prev + data.content);
            } else if (data.type === "plan") {
              await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
              toast({
                title: "Plan Created",
                description: "Review the plan and approve it to start building.",
              });
            } else if (data.type === "error") {
              throw new Error(data.error || "Planning failed");
            }
          }
        }
      }
    } catch (error: unknown) {
      toast({
        title: "Planning Error",
        description: getErrorMessage(error) || "Failed to create plan",
        variant: "destructive",
      });
    } finally {
      setIsPlanning(false);
      setGenerationPhase(null);
      setStreamingPlan("");
    }
  }, [activeProjectId, dualModelSettings.planner, toast, setActiveProjectId, setIsPlanning, setStreamingPlan, setGenerationPhase]);

  const handleApprovePlan = useCallback(async (plan?: Plan) => {
    if (!activeProjectId) return;

    setIsApproving(true);
    try {
      await apiRequest("POST", `/api/projects/${activeProjectId}/plan/approve`,
        plan?.brief ? { planId: plan.id, expectedVersion: plan.brief.version } : {});
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({
        title: "Plan Approved",
        description: "Ready to start building!",
      });
    } catch (error: unknown) {
      toast({
        title: "Error",
        description: getErrorMessage(error) || "Failed to approve plan",
        variant: "destructive",
      });
    } finally {
      setIsApproving(false);
    }
  }, [activeProjectId, toast, setIsApproving]);

  const handleRejectPlan = useCallback(async () => {
    if (!activeProjectId) return;

    try {
      await apiRequest("DELETE", `/api/projects/${activeProjectId}/plan`);
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setDetectedIntent(null);
      toast({
        title: "Plan Rejected",
        description: "You can create a new plan with different requirements.",
      });
    } catch (error: unknown) {
      toast({
        title: "Error",
        description: getErrorMessage(error) || "Failed to reject plan",
        variant: "destructive",
      });
    }
  }, [activeProjectId, toast, setDetectedIntent]);

  const handleStartBuild = useCallback(async (plan?: Plan) => {
    if (!activeProjectId) return;

    setIsBuilding(true);
    setStreamingCode("");
    let accumulatedBuildCode = "";

    try {
      const response = await fetch(`/api/projects/${activeProjectId}/build`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          builderSettings: dualModelSettings.builder,
          ...(plan?.brief ? {
            planId: plan.id,
            briefVersion: plan.brief.version,
            briefDigest: plan.approvedBriefDigest,
          } : {}),
        }),
      });

      if (!response.ok && !response.headers.get("content-type")?.includes("text/event-stream")) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Server error: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value);
        const lines = text.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            let data: { type: string; content?: string; error?: string };
            try {
              data = JSON.parse(line.slice(6));
            } catch { continue; }
            if (data.type === "chunk") {
              accumulatedBuildCode += data.content || "";
              setStreamingCode(accumulatedBuildCode);
            } else if (data.type === "done") {
              await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
              setShowCelebration(true);
              setPanel('showQuickUndo', true);
              if (isMobile) {
                setPreviewReady(true);
                handleMobileTabChange("preview");
              }
              toast({
                title: "Build Complete!",
                description: "Your app has been generated successfully.",
              });
            } else if (data.type === "error") {
              throw new Error(data.error || "Build failed");
            }
          }
        }
      }
    } catch (error: unknown) {
      toast({
        title: "Build Error",
        description: getErrorMessage(error) || "Failed to build app",
        variant: "destructive",
      });
    } finally {
      setIsBuilding(false);
    }
  }, [activeProjectId, dualModelSettings.builder, toast, setIsBuilding, setStreamingCode, setShowCelebration, setPanel, isMobile, setPreviewReady, handleMobileTabChange]);

  const handleStartBuildingFromPlan = useCallback(async (selectedTasks: Array<{ id: string; title: string; description?: string; fileTarget?: string; type?: string; selected?: boolean }>, buildProjectId?: string) => {
    if (selectedTasks.length === 0) return;

    const targetProjectId = buildProjectId || activeProjectId;

    setAgentMode("build");
    setCurrentPlanTaskIndex(0);
    setIsBuilding(true);
    generationRequestRef.current = null;

    try {
      for (let i = 0; i < selectedTasks.length; i++) {
        setCurrentPlanTaskIndex(i);
        const task = selectedTasks[i];

        generationRequestRef.current = null;

        await handleSendMessage(
          `Build task: ${task.title}${task.description ? `\n\nDetails: ${task.description}` : ""}${task.fileTarget ? `\n\nTarget file: ${task.fileTarget}` : ""}`,
          undefined,
          undefined,
          undefined,
          undefined,
          true,
          targetProjectId || undefined
        );
      }

      toast({
        title: "Build Complete",
        description: `Successfully completed ${selectedTasks.length} tasks from your plan.`,
      });
    } catch (error: unknown) {
      toast({
        title: "Build Error",
        description: getErrorMessage(error) || "Failed to complete build",
        variant: "destructive",
      });
    } finally {
      setIsBuilding(false);
      setCurrentPlanTaskIndex(-1);
      setPlanTasks([]);
    }
  }, [handleSendMessage, toast, activeProjectId, setAgentMode, setCurrentPlanTaskIndex, setIsBuilding, setPlanTasks, generationRequestRef]);

  return {
    handleCreatePlan,
    handleApprovePlan,
    handleRejectPlan,
    handleStartBuild,
    handleStartBuildingFromPlan,
  };
}
