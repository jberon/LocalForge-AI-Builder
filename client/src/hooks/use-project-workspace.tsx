import { useState, useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { type AgentMode } from "@/components/plan-build-mode-toggle";
import { useKeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { useHomePanels } from "@/contexts/home-panels-context";
import { useGeneration } from "@/contexts/generation-context";
import { useExperienceLevel } from "@/contexts/experience-level-context";
import { type MobileTab } from "@/components/mobile-tab-bar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSwipeGesture } from "@/hooks/use-swipe";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useTheme } from "@/hooks/use-theme";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useLLMConnection } from "@/hooks/use-llm-connection";
import { useProjectMutations } from "@/hooks/use-project-mutations";
import { usePlanBuild } from "@/hooks/use-plan-build";
import { useSessionPersistence } from "@/hooks/use-session-persistence";
import { useGenerationOrchestrator } from "@/hooks/use-generation-orchestrator";
import { useHomeHandlers } from "@/hooks/use-home-handlers";
import { useLocation } from "wouter";
import type { Project, LLMSettings, DataModel, DualModelSettings as DualModelSettingsType, DreamTeamSettings as DreamTeamSettingsType, DreamTeamDiscussion, GeneratedFile } from "@shared/schema";
import { defaultDreamTeamPersonas } from "@shared/schema";
import type { ErrorEntry } from "@/components/error-recovery-panel";
import { queryClient } from "@/lib/queryClient";

export function useProjectWorkspace() {
  const { toast } = useToast();
  const { isDarkMode, toggleTheme } = useTheme();
  const { isFeatureVisible } = useExperienceLevel();
  const [, navigate] = useLocation();
  const isMobile = useIsMobile();
  const shortcutsDialog = useKeyboardShortcutsDialog();

  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [previewReady, setPreviewReady] = useState(false);
  const TAB_ORDER: MobileTab[] = ["chat", "preview", "team", "tools"];
  const handleMobileTabChange = useCallback((tab: MobileTab) => {
    setMobileTab(tab);
    if (tab === "preview") setPreviewReady(false);
  }, []);
  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: () => {
      const idx = TAB_ORDER.indexOf(mobileTab);
      if (idx < TAB_ORDER.length - 1) handleMobileTabChange(TAB_ORDER[idx + 1]);
    },
    onSwipeRight: () => {
      const idx = TAB_ORDER.indexOf(mobileTab);
      if (idx > 0) handleMobileTabChange(TAB_ORDER[idx - 1]);
    },
    threshold: 80,
  });

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const {
    isGenerating, setIsGenerating,
    generationPhase, setGenerationPhase,
    streamingCode, setStreamingCode,
    showCelebration, setShowCelebration,
    lastError, setLastError,
  } = useGeneration();

  const panels = useHomePanels();

  const [centerTab, setCenterTab] = useState<"preview" | "console" | "team">("preview");
  const [appErrors, setAppErrors] = useState<ErrorEntry[]>([]);
  const [isFixingError, setIsFixingError] = useState(false);
  const [promptEnhancerInput, setPromptEnhancerInput] = useState("");
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [selectedFile, setSelectedFile] = useState<GeneratedFile | null>(null);
  const [selectedFileLine, setSelectedFileLine] = useState<number | null>(null);

  const [settings, setSettings] = useState<LLMSettings>({
    endpoint: "http://localhost:1234/v1",
    model: "",
    temperature: 0.7,
    useDualModels: true,
    plannerModel: "",
    plannerTemperature: 0.3,
    builderModel: "",
    builderTemperature: 0.5,
    webSearchEnabled: false,
    serperApiKey: "",
    productionMode: true,
    performanceProfile: "balanced",
  });

  const planBuild = usePlanBuild();
  const {
    agentMode, setAgentMode,
    planTasks, setPlanTasks,
    planSummary, setPlanSummary,
    planArchitecture, setPlanArchitecture,
    currentPlanTaskIndex, setCurrentPlanTaskIndex,
    isPlanning, setIsPlanning,
    isBuilding, setIsBuilding,
    isApproving, setIsApproving,
    streamingPlan, setStreamingPlan,
    detectedIntent, setDetectedIntent,
    autoRouting, setAutoRouting,
    orchestratorPhase, setOrchestratorPhase,
    orchestratorThinking, setOrchestratorThinking,
    orchestratorTasks, setOrchestratorTasks,
  } = planBuild;

  const { restoredSession } = useSessionPersistence({
    activeProjectId,
    agentMode,
  });

  useEffect(() => {
    if (restoredSession) {
      if (restoredSession.activeProjectId) {
        setActiveProjectId(restoredSession.activeProjectId);
      }
      if (restoredSession.agentMode) {
        setAgentMode(restoredSession.agentMode as AgentMode);
      }
      toast({
        title: "Session restored from earlier",
        description: "Your previous session has been restored.",
      });
    }
  }, []);

  useEffect(() => {
    if (!activeProjectId) return;
    const es = new EventSource(`/api/autofix/events/${activeProjectId}`);
    es.addEventListener("autofix_completed", (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.errorsFixed > 0) {
          toast({
            title: "Fix applied",
            description: `Auto-fixed ${data.errorsFixed}/${data.errorsFound} error${data.errorsFound !== 1 ? "s" : ""} (${data.fixType === "local" ? "quick fix" : "AI fix"}).`,
            duration: 15000,
            action: (
              <ToastAction
                altText="Reload Preview"
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ["/api/projects", data.projectId] });
                  queryClient.invalidateQueries({ queryKey: ["/api/autofix/history"] });
                  window.dispatchEvent(new Event("reload-preview"));
                }}
              >
                Reload Preview
              </ToastAction>
            ),
          });
        }
      } catch (err) {
        console.warn("[project-workspace] SSE event parse failed (non-blocking)", err);
      }
    });
    return () => es.close();
  }, [activeProjectId, toast]);

  const [dreamTeamExpanded, setDreamTeamExpanded] = useState(!isMobile);
  useEffect(() => {
    if (isMobile) setDreamTeamExpanded(false);
  }, [isMobile]);

  const [dualModelSettings, setDualModelSettings] = useState<DualModelSettingsType>({
    mode: "auto",
    planner: {
      endpoint: "http://localhost:1234/v1",
      model: "",
      temperature: 0.2,
    },
    builder: {
      endpoint: "http://localhost:1234/v1",
      model: "",
      temperature: 0.4,
    },
  });

  const [dreamTeamSettings, setDreamTeamSettings] = useState<DreamTeamSettingsType>({
    enabled: true,
    pauseOnMajorDecisions: false,
    discussionDepth: "balanced",
    personas: [...defaultDreamTeamPersonas],
  });
  const [activeDiscussion, setActiveDiscussion] = useState<DreamTeamDiscussion | null>(null);
  const [discussionHistory, setDiscussionHistory] = useState<DreamTeamDiscussion[]>([]);
  const [pendingGeneration, setPendingGeneration] = useState<{
    content: string;
    dataModel?: DataModel;
    usePlanner: boolean;
  } | null>(null);

  const { data: projects = [] } = useQuery<Array<{
    id: string;
    name: string;
    description?: string;
    createdAt: number;
    updatedAt: number;
    messageCount: number;
    fileCount: number;
    hasCode: boolean;
  }>>({
    queryKey: ["/api/projects"],
  });

  const { data: activeProject } = useQuery<Project>({
    queryKey: ["/api/projects", activeProjectId],
    enabled: !!activeProjectId,
  });

  const {
    isConnected: llmConnected,
    connectionState,
    activeProvider,
    loadedModel,
    availableModels,
    queueStatus,
    health,
    telemetry,
    isChecking: isCheckingConnection,
    testModeActive,
    testModeConnected,
    wasReconnected,
    dismissReconnected,
    checkConnection,
  } = useLLMConnection({
    endpoint: settings.endpoint,
    model: settings.model,
    pollInterval: 30000,
  });

  useEffect(() => {
    if (llmConnected) {
      setLastError(null);
    }
  }, [llmConnected]);

  useEffect(() => {
    panels.setPanel('showQuickUndo', false);
  }, [activeProjectId]);

  const {
    createProject,
    deleteProject,
    renameProject,
    updateProjectName,
    isCreating: isCreatingProject,
  } = useProjectMutations({
    onProjectCreated: (project) => setActiveProjectId(project.id),
    onProjectDeleted: (deletedId) => {
      if (activeProjectId === deletedId) {
        setActiveProjectId(null);
      }
    },
    activeProjectId,
  });

  const shortcuts = useMemo(() => [
    {
      key: "n",
      cmdOrCtrl: true,
      action: () => createProject(),
      description: "New project",
    },
    {
      key: "s",
      cmdOrCtrl: true,
      action: () => {
        if (activeProject) {
          toast({
            title: "Project saved",
            description: "All changes are automatically saved.",
          });
        } else {
          toast({
            title: "No project selected",
            description: "Select or create a project first.",
          });
        }
      },
      description: "Save project",
    },
  ], [createProject, activeProject, toast]);

  useKeyboardShortcuts(shortcuts);

  const {
    handleSendMessage,
    handleCreatePlan,
    handleApprovePlan,
    handleRejectPlan,
    handleStartBuild,
    handleStartBuildingFromPlan,
    handleDreamTeamResponse,
    startDreamTeamDiscussion,
    currentActions,
    webSearchPermissionPending,
    setWebSearchPermissionPending,
    isDiscussionGenerating,
    generationRequestRef,
    targetedPatch,
    setTargetedPatch,
    parallelDAGState,
  } = useGenerationOrchestrator({
    activeProjectId,
    setActiveProjectId,
    settings,
    projects,
    dualModelSettings,
    dreamTeamSettings,
    activeDiscussion,
    setActiveDiscussion,
    discussionHistory,
    setDiscussionHistory,
    pendingGeneration,
    setPendingGeneration,
    isMobile,
    setPreviewReady,
    handleMobileTabChange,
    setCenterTab,
    planBuild: {
      setOrchestratorPhase,
      setOrchestratorThinking,
      setOrchestratorTasks,
      setIsPlanning,
      setIsBuilding,
      setIsApproving,
      setStreamingPlan,
      setDetectedIntent,
      setAgentMode,
      setCurrentPlanTaskIndex,
      setPlanTasks,
    },
  });

  const {
    handleIntelligentGenerate,
    handleDownload,
    handleRetryFromError,
  } = useHomeHandlers({
    activeProjectId,
    setActiveProjectId,
    activeProject,
    settings,
    streamingCode,
    isGenerating,
    setIsGenerating,
    setGenerationPhase,
    setStreamingCode,
    lastError,
    setLastError,
    agentMode,
    autoRouting,
    dualModelSettings,
    dreamTeamSettings,
    llmConnected,
    testModeActive,
    testModeConnected,
    setIsPlanning,
    setStreamingPlan,
    setPlanTasks,
    setPlanSummary,
    setPlanArchitecture,
    setDetectedIntent,
    setPendingGeneration,
    handleSendMessage,
    handleCreatePlan,
    handleStartBuildingFromPlan,
    startDreamTeamDiscussion,
    toast,
    generationPhase,
  });

  useEffect(() => {
    if (lastError && lastError.message) {
      setAppErrors(prev => {
        const isDuplicate = prev.some(e => e.message === lastError.message && (Date.now() - e.timestamp) < 30000);
        if (isDuplicate) return prev;
        const newError: ErrorEntry = {
          id: `err-${Date.now()}`,
          type: "generation",
          message: lastError.message,
          timestamp: Date.now(),
        };
        return [...prev, newError];
      });
    }
  }, [lastError]);

  useEffect(() => {
    if (showCelebration && activeProjectId && activeProject?.generatedCode) {
      try {
        const storageKey = `localforge-project-versions-${activeProjectId}`;
        const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const autoVersion = {
          id: `v-${Date.now()}`,
          name: `Auto-save #${existing.length + 1}`,
          timestamp: Date.now(),
          code: activeProject.generatedCode,
          files: (activeProject.generatedFiles || []).map((f: any) => ({ path: f.path, content: f.content })),
          prompt: activeProject.lastPrompt || '',
        };
        existing.push(autoVersion);
        const trimmed = existing.slice(-50);
        localStorage.setItem(storageKey, JSON.stringify(trimmed));
      } catch {
      }
    }
  }, [showCelebration, activeProjectId, activeProject]);

  const handleFixError = useCallback(async (error: ErrorEntry, suggestion: string) => {
    setIsFixingError(true);
    try {
      const fixPrompt = `Fix this error: ${error.message}. ${suggestion}`;
      await handleSendMessage(fixPrompt);
      setAppErrors(prev => prev.filter(e => e.id !== error.id));
    } finally {
      setIsFixingError(false);
    }
  }, [handleSendMessage]);

  const handleDismissError = useCallback((errorId: string) => {
    setAppErrors(prev => prev.filter(e => e.id !== errorId));
  }, []);

  const handleDismissAllErrors = useCallback(() => {
    setAppErrors([]);
  }, []);

  const handleRestoreVersion = useCallback(async (code: string, files: Array<{ path: string; content: string }>) => {
    if (!activeProjectId) return;
    try {
      const generatedFiles = files.map(f => ({ path: f.path, content: f.content, language: f.path.split('.').pop() || 'tsx' }));
      const response = await fetch(`/api/projects/${activeProjectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generatedCode: code, generatedFiles }),
      });
      if (response.ok) {
        setStreamingCode(code);
        queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
        queryClient.invalidateQueries({ queryKey: ["/api/projects", activeProjectId] });
        toast({ title: "Version restored", description: "The selected version has been restored." });
      }
    } catch {
      toast({ title: "Restore failed", description: "Could not restore the selected version." });
    }
  }, [activeProjectId, setStreamingCode, toast]);

  const handleRestoreServerVersion = useCallback(async (versionId: string) => {
    if (!activeProjectId) return;
    try {
      const response = await fetch(`/api/projects/${activeProjectId}/versions/${versionId}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (response.ok) {
        const project = await response.json();
        setStreamingCode(project?.generatedCode ?? "");
        queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
        queryClient.invalidateQueries({ queryKey: ["/api/projects", activeProjectId] });
        toast({ title: "Version restored", description: "Your project was reverted to this version." });
      } else {
        toast({ title: "Restore failed", description: "Could not restore the selected version.", variant: "destructive" });
      }
    } catch {
      toast({ title: "Restore failed", description: "Could not restore the selected version.", variant: "destructive" });
    }
  }, [activeProjectId, setStreamingCode, toast]);

  const handleUseComponentInPrompt = useCallback((ref: string) => {
    toast({ title: "Component reference copied", description: ref });
  }, [toast]);

  const displayCode = isGenerating ? streamingCode : (activeProject?.generatedCode || "");

  return {
    toast,
    isDarkMode,
    toggleTheme,
    isFeatureVisible,
    navigate,
    isMobile,
    shortcutsDialog,

    mobileTab,
    handleMobileTabChange,
    swipeHandlers,
    previewReady,
    setPreviewReady,

    activeProjectId,
    setActiveProjectId,
    activeProject,
    projects,

    isGenerating,
    generationPhase,
    streamingCode,
    setStreamingCode,
    showCelebration,
    setShowCelebration,
    lastError,

    panels,

    centerTab,
    setCenterTab,
    appErrors,
    isFixingError,
    promptEnhancerInput,
    setPromptEnhancerInput,
    livePreviewEnabled,
    setLivePreviewEnabled,
    selectedFile,
    setSelectedFile,
    selectedFileLine,
    setSelectedFileLine,

    settings,
    setSettings,

    agentMode,
    setAgentMode,
    planTasks,
    setPlanTasks,
    planSummary,
    setPlanSummary,
    planArchitecture,
    setPlanArchitecture,
    currentPlanTaskIndex,
    isPlanning,
    isBuilding,
    isApproving,
    orchestratorPhase,
    orchestratorThinking,
    orchestratorTasks,

    dreamTeamExpanded,
    setDreamTeamExpanded,
    dualModelSettings,
    dreamTeamSettings,
    activeDiscussion,
    discussionHistory,
    isDiscussionGenerating,

    llmConnected,
    connectionState,
    activeProvider,
    loadedModel,
    telemetry,
    queueStatus,
    health,
    testModeActive,
    testModeConnected,
    wasReconnected,
    dismissReconnected,
    checkConnection,

    createProject,
    displayCode,

    handleSendMessage,
    handleApprovePlan,
    handleRejectPlan,
    handleStartBuild,
    handleStartBuildingFromPlan,
    handleDreamTeamResponse,
    startDreamTeamDiscussion,
    currentActions,
    webSearchPermissionPending,
    setWebSearchPermissionPending,
    targetedPatch,
    setTargetedPatch,
    parallelDAGState,

    handleIntelligentGenerate,
    handleDownload,
    handleRetryFromError,

    handleFixError,
    handleDismissError,
    handleDismissAllErrors,
    handleRestoreVersion,
    handleRestoreServerVersion,
    handleUseComponentInPrompt,
  };
}
