import { useCallback } from "react";
import { type PlanTask } from "@/components/plan-mode-task-list";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { trackEvent } from "@/lib/analytics";
import { classifyRequest, shouldUsePlanner, getIntentDescription, type RequestIntent } from "@/lib/request-classifier";
import { generateProjectName } from "@/hooks/use-generation-orchestrator";
import { getErrorMessage } from "@/lib/errors";
import JSZip from "jszip";
import type { Project, LLMSettings, DataModel, DualModelSettings as DualModelSettingsType, DreamTeamSettings as DreamTeamSettingsType, DreamTeamDiscussion } from "@shared/schema";
import type { Attachment } from "@/hooks/use-file-attachments";
import type { AgentMode } from "@/components/plan-build-mode-toggle";

interface UseHomeHandlersParams {
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  activeProject: Project | undefined;
  settings: LLMSettings;
  streamingCode: string;
  isGenerating: boolean;
  setIsGenerating: (v: boolean) => void;
  setGenerationPhase: (v: string | null) => void;
  setStreamingCode: (v: string) => void;
  lastError: { prompt?: string } | null;
  setLastError: (v: any) => void;
  agentMode: AgentMode;
  autoRouting: boolean;
  dualModelSettings: DualModelSettingsType;
  dreamTeamSettings: DreamTeamSettingsType;
  llmConnected: boolean | null;
  testModeActive: boolean;
  testModeConnected: boolean;
  setIsPlanning: (v: boolean) => void;
  setStreamingPlan: (v: string) => void;
  setPlanTasks: (v: PlanTask[]) => void;
  setPlanSummary: (v: string) => void;
  setPlanArchitecture: (v: string) => void;
  setDetectedIntent: (v: RequestIntent | null) => void;
  setPendingGeneration: (v: { content: string; dataModel?: DataModel; usePlanner: boolean } | null) => void;
  handleSendMessage: (content: string, dataModel?: DataModel, attachments?: Attachment[], templateTemperature?: number, overrideSettings?: LLMSettings, skipDedup?: boolean, projectIdOverride?: string) => Promise<void>;
  handleCreatePlan: (content: string, dataModel?: DataModel) => Promise<void>;
  handleStartBuildingFromPlan: (tasks: PlanTask[], projectId?: string) => void;
  startDreamTeamDiscussion: (title: string, context: string) => Promise<void>;
  toast: (opts: any) => void;
  generationPhase: string | null;
}

