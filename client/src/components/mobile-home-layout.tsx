import { DreamTeamFullPanel } from "@/components/dream-team-full-panel";
import { MobileTabBar, type MobileTab } from "@/components/mobile-tab-bar";
import { MobileToolsPanel } from "@/components/mobile-tools-panel";
import { HomeHeader } from "@/components/home-header";
import { ConnectionStatusBanner } from "@/components/connection-status-banner";
import { useWorkspace } from "@/contexts/workspace-context";
import { SuccessCelebration } from "@/components/success-celebration";
import { type PlanTask } from "@/components/plan-mode-task-list";
import { type AgentMode } from "@/components/plan-build-mode-toggle";
import { type TaskItem } from "@/components/task-progress-panel";
import { KeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { CommandPalette } from "@/components/command-palette";
import { useToast } from "@/hooks/use-toast";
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
import { Globe } from "lucide-react";
import type { Project, LLMSettings, DataModel, DreamTeamSettings as DreamTeamSettingsType, DreamTeamDiscussion, GeneratedFile } from "@shared/schema";
import type { Attachment } from "@/hooks/use-file-attachments";
import type { Action } from "@/components/action-group-row";
import { MobileChatView } from "@/components/mobile/mobile-chat-view";
import { MobilePreviewView } from "@/components/mobile/mobile-preview-view";
import { MobileSheetPanels } from "@/components/mobile/mobile-sheet-panels";

export interface MobileHomeLayoutProps {
  activeProject: Project | undefined;
  activeProjectId: string;
  projects: Array<{
    id: string;
    name: string;
    description?: string;
    createdAt: number;
    updatedAt: number;
    messageCount: number;
    fileCount: number;
    hasCode: boolean;
  }>;
  testModeActive: boolean;
  testModeConnected: boolean;
  llmConnected: boolean | null;
  isGenerating: boolean;
  isPlanning: boolean;
  isBuilding: boolean;
  isApproving: boolean | null;
  createProject: () => void;
  shortcutsDialogOpen: boolean;
  setShortcutsDialogOpen: (open: boolean) => void;
  swipeHandlers: Record<string, any>;
  mobileTab: MobileTab;
  handleMobileTabChange: (tab: MobileTab) => void;
  lastError: { message: string; prompt?: string } | null;
  handleRetryFromError: (prompt?: string) => void;
  checkConnection: () => void;
  settings: LLMSettings;
  setSettings: (settings: LLMSettings) => void;
  orchestratorThinking: { model: string; content: string } | null;
  orchestratorPhase: string | null;
  dreamTeamExpanded: boolean;
  setDreamTeamExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  generationPhase: string | null;
  streamingCode: string;
  setStreamingCode: (code: string) => void;
  orchestratorTasks: {
    tasks: TaskItem[];
    completedCount: number;
    totalCount: number;
  };
  planTasks: PlanTask[];
  setPlanTasks: (tasks: PlanTask[]) => void;
  handleStartBuildingFromPlan: (tasks: PlanTask[], projectId?: string) => void;
  planSummary: string;
  setPlanSummary: (summary: string) => void;
  planArchitecture: string;
  setPlanArchitecture: (arch: string) => void;
  currentPlanTaskIndex: number;
  agentMode: AgentMode;
  setAgentMode: (mode: AgentMode) => void;
  currentActions: Action[];
  handleIntelligentGenerate: (content: string, dataModel?: DataModel, attachments?: Attachment[], templateTemperature?: number) => void;
  handleSendMessage: (content: string, dataModel?: DataModel, attachments?: Attachment[], templateTemperature?: number, overrideSettings?: LLMSettings) => void;
  queueStatus: any;
  discussionHistory: DreamTeamDiscussion[];
  dreamTeamSettings: DreamTeamSettingsType;
  activeDiscussion: DreamTeamDiscussion | null;
  handleDreamTeamResponse: (response: string) => void;
  isDiscussionGenerating: boolean;
  displayCode: string;
  handleApprovePlan: () => void;
  handleRejectPlan: () => void;
  handleStartBuild: () => void;
  handleDownload: () => void;
  showFileExplorer: boolean;
  showDatabasePanel: boolean;
  showAIInsights: boolean;
  showSelfTesting: boolean;
  showSmartModel: boolean;
  showParallelExecution: boolean;
  showIntelligenceDashboard: boolean;
  showImageImport: boolean;
  showHomeSettings: boolean;
  togglePanel: (panel: "showFileExplorer" | "showDatabasePanel" | "showAIInsights" | "showSelfTesting" | "showSmartModel" | "showImageImport" | "showHomeSettings" | "showQuickUndo" | "showHooksConfig" | "showFeatureManifest" | "showBuildProgress" | "showProjectDashboard" | "showParallelExecution" | "showIntelligenceDashboard") => void;
  setPanel: (panel: "showFileExplorer" | "showDatabasePanel" | "showAIInsights" | "showSelfTesting" | "showSmartModel" | "showImageImport" | "showHomeSettings" | "showQuickUndo" | "showHooksConfig" | "showFeatureManifest" | "showBuildProgress" | "showProjectDashboard" | "showParallelExecution" | "showIntelligenceDashboard", value: boolean) => void;
  selectedFile: GeneratedFile | null;
  setSelectedFile: (file: GeneratedFile | null) => void;
  showCelebration: boolean;
  setShowCelebration: (show: boolean) => void;
  webSearchPermissionPending: { message: string; needsApiKey?: boolean; pendingContent?: string } | null;
  setWebSearchPermissionPending: (pending: any) => void;
  startDreamTeamDiscussion: (title: string, context: string) => void;
  toggleTheme: () => void;
  isDarkMode: boolean;
  navigate: (path: string) => void;
  setActiveProjectId: (id: string | null) => void;
  previewReady: boolean;
}

export function MobileHomeLayout({
  activeProject,
  activeProjectId,
  projects,
  testModeActive,
  testModeConnected,
  llmConnected,
  isGenerating,
  isPlanning,
  isBuilding,
  isApproving,
  createProject,
  shortcutsDialogOpen,
  setShortcutsDialogOpen,
  swipeHandlers,
  mobileTab,
  handleMobileTabChange,
  lastError,
  handleRetryFromError,
  checkConnection,
  settings,
  setSettings,
  orchestratorThinking,
  orchestratorPhase,
  dreamTeamExpanded,
  setDreamTeamExpanded,
  generationPhase,
  streamingCode,
  setStreamingCode,
  orchestratorTasks,
  planTasks,
  setPlanTasks,
  handleStartBuildingFromPlan,
  planSummary,
  setPlanSummary,
  planArchitecture,
  setPlanArchitecture,
  currentPlanTaskIndex,
  agentMode,
  setAgentMode,
  currentActions,
  handleIntelligentGenerate,
  handleSendMessage,
  queueStatus,
  discussionHistory,
  dreamTeamSettings,
  activeDiscussion,
  handleDreamTeamResponse,
  isDiscussionGenerating,
  displayCode,
  handleApprovePlan,
  handleRejectPlan,
  handleStartBuild,
  handleDownload,
  showFileExplorer,
  showDatabasePanel,
  showAIInsights,
  showSelfTesting,
  showSmartModel,
  showParallelExecution,
  showIntelligenceDashboard,
  showImageImport,
  showHomeSettings,
  togglePanel,
  setPanel,
  selectedFile,
  setSelectedFile,
  showCelebration,
  setShowCelebration,
  webSearchPermissionPending,
  setWebSearchPermissionPending,
  startDreamTeamDiscussion,
  toggleTheme,
  isDarkMode,
  navigate,
  setActiveProjectId,
  previewReady,
}: MobileHomeLayoutProps) {
  const { toast } = useToast();
  const w = useWorkspace();

  return (
    <div className="flex flex-col h-[100dvh] w-full" data-testid="mobile-layout">
      <HomeHeader />
      <ConnectionStatusBanner
        connectionState={w.connectionState}
        activeProvider={w.activeProvider}
        wasReconnected={w.wasReconnected}
        dismissReconnected={w.dismissReconnected}
        onRetry={w.checkConnection}
        testModeActive={w.testModeActive}
        testModeConnected={w.testModeConnected}
      />

      <div className="flex-1 overflow-hidden" style={{ paddingBottom: "calc(4rem + env(safe-area-inset-bottom, 0px))" }} {...swipeHandlers}>
        {mobileTab === "chat" && (
          <MobileChatView
            activeProject={activeProject}
            activeProjectId={activeProjectId}
            isGenerating={isGenerating}
            isPlanning={isPlanning}
            isBuilding={isBuilding}
            lastError={lastError}
            handleRetryFromError={handleRetryFromError}
            checkConnection={checkConnection}
            settings={settings}
            orchestratorThinking={orchestratorThinking}
            orchestratorPhase={orchestratorPhase}
            dreamTeamExpanded={dreamTeamExpanded}
            setDreamTeamExpanded={setDreamTeamExpanded}
            generationPhase={generationPhase}
            streamingCode={streamingCode}
            orchestratorTasks={orchestratorTasks}
            planTasks={planTasks}
            setPlanTasks={setPlanTasks}
            handleStartBuildingFromPlan={handleStartBuildingFromPlan}
            planSummary={planSummary}
            setPlanSummary={setPlanSummary}
            planArchitecture={planArchitecture}
            setPlanArchitecture={setPlanArchitecture}
            currentPlanTaskIndex={currentPlanTaskIndex}
            agentMode={agentMode}
            setAgentMode={setAgentMode}
            currentActions={currentActions}
            handleIntelligentGenerate={handleIntelligentGenerate}
            llmConnected={llmConnected}
            queueStatus={queueStatus}
            discussionHistory={discussionHistory}
            dreamTeamSettings={dreamTeamSettings}
            handleMobileTabChange={handleMobileTabChange}
          />
        )}

        {mobileTab === "preview" && (
          <MobilePreviewView
            activeProject={activeProject}
            activeProjectId={activeProjectId}
            isGenerating={isGenerating}
            isPlanning={isPlanning}
            isBuilding={isBuilding}
            isApproving={isApproving}
            displayCode={displayCode}
            generationPhase={generationPhase}
            streamingCode={streamingCode}
            setStreamingCode={setStreamingCode}
            settings={settings}
            handleSendMessage={handleSendMessage}
            handleApprovePlan={handleApprovePlan}
            handleRejectPlan={handleRejectPlan}
            handleStartBuild={handleStartBuild}
            handleDownload={handleDownload}
          />
        )}

        {mobileTab === "team" && (
          <div className="flex flex-col h-full" data-testid="mobile-team-view">
            <DreamTeamFullPanel
              settings={dreamTeamSettings}
              activeDiscussion={activeDiscussion}
              discussionHistory={discussionHistory}
              onUserResponse={handleDreamTeamResponse}
              isGenerating={isDiscussionGenerating}
            />
          </div>
        )}

        {mobileTab === "tools" && (
          <MobileToolsPanel
            llmConnected={llmConnected ?? false}
            testModeConnected={testModeConnected}
            isGenerating={isGenerating}
            isPlanning={isPlanning}
            activeProjectId={activeProjectId}
            onOpenFiles={() => togglePanel('showFileExplorer')}
            onOpenDatabase={() => togglePanel('showDatabasePanel')}
            onOpenAIInsights={() => togglePanel('showAIInsights')}
            onOpenSelfTesting={() => togglePanel('showSelfTesting')}
            onOpenSmartModel={() => togglePanel('showSmartModel')}
            onOpenImageImport={() => setPanel('showImageImport', true)}
            onOpenSettings={() => setPanel('showHomeSettings', true)}
            onCheckConnection={checkConnection}
            onNavigateHome={() => setActiveProjectId(null)}
            onNavigateAnalytics={() => navigate("/analytics")}
            onNavigateKnowledgeBase={() => navigate(`/knowledge-base/${activeProjectId}`)}
            onNavigateBusinessHub={() => navigate(`/business-hub/${activeProjectId}`)}
          />
        )}
      </div>

      <MobileTabBar
        activeTab={mobileTab}
        onTabChange={handleMobileTabChange}
        hasCode={!!displayCode}
        isGenerating={isGenerating}
        hasActiveDiscussion={!!activeDiscussion}
        previewReady={previewReady && mobileTab !== "preview"}
      />

      <MobileSheetPanels
        activeProject={activeProject}
        activeProjectId={activeProjectId}
        isGenerating={isGenerating}
        isPlanning={isPlanning}
        streamingCode={streamingCode}
        showFileExplorer={showFileExplorer}
        showDatabasePanel={showDatabasePanel}
        showAIInsights={showAIInsights}
        showSelfTesting={showSelfTesting}
        showSmartModel={showSmartModel}
        showParallelExecution={showParallelExecution}
        showIntelligenceDashboard={showIntelligenceDashboard}
        showImageImport={showImageImport}
        setPanel={setPanel}
        selectedFile={selectedFile}
        setSelectedFile={setSelectedFile}
        onDesignPromptReady={(prompt) => w.setPromptEnhancerInput(prompt)}
      />

      <SuccessCelebration show={showCelebration} onComplete={() => setShowCelebration(false)} />

      <AlertDialog
        open={!!webSearchPermissionPending}
        onOpenChange={(open) => !open && setWebSearchPermissionPending(null)}
      >
        <AlertDialogContent className="max-w-[calc(100vw-2rem)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-emerald-500" />
              Enable Web Search?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>{webSearchPermissionPending?.message}</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setWebSearchPermissionPending(null);
                toast({ title: "Continuing without web search" });
              }}
              data-testid="button-skip-web-search-mobile"
            >
              Continue Without
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (webSearchPermissionPending?.needsApiKey) {
                  toast({ title: "Add API Key", description: "Open Settings to add your Serper.dev API key" });
                } else {
                  const newSettings = { ...settings, webSearchEnabled: true };
                  setSettings(newSettings);
                  toast({ title: "Web Search Enabled" });
                  if (webSearchPermissionPending?.pendingContent) {
                    const content = webSearchPermissionPending.pendingContent;
                    setTimeout(() => { handleSendMessage(content); }, 500);
                  }
                }
                setWebSearchPermissionPending(null);
              }}
              data-testid="button-enable-web-search-mobile"
            >
              Enable
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <KeyboardShortcutsDialog
        open={shortcutsDialogOpen}
        onOpenChange={setShortcutsDialogOpen}
      />
      <CommandPalette
        onNewProject={() => createProject()}
        onDownload={activeProject ? handleDownload : undefined}
        onOpenSettings={() => setPanel('showHomeSettings', true)}
        onOpenDreamTeam={() => {}}
        onRefreshConnection={checkConnection}
        onToggleTheme={toggleTheme}
        onConsultTeam={dreamTeamSettings.enabled && activeProject ? () => startDreamTeamDiscussion(activeProject.name, "General consultation") : undefined}
        hasActiveProject={!!activeProject}
        isGenerating={isGenerating || isPlanning}
        isDarkMode={isDarkMode}
      />
    </div>
  );
}
