import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { HomeNoProject } from "./home-no-project";
import { WorkspaceProvider, type WorkspaceState } from "@/contexts/workspace-context";

vi.mock("@/components/home-screen", () => ({
  HomeScreen: (props: any) => (
    <div data-testid="home-screen">
      <button data-testid="button-create" onClick={props.onCreateProject}>Create</button>
    </div>
  ),
}));

vi.mock("@/components/command-palette", () => ({
  CommandPalette: () => <div data-testid="command-palette" />,
}));

vi.mock("@/components/home/home-settings-dialog", () => ({
  HomeSettingsDialog: ({ open }: any) => open ? <div data-testid="settings-dialog" /> : null,
}));

vi.mock("@/components/hooks-config-dialog", () => ({
  HooksConfigDialog: ({ open }: any) => open ? <div data-testid="hooks-config" /> : null,
}));

vi.mock("@/components/feature-manifest-panel", () => ({
  FeatureManifestPanel: ({ open }: any) => open ? <div data-testid="feature-manifest" /> : null,
}));

vi.mock("@/components/build-progress-panel", () => ({
  BuildProgressPanel: ({ open }: any) => open ? <div data-testid="build-progress" /> : null,
}));

vi.mock("@/components/project-dashboard-panel", () => ({
  ProjectDashboardPanel: ({ open }: any) => open ? <div data-testid="project-dashboard" /> : null,
}));

describe("HomeNoProject", () => {
  const defaultProps: any = {
    projects: [],
    createProject: vi.fn(),
    setActiveProjectId: vi.fn(),
    setAgentMode: vi.fn(),
    handleIntelligentGenerate: vi.fn(),
    isGenerating: false,
    isPlanning: false,
    llmConnected: true,
    testModeActive: false,
    testModeConnected: false,
    showHomeSettings: false,
    showHooksConfig: false,
    showFeatureManifest: false,
    showBuildProgress: false,
    showProjectDashboard: false,
    setPanel: vi.fn(),
    settings: { endpoint: "", model: "", temperature: 0.7, useDualModels: false, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true },
    setSettings: vi.fn(),
    checkConnection: vi.fn(),
    toggleTheme: vi.fn(),
    isDarkMode: false,
    navigate: vi.fn(),
    toast: vi.fn(),
    activeProjectId: null,
  };
  const renderHome = (props = defaultProps) => render(
    <WorkspaceProvider value={{
      connectionState: "disconnected",
      activeProvider: null,
      wasReconnected: false,
      dismissReconnected: vi.fn(),
      checkConnection: defaultProps.checkConnection,
      testModeActive: false,
      testModeConnected: false,
      activeProjectId: null,
      settings: props.settings,
      setSettings: props.setSettings,
      toast: props.toast,
      panels: {
        showHomeSettings: props.showHomeSettings,
        showHooksConfig: props.showHooksConfig,
        showFeatureManifest: props.showFeatureManifest,
        showBuildProgress: props.showBuildProgress,
        showProjectDashboard: props.showProjectDashboard,
        setPanel: props.setPanel,
      },
    } as unknown as WorkspaceState}>
      <HomeNoProject {...props} />
    </WorkspaceProvider>
  );

  it("renders home screen", () => {
    renderHome();
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();
  });

  it("renders command palette", () => {
    renderHome();
    expect(screen.getByTestId("command-palette")).toBeInTheDocument();
  });

  it("shows settings dialog when showHomeSettings is true", () => {
    renderHome({ ...defaultProps, showHomeSettings: true });
    expect(screen.getByTestId("settings-dialog")).toBeInTheDocument();
  });

  it("hides settings dialog when showHomeSettings is false", () => {
    renderHome();
    expect(screen.queryByTestId("settings-dialog")).not.toBeInTheDocument();
  });
});