export function useHomeHandlers({
  activeProjectId,
  setActiveProjectId,
  activeProject,
  settings,
  streamingCode,
  isGenerating,
  setGenerationPhase,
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
}: UseHomeHandlersParams) {
  const handlePlanModeGenerate = useCallback(async (content: string) => {
    let projectId = activeProjectId;

    if (!projectId) {
      const projectName = generateProjectName(content);
      const res = await apiRequest("POST", "/api/projects", {
        name: projectName,
        messages: [],
      });
      const newProject = await res.json();
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      projectId = newProject.id;
      setActiveProjectId(projectId);
    }

    setIsPlanning(true);
    setStreamingPlan("");
    setPlanTasks([]);
    setPlanSummary("");
    setPlanArchitecture("");
    setGenerationPhase("Creating plan...");

    try {
      const response = await fetch(`/api/projects/${projectId}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: content,
          settings,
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

      let buffer = "";
      let planChunks = "";
      let finalTasks: PlanTask[] = [];
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;

          let data: any;
          try {
            data = JSON.parse(line.slice(6));
          } catch {
            continue;
          }

          if (data.type === "chunk") {
            planChunks += data.content;
            setStreamingPlan(planChunks);
          } else if (data.type === "plan") {
            const plan = data.plan;

            if (plan.steps && Array.isArray(plan.steps)) {
              finalTasks = plan.steps.map((step: any) => ({
                id: step.id || `task-${step.id}`,
                title: step.title || step.description || `Step ${step.id}`,
                description: step.description,
                fileTarget: step.fileTarget,
                type: step.type || "build",
                selected: true,
              }));
              setPlanTasks(finalTasks);
            }

            if (plan.summary) {
              setPlanSummary(plan.summary);
            }

            if (plan.architecture) {
              setPlanArchitecture(plan.architecture);
            }
          } else if (data.type === "error") {
            streamError = data.error || "Failed to generate plan";
          } else if (data.type === "done") {
            setGenerationPhase(null);
          }
        }
      }

      setIsPlanning(false);
      setGenerationPhase(null);

      if (streamError) {
        throw new Error(streamError);
      }

      if (finalTasks.length > 0) {
        toast({
          title: "Plan Ready",
          description: "Auto-starting build with all tasks...",
        });
        handleStartBuildingFromPlan(finalTasks, projectId || undefined);
      } else {
        toast({
          title: "Building your app",
          description: "Creating it directly...",
        });
        await handleSendMessage(content, undefined, undefined, undefined, undefined, undefined, projectId || undefined);
      }
    } catch (error: unknown) {
      const message = getErrorMessage(error) || "Failed to generate plan";
      setLastError({ message, prompt: content });
      toast({
        title: "Planning Error",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsPlanning(false);
      setGenerationPhase(null);
    }
  }, [activeProjectId, settings, toast, handleStartBuildingFromPlan, handleSendMessage, setLastError]);

  const handleIntelligentGenerate = useCallback(
    async (content: string, dataModel?: DataModel, attachments?: Attachment[], templateTemperature?: number) => {
      const isTestModeReady = testModeActive && testModeConnected;
      const isLLMReady = llmConnected === true;

      if (!isTestModeReady && !isLLMReady) {
        const endpoint = settings.endpoint || "http://localhost:1234/v1";
        let description = "No AI model is connected. ";

        if (endpoint.includes("localhost") || endpoint.includes("127.0.0.1")) {
          description += "Make sure LM Studio is running with a model loaded, or enable a cloud provider in Settings.";
        } else {
          description += `Could not reach the server at ${endpoint}. Check the URL in Settings or enable a cloud provider.`;
        }

        toast({
          title: "Not Connected",
          description,
          variant: "destructive",
        });
        return;
      }

      if (agentMode === "plan") {
        return handlePlanModeGenerate(content);
      }

      if (agentMode === "discuss") {
        return handleSendMessage(content, dataModel, attachments, templateTemperature);
      }
      
      if (!autoRouting) {
        return handleSendMessage(content, dataModel, attachments, templateTemperature);
      }

      const classification = classifyRequest(content);
      setDetectedIntent(classification.intent);
      
      const hasExistingCode = !!(activeProject?.generatedCode || streamingCode);
      const usePlanner = shouldUsePlanner(content, hasExistingCode);

      if (dreamTeamSettings.enabled && dreamTeamSettings.pauseOnMajorDecisions && usePlanner) {
        setPendingGeneration({
          content,
          dataModel,
          usePlanner: true,
        });
        
        await startDreamTeamDiscussion(
          `New App Request: ${content.slice(0, 100)}${content.length > 100 ? "..." : ""}`,
          `User wants to build: "${content}". This is a new project request that will trigger the planner. The team should discuss the approach before proceeding.`
        );
        
        toast({
          title: "Dream Team Consultation",
          description: "Your expert advisors are reviewing the approach. Generation will continue after you respond.",
        });
        
        return;
      }

      toast({
        title: `${getIntentDescription(classification.intent)}`,
        description: `Detected ${classification.intent} intent (${Math.round(classification.confidence * 100)}% confidence)`,
      });

      const builderSettings: LLMSettings = {
        ...settings,
        ...dualModelSettings.builder,
      };

      if (usePlanner) {
        await handleCreatePlan(content, dataModel);
      } else if (classification.intent === "refine" && hasExistingCode) {
        await handleSendMessage(content, dataModel, attachments, undefined, builderSettings);
      } else {
        await handleSendMessage(content, dataModel, attachments, undefined, builderSettings);
      }
    },
    [agentMode, autoRouting, activeProject, streamingCode, handleSendMessage, handleCreatePlan, toast, dualModelSettings.builder, dreamTeamSettings, startDreamTeamDiscussion, setPendingGeneration, llmConnected, testModeActive, testModeConnected, settings.endpoint]
  );

  const handleDownload = useCallback(async () => {
    const projectName = (activeProject?.name || "my-app").replace(/[^a-z0-9]/gi, "-").toLowerCase();

    if (activeProject?.generatedFiles && activeProject.generatedFiles.length > 0) {
      const zip = new JSZip();
      
      for (const file of activeProject.generatedFiles) {
        zip.file(file.path, file.content);
      }
      
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectName}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      trackEvent("code_downloaded", activeProject.id, {
        type: "zip",
        fileCount: activeProject.generatedFiles.length,
      });

      toast({
        title: "Project Downloaded!",
        description: "Extract the ZIP and follow the README to run your app.",
      });
      return;
    }

    const codeToDownload = activeProject?.generatedCode || streamingCode;
    if (!codeToDownload) return;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${activeProject?.name || "My App"}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; }
    * { box-sizing: border-box; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel">
    ${codeToDownload}
  </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (activeProject?.id) {
      trackEvent("code_downloaded", activeProject.id, {
        type: "html",
        codeLength: codeToDownload.length,
      });
    }

    toast({
      title: "Downloaded!",
      description: "Open the HTML file in any browser to run your app.",
    });
  }, [activeProject, streamingCode, toast]);

  const handleRetryFromError = useCallback((prompt?: string) => {
    if (prompt) {
      handleIntelligentGenerate(prompt);
    } else if (lastError?.prompt) {
      handleIntelligentGenerate(lastError.prompt);
    }
    setLastError(null);
  }, [handleIntelligentGenerate, lastError]);

  return {
    handlePlanModeGenerate,
    handleIntelligentGenerate,
    handleDownload,
    handleRetryFromError,
  };
}
