import { HomeScreen } from "@/components/home-screen";
import { CommandPalette } from "@/components/command-palette";
import { ConnectionStatusBanner } from "@/components/connection-status-banner";
import { HomeSettingsDialog } from "@/components/home/home-settings-dialog";
import { HooksConfigDialog } from "@/components/hooks-config-dialog";
import { FeatureManifestPanel } from "@/components/feature-manifest-panel";
import { BuildProgressPanel } from "@/components/build-progress-panel";
import { ProjectDashboardPanel } from "@/components/project-dashboard-panel";
import { useWorkspace } from "@/contexts/workspace-context";
import type { AgentMode } from "@/components/plan-build-mode-toggle";
import type { LLMSettings, DataModel } from "@shared/schema";
import type { Attachment } from "@/hooks/use-file-attachments";

interface HomeNoProjectProps {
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
  createProject: () => void;
  setActiveProjectId: (id: string | null) => void;
  setAgentMode: (mode: AgentMode) => void;
  handleIntelligentGenerate: (content: string, dataModel?: DataModel, attachments?: Attachment[], templateTemperature?: number) => Promise<void>;
  isGenerating: boolean;
  isPlanning: boolean;
  llmConnected: boolean | null;
  testModeActive: boolean;
  testModeConnected: boolean;
  showHomeSettings: boolean;
  showHooksConfig: boolean;
  showFeatureManifest: boolean;
  showBuildProgress: boolean;
  showProjectDashboard: boolean;
  setPanel: (panel: string, value: boolean) => void;
  settings: LLMSettings;
  setSettings: (settings: LLMSettings) => void;
  checkConnection: () => void;
  toggleTheme: () => void;
  isDarkMode: boolean;
  navigate: (path: string) => void;
  toast: (opts: any) => void;
  activeProjectId: string | null;
}

export function HomeNoProject({
  projects,
  createProject,
  setActiveProjectId,
  setAgentMode,
  handleIntelligentGenerate,
  isGenerating,
  isPlanning,
  llmConnected,
  testModeActive,
  testModeConnected,
  showHomeSettings,
  showHooksConfig,
  showFeatureManifest,
  showBuildProgress,
  showProjectDashboard,
  setPanel,
  settings,
  setSettings,
  checkConnection,
  toggleTheme,
  isDarkMode,
  navigate,
  toast,
  activeProjectId,
}: HomeNoProjectProps) {
  const w = useWorkspace();

  return (
    <>
      <ConnectionStatusBanner
        connectionState={w.connectionState}
        activeProvider={w.activeProvider}
        wasReconnected={w.wasReconnected}
        dismissReconnected={w.dismissReconnected}
        onRetry={w.checkConnection}
        testModeActive={w.testModeActive}
        testModeConnected={w.testModeConnected}
      />
      <HomeScreen
        projects={projects}
        onCreateProject={createProject}
        onSelectProject={(id) => setActiveProjectId(id)}
        onGenerate={(prompt) => {
          handleIntelligentGenerate(prompt);
        }}
        isGenerating={isGenerating || isPlanning}
        isConnected={llmConnected || testModeConnected}
        testModeActive={testModeActive}
        testModeConnected={testModeConnected}
        onOpenSettings={() => setPanel('showHomeSettings', true)}
        onNavigateAnalytics={() => navigate("/analytics")}
      />
      <CommandPalette
        onNewProject={createProject}
        onDownload={undefined}
        onOpenSettings={() => setPanel('showHomeSettings', true)}
        onOpenDreamTeam={() => {}}
        onRefreshConnection={checkConnection}
        onToggleTheme={toggleTheme}
        onConsultTeam={undefined}
        hasActiveProject={false}
        isGenerating={isGenerating || isPlanning}
        isDarkMode={isDarkMode}
      />
      <HomeUtilityPanels />
    </>
  );
}

export function HomeUtilityPanels() {
  const w = useWorkspace();
  return (
    <>
      <HomeSettingsDialog
        open={w.panels.showHomeSettings}
        onOpenChange={(v) => w.panels.setPanel('showHomeSettings', v)}
        settings={w.settings}
        setSettings={w.setSettings}
        checkConnection={w.checkConnection}
        toast={w.toast}
      />
      {!w.activeProjectId && (
        <HooksConfigDialog
          open={w.panels.showHooksConfig}
          onOpenChange={(v) => w.panels.setPanel('showHooksConfig', v)}
          projectId={w.activeProjectId}
        />
      )}
      <FeatureManifestPanel
        open={w.panels.showFeatureManifest}
        onOpenChange={(v) => w.panels.setPanel('showFeatureManifest', v)}
        projectId={w.activeProjectId}
      />
      <BuildProgressPanel
        open={w.panels.showBuildProgress}
        onOpenChange={(v) => w.panels.setPanel('showBuildProgress', v)}
        projectId={w.activeProjectId}
      />
      <ProjectDashboardPanel
        open={w.panels.showProjectDashboard}
        onOpenChange={(v) => w.panels.setPanel('showProjectDashboard', v)}
        projectId={w.activeProjectId}
      />
    </>
  );
}
