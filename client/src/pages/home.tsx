import { useEffect, useState } from "react";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { SuccessCelebration } from "@/components/success-celebration";
import { CommandPalette } from "@/components/command-palette";
import { HomeHeader } from "@/components/home-header";
import { ConnectionStatusBanner } from "@/components/connection-status-banner";
import { KeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { HomePanelsProvider } from "@/contexts/home-panels-context";
import { GenerationProvider } from "@/contexts/generation-context";
import { WorkspaceProvider } from "@/contexts/workspace-context";
import { PromptQueueProvider } from "@/contexts/prompt-queue-context";
import { usePromptQueueExecutor } from "@/hooks/use-prompt-queue-executor";
import { MobileHomeLayout } from "@/components/mobile-home-layout";
import { ActivityBar } from "@/components/home/activity-bar";
import { WebSearchDialog } from "@/components/home/web-search-dialog";
import { SidePanels } from "@/components/home/side-panels";
import { DesktopChatPanel } from "@/components/home/desktop-chat-panel";
import { DesktopContentPanel } from "@/components/home/desktop-content-panel";
import { EnhancedErrorBoundary, NetworkErrorBoundary } from "@/components/enhanced-error-boundary";
import { HomeNoProject, HomeUtilityPanels } from "@/components/home/home-no-project";
import { GuidedPromptEnhancer } from "@/components/guided-prompt-enhancer";
import { useProjectWorkspace } from "@/hooks/use-project-workspace";

export default function Home() {
  return (
    <GenerationProvider>
      <HomePanelsProvider>
        <PromptQueueProvider>
          <HomeInner />
        </PromptQueueProvider>
      </HomePanelsProvider>
    </GenerationProvider>
  );
}

function HomeInner() {
  const w = useProjectWorkspace();
  // The compact desktop still uses two panels. Give chat enough space for
  // legible controls instead of defaulting to 30% at 768-1023px.
  const [compactDesktop, setCompactDesktop] = useState(() =>
    typeof window.matchMedia === "function" && window.matchMedia("(max-width: 1023px)").matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 1023px)");
    const sync = () => setCompactDesktop(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  usePromptQueueExecutor({
    isGenerating: w.isGenerating,
    isPlanning: w.isPlanning,
    handleIntelligentGenerate: w.handleIntelligentGenerate,
    lastGenerationError: w.lastError?.message ?? null,
  });

  if (!w.activeProjectId) {
    return (
      <WorkspaceProvider value={w}>
        <HomeNoProject
          projects={w.projects}
          createProject={() => w.createProject()}
          setActiveProjectId={w.setActiveProjectId}
          setAgentMode={w.setAgentMode}
          handleIntelligentGenerate={w.handleIntelligentGenerate}
          isGenerating={w.isGenerating}
          isPlanning={w.isPlanning}
          llmConnected={w.llmConnected}
          testModeActive={w.testModeActive}
          testModeConnected={w.testModeConnected}
          showHomeSettings={w.panels.showHomeSettings}
          showHooksConfig={w.panels.showHooksConfig}
          showFeatureManifest={w.panels.showFeatureManifest}
          showBuildProgress={w.panels.showBuildProgress}
          showProjectDashboard={w.panels.showProjectDashboard}
          setPanel={w.panels.setPanel}
          settings={w.settings}
          setSettings={w.setSettings}
          checkConnection={w.checkConnection}
          toggleTheme={w.toggleTheme}
          isDarkMode={w.isDarkMode}
          navigate={w.navigate}
          toast={w.toast}
          activeProjectId={w.activeProjectId}
        />
      </WorkspaceProvider>
    );
  }

  if (w.isMobile) {
    return (
      <WorkspaceProvider value={w}>
        <MobileHomeLayout
          activeProject={w.activeProject}
          activeProjectId={w.activeProjectId}
          projects={w.projects}
          testModeActive={w.testModeActive}
          testModeConnected={w.testModeConnected}
          llmConnected={w.llmConnected}
          isGenerating={w.isGenerating}
          isPlanning={w.isPlanning}
          isBuilding={w.isBuilding}
          isApproving={w.isApproving}
          createProject={() => w.createProject()}
          shortcutsDialogOpen={w.shortcutsDialog.open}
          setShortcutsDialogOpen={w.shortcutsDialog.setOpen}
          swipeHandlers={w.swipeHandlers}
          mobileTab={w.mobileTab}
          handleMobileTabChange={w.handleMobileTabChange}
          lastError={w.lastError}
          handleRetryFromError={w.handleRetryFromError}
          checkConnection={w.checkConnection}
          settings={w.settings}
          setSettings={w.setSettings}
          orchestratorThinking={w.orchestratorThinking}
          orchestratorPhase={w.orchestratorPhase}
          dreamTeamExpanded={w.dreamTeamExpanded}
          setDreamTeamExpanded={w.setDreamTeamExpanded}
          generationPhase={w.generationPhase}
          streamingCode={w.streamingCode}
          setStreamingCode={w.setStreamingCode}
          orchestratorTasks={w.orchestratorTasks}
          planTasks={w.planTasks}
          setPlanTasks={w.setPlanTasks}
          handleStartBuildingFromPlan={w.handleStartBuildingFromPlan}
          planSummary={w.planSummary}
          setPlanSummary={w.setPlanSummary}
          planArchitecture={w.planArchitecture}
          setPlanArchitecture={w.setPlanArchitecture}
          currentPlanTaskIndex={w.currentPlanTaskIndex}
          agentMode={w.agentMode}
          setAgentMode={w.setAgentMode}
          currentActions={w.currentActions}
          handleIntelligentGenerate={w.handleIntelligentGenerate}
          handleSendMessage={w.handleSendMessage}
          queueStatus={w.queueStatus}
          discussionHistory={w.discussionHistory}
          dreamTeamSettings={w.dreamTeamSettings}
          activeDiscussion={w.activeDiscussion}
          handleDreamTeamResponse={w.handleDreamTeamResponse}
          isDiscussionGenerating={w.isDiscussionGenerating}
          displayCode={w.displayCode}
          handleApprovePlan={w.handleApprovePlan}
          handleRejectPlan={w.handleRejectPlan}
          handleStartBuild={w.handleStartBuild}
          handleDownload={w.handleDownload}
          showFileExplorer={w.panels.showFileExplorer}
          showDatabasePanel={w.panels.showDatabasePanel}
          showAIInsights={w.panels.showAIInsights}
          showSelfTesting={w.panels.showSelfTesting}
          showSmartModel={w.panels.showSmartModel}
          showParallelExecution={w.panels.showParallelExecution}
          showIntelligenceDashboard={w.panels.showIntelligenceDashboard}
          showImageImport={w.panels.showImageImport}
          showHomeSettings={w.panels.showHomeSettings}
          togglePanel={w.panels.togglePanel}
          setPanel={w.panels.setPanel}
          selectedFile={w.selectedFile}
          setSelectedFile={w.setSelectedFile}
          showCelebration={w.showCelebration}
          setShowCelebration={w.setShowCelebration}
          webSearchPermissionPending={w.webSearchPermissionPending}
          setWebSearchPermissionPending={w.setWebSearchPermissionPending}
          startDreamTeamDiscussion={w.startDreamTeamDiscussion}
          toggleTheme={w.toggleTheme}
          isDarkMode={w.isDarkMode}
          navigate={w.navigate}
          setActiveProjectId={w.setActiveProjectId}
          previewReady={w.previewReady}
        />
      </WorkspaceProvider>
    );
  }

  return (
    <WorkspaceProvider value={w}>
      <div className="flex h-screen w-full">
        <ActivityBar />

        <div className="flex flex-col flex-1 min-w-0">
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

          <div className="flex-1 overflow-hidden relative">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel defaultSize={compactDesktop ? 42 : 30} minSize={compactDesktop ? 38 : 20} maxSize={compactDesktop ? 55 : 45}>
                <NetworkErrorBoundary
                  endpoint={w.settings?.endpoint}
                  onRetry={w.checkConnection}
                  onNavigate={w.navigate}
                  recoveryActions={{
                    onSwitchModel: () => w.navigate("/settings"),
                    onSimplifyPrompt: () => w.panels.setPanel("showPromptEnhancer", true),
                    onCheckAuth: () => w.navigate("/settings"),
                    onFreeMemory: () => w.navigate("/settings"),
                    onRetryStricterPrompt: () => {
                      w.toast?.({
                        title: "Retrying with stricter prompt",
                        description: "Forcing strict JSON-only output on this retry.",
                      });
                      w.handleRetryFromError?.(
                        "Retry the previous task with STRICT output discipline: respond with ONLY valid JSON matching the requested schema. No prose, no markdown fences, no explanations."
                      );
                    },
                    onRawTextFallback: () => {
                      try {
                        localStorage.setItem("localforge-raw-text-fallback", "1");
                      } catch {}
                      w.toast?.({
                        title: "Raw text fallback enabled",
                        description: "The next generation will accept plain text without parsing JSON.",
                      });
                      w.handleRetryFromError?.(
                        "Retry the previous task and respond in plain text only — do not attempt JSON formatting."
                      );
                    },
                  }}
                >
                <DesktopChatPanel
                  activeProject={w.activeProject}
                  activeProjectId={w.activeProjectId}
                  lastError={w.lastError}
                  isGenerating={w.isGenerating}
                  isPlanning={w.isPlanning}
                  isBuilding={w.isBuilding}
                  handleRetryFromError={w.handleRetryFromError}
                  checkConnection={w.checkConnection}
                  isFeatureVisible={w.isFeatureVisible}
                  settings={w.settings}
                  orchestratorThinking={w.orchestratorThinking}
                  orchestratorPhase={w.orchestratorPhase}
                  dreamTeamExpanded={w.dreamTeamExpanded}
                  setDreamTeamExpanded={w.setDreamTeamExpanded}
                  generationPhase={w.generationPhase}
                  streamingCode={w.streamingCode}
                  orchestratorTasks={w.orchestratorTasks}
                  parallelDAGState={w.parallelDAGState}
                  planTasks={w.planTasks}
                  setPlanTasks={w.setPlanTasks}
                  handleStartBuildingFromPlan={w.handleStartBuildingFromPlan}
                  setPlanSummary={w.setPlanSummary}
                  setPlanArchitecture={w.setPlanArchitecture}
                  planSummary={w.planSummary}
                  planArchitecture={w.planArchitecture}
                  currentPlanTaskIndex={w.currentPlanTaskIndex}
                  agentMode={w.agentMode}
                  setAgentMode={w.setAgentMode}
                  currentActions={w.currentActions}
                  handleIntelligentGenerate={w.handleIntelligentGenerate}
                  llmConnected={!!w.llmConnected}
                  queueStatus={w.queueStatus}
                  discussionHistory={w.discussionHistory}
                  dreamTeamSettings={w.dreamTeamSettings}
                  setCenterTab={w.setCenterTab}
                  isDiscussionGenerating={w.isDiscussionGenerating}
                  handleSendMessage={w.handleSendMessage}
                  externalPrompt={w.promptEnhancerInput}
                  onPromptChange={w.setPromptEnhancerInput}
                />
                </NetworkErrorBoundary>
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize={70} minSize={40}>
                <EnhancedErrorBoundary
                  context="preview"
                  onNavigate={w.navigate}
                  recoveryActions={{
                    onReconnect: w.checkConnection,
                    onSwitchModel: () => w.navigate("/settings"),
                    onSimplifyPrompt: () => w.panels.setPanel("showPromptEnhancer", true),
                    onRequestAIFix: () => w.handleRetryFromError?.(),
                    onCheckAuth: () => w.navigate("/settings"),
                    onFreeMemory: () => w.navigate("/settings"),
                    onRetryStricterPrompt: () => {
                      w.toast?.({
                        title: "Retrying with stricter prompt",
                        description: "Forcing strict JSON-only output on this retry.",
                      });
                      w.handleRetryFromError?.(
                        "Retry the previous task with STRICT output discipline: respond with ONLY valid JSON matching the requested schema. No prose, no markdown fences, no explanations."
                      );
                    },
                    onRawTextFallback: () => {
                      try {
                        localStorage.setItem("localforge-raw-text-fallback", "1");
                      } catch {}
                      w.toast?.({
                        title: "Raw text fallback enabled",
                        description: "The next generation will accept plain text without parsing JSON.",
                      });
                      w.handleRetryFromError?.(
                        "Retry the previous task and respond in plain text only — do not attempt JSON formatting."
                      );
                    },
                  }}
                >
                  <DesktopContentPanel />
                </EnhancedErrorBoundary>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        </div>

        <SuccessCelebration show={w.showCelebration} onComplete={() => w.setShowCelebration(false)} />

        <WebSearchDialog
          webSearchPermissionPending={w.webSearchPermissionPending}
          setWebSearchPermissionPending={w.setWebSearchPermissionPending}
          settings={w.settings}
          setSettings={w.setSettings}
          handleSendMessage={w.handleSendMessage}
          toast={w.toast}
        />
        <KeyboardShortcutsDialog
          open={w.shortcutsDialog.open}
          onOpenChange={w.shortcutsDialog.setOpen}
        />
        <CommandPalette
          onNewProject={() => w.createProject()}
          onDownload={w.activeProject ? w.handleDownload : undefined}
          onOpenSettings={() => {}}
          onOpenDreamTeam={() => {}}
          onRefreshConnection={w.checkConnection}
          onToggleTheme={w.toggleTheme}
          onConsultTeam={w.dreamTeamSettings.enabled && w.activeProject ? () => w.startDreamTeamDiscussion(w.activeProject!.name, "General consultation") : undefined}
          hasActiveProject={!!w.activeProject}
          isGenerating={w.isGenerating || w.isPlanning}
          isDarkMode={w.isDarkMode}
        />
        <SidePanels />
        <HomeUtilityPanels />

        <GuidedPromptEnhancer
          currentPrompt={w.promptEnhancerInput}
          onEnhancePrompt={(enhanced) => {
            w.setPromptEnhancerInput(enhanced);
            w.panels.setPanel('showPromptEnhancer', false);
          }}
          onSelectTemplate={(template) => {
            w.handleIntelligentGenerate(template);
            w.panels.setPanel('showPromptEnhancer', false);
          }}
          isVisible={w.panels.showPromptEnhancer}
          onClose={() => w.panels.setPanel('showPromptEnhancer', false)}
        />
      </div>
    </WorkspaceProvider>
  );
}
