import { memo, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "@/components/chat-panel";
import { SmartErrorRecovery } from "@/components/smart-error-recovery";
import { BuildActivity } from "@/components/home/build-activity";
import { type TaskItem } from "@/components/task-progress-panel";
import type { ParallelDAGState } from "@/components/parallel/types";
import { PlanModeTaskList, PlanProgress, type PlanTask } from "@/components/plan-mode-task-list";
import { PlanModeInfo, DiscussModeInfo, type AgentMode } from "@/components/plan-build-mode-toggle";
import type { DreamTeamSettings as DreamTeamSettingsType, DreamTeamDiscussion } from "@shared/schema";
import type { Action } from "@/components/action-group-row";
import { History, Copy } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const MemoizedChatPanel = memo(ChatPanel);

interface DesktopChatPanelProps {
  activeProject: {
    messages?: any[];
    lastPrompt?: string;
    plan?: any;
  } | null | undefined;
  activeProjectId: string | null;
  lastError: { message: string; prompt?: string } | null;
  isGenerating: boolean;
  isPlanning: boolean;
  isBuilding: boolean;
  handleRetryFromError: (prompt?: string) => void;
  checkConnection: () => void;
  isFeatureVisible: (feature: string) => boolean;
  settings: { useDualModels: boolean };
  orchestratorThinking: { model: string; content: string } | null;
  orchestratorPhase: string | null;
  dreamTeamExpanded: boolean;
  setDreamTeamExpanded: (fn: (prev: boolean) => boolean) => void;
  generationPhase: string | null;
  streamingCode: string;
  orchestratorTasks: { tasks: TaskItem[]; completedCount: number; totalCount: number };
  parallelDAGState?: ParallelDAGState | null;
  planTasks: PlanTask[];
  setPlanTasks: (tasks: PlanTask[]) => void;
  handleStartBuildingFromPlan: (tasks: PlanTask[], projectId?: string) => void;
  setPlanSummary: (summary: string) => void;
  setPlanArchitecture: (arch: string) => void;
  planSummary: string;
  planArchitecture: string;
  currentPlanTaskIndex: number;
  agentMode: AgentMode;
  setAgentMode: (mode: AgentMode) => void;
  currentActions: Action[];
  handleIntelligentGenerate: (content: string, ...args: any[]) => void;
  llmConnected: boolean;
  queueStatus: any;
  discussionHistory: DreamTeamDiscussion[];
  dreamTeamSettings: DreamTeamSettingsType;
  setCenterTab: (tab: "preview" | "console" | "team") => void;
  isDiscussionGenerating?: boolean;
  handleSendMessage: (content: string, ...args: any[]) => void;
  externalPrompt?: string;
  onPromptChange?: (text: string) => void;
}

export function DesktopChatPanel({
  activeProject,
  activeProjectId,
  lastError,
  isGenerating,
  isPlanning,
  isBuilding,
  handleRetryFromError,
  checkConnection,
  isFeatureVisible,
  settings,
  orchestratorThinking,
  orchestratorPhase,
  dreamTeamExpanded,
  setDreamTeamExpanded,
  generationPhase,
  streamingCode,
  orchestratorTasks,
  parallelDAGState,
  planTasks,
  setPlanTasks,
  handleStartBuildingFromPlan,
  setPlanSummary,
  setPlanArchitecture,
  planSummary,
  planArchitecture,
  currentPlanTaskIndex,
  agentMode,
  setAgentMode,
  currentActions,
  handleIntelligentGenerate,
  llmConnected,
  queueStatus,
  discussionHistory,
  dreamTeamSettings,
  setCenterTab,
  isDiscussionGenerating,
  handleSendMessage,
  externalPrompt,
  onPromptChange,
}: DesktopChatPanelProps) {
  const { toast } = useToast();

  const { data: planningStatus } = useQuery<{ jobs: Array<{ taskId: string; title: string; status: string }> }>({
    queryKey: ["/api/projects", activeProjectId, "tasks", "planning", "status"],
    enabled: !!activeProjectId,
    refetchInterval: 3000,
  });

  const activePlanningJobs = planningStatus?.jobs?.filter(j => j.status === "planning") ?? [];

  const queueTaskMutation = useMutation({
    mutationFn: async ({ title, description }: { title: string; description?: string }) => {
      if (!activeProjectId) throw new Error("No active project");
      const res = await apiRequest("POST", `/api/projects/${activeProjectId}/tasks`, { title, description });
      return res.json();
    },
    onSuccess: (task) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", activeProjectId, "tasks"] });
      toast({ title: "Task queued", description: task.title });
    },
    onError: () => {
      toast({ title: "Failed to queue task", variant: "destructive" });
    },
  });

  const handleQueueTask = useCallback((title: string, description?: string) => {
    queueTaskMutation.mutate({ title, description });
  }, [queueTaskMutation]);

  return (
    <div className="flex flex-col h-full border-r border-border/40 bg-background">
      <div className="flex items-center justify-between gap-2 px-4 h-11 min-h-[44px] border-b border-border/40 bg-muted/20 backdrop-blur-sm shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Chat</span>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button variant="ghost" size="icon" title="History" data-testid="button-chat-history" className="h-7 w-7 rounded-lg text-muted-foreground/60 hover:text-foreground transition-colors duration-200">
            <History className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" title="Copy" data-testid="button-chat-copy" className="h-7 w-7 rounded-lg text-muted-foreground/60 hover:text-foreground transition-colors duration-200">
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      
      {lastError && !isGenerating && (
        <div className="p-3 border-b shrink-0">
          <SmartErrorRecovery
            error={lastError.message}
            onRetry={() => handleRetryFromError(lastError.prompt)}
            onReconnect={checkConnection}
            isRetrying={isGenerating}
          />
        </div>
      )}
      
      <BuildActivity
        isGenerating={isGenerating}
        isPlanning={isPlanning}
        isBuilding={isBuilding}
        isFeatureVisible={isFeatureVisible}
        settings={settings}
        orchestratorThinking={orchestratorThinking}
        orchestratorPhase={orchestratorPhase}
        generationPhase={generationPhase}
        streamingCode={streamingCode}
        orchestratorTasks={orchestratorTasks}
        parallelDAGState={parallelDAGState}
        planningJobCount={activePlanningJobs.length}
      />

      {isFeatureVisible("plan-build-mode") && planTasks.length > 0 && !isBuilding && (
        <div className="p-3 border-b bg-muted/30 shrink-0">
          <PlanModeTaskList
            tasks={planTasks}
            onTasksChange={setPlanTasks}
            onStartBuilding={handleStartBuildingFromPlan}
            onEditPlan={() => {
              setPlanTasks([]);
              setPlanSummary("");
              setPlanArchitecture("");
            }}
            isBuilding={isBuilding}
            summary={planSummary}
            architecture={planArchitecture}
          />
        </div>
      )}

      {isFeatureVisible("plan-build-mode") && isBuilding && planTasks.length > 0 && currentPlanTaskIndex >= 0 && (
        <div className="p-3 border-b bg-muted/30 shrink-0">
          <PlanProgress
            tasks={planTasks}
            currentTaskIndex={currentPlanTaskIndex}
          />
        </div>
      )}

      {isFeatureVisible("plan-build-mode") && agentMode === "plan" && planTasks.length === 0 && !isPlanning && (
        <div className="p-3 border-b shrink-0">
          <PlanModeInfo />
        </div>
      )}

      {isFeatureVisible("plan-build-mode") && agentMode === "discuss" && (
        <div className="p-3 border-b shrink-0">
          <DiscussModeInfo />
        </div>
      )}
      
      <div className="flex-1 overflow-hidden">
        <MemoizedChatPanel
          messages={activeProject?.messages || []}
          isLoading={isGenerating || isPlanning}
          loadingPhase={generationPhase}
          currentActions={currentActions}
          onSendMessage={handleIntelligentGenerate}
          llmConnected={llmConnected}
          onCheckConnection={checkConnection}
          queueStatus={queueStatus}
          agentMode={isFeatureVisible("plan-build-mode") ? agentMode : "build"}
          onAgentModeChange={isFeatureVisible("plan-build-mode") ? setAgentMode : undefined}
          isModeDisabled={isGenerating || isPlanning || isBuilding}
          completedDiscussions={discussionHistory}
          dreamTeamSettings={dreamTeamSettings}
          onViewTeamDiscussion={() => setCenterTab("team")}
          isBuilding={isBuilding}
          projectId={activeProjectId}
          externalPrompt={externalPrompt}
          onQueueTask={activeProjectId ? handleQueueTask : undefined}
          onPromptChange={onPromptChange}
        />
      </div>
    </div>
  );
}
