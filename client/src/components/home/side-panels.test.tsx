import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { SidePanels } from "./side-panels";
import { WorkspaceProvider, type WorkspaceState } from "@/contexts/workspace-context";

vi.mock("@/components/file-explorer", () => ({
  FileExplorer: () => <div data-testid="file-explorer" />,
}));

vi.mock("@/components/database-panel", () => ({
  DatabasePanel: () => <div data-testid="database-panel" />,
}));

vi.mock("@/components/ai-insights-panel", () => ({
  AIInsightsPanel: () => <div data-testid="ai-insights" />,
}));

vi.mock("@/components/self-testing-panel", () => ({
  SelfTestingPanel: () => <div data-testid="self-testing" />,
}));

vi.mock("@/components/smart-model-settings", () => ({
  SmartModelSettings: () => <div data-testid="smart-model" />,
}));

vi.mock("@/components/parallel-execution-panel", () => ({
  ParallelExecutionPanel: () => <div data-testid="parallel-execution" />,
}));

vi.mock("@/components/intelligence-dashboard-panel", () => ({
  IntelligenceDashboardPanel: () => <div data-testid="intelligence-dashboard" />,
}));

vi.mock("@/components/project-team-panel", () => ({
  ProjectTeamPanel: () => <div data-testid="project-team" />,
}));

vi.mock("@/components/image-import-dialog", () => ({
  ImageImportDialog: () => <div data-testid="image-import" />,
}));

vi.mock("@/components/hooks-config-dialog", () => ({
  HooksConfigDialog: () => <div data-testid="hooks-config" />,
}));

describe("SidePanels", () => {
  const defaultProps: any = {
    showFileExplorer: false,
    showDatabasePanel: false,
    showAIInsights: false,
    showSelfTesting: false,
    showSmartModel: false,
    showParallelExecution: false,
    showIntelligenceDashboard: false,
    showImageImport: false,
    showHooksConfig: false,
    setPanel: vi.fn(),
    activeProjectId: null,
    activeProject: null,
    projects: [],
    settings: { endpoint: "", model: "", temperature: 0.7, useDualModels: false, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true },
    selectedFile: null,
    setSelectedFile: vi.fn(),
    isGenerating: false,
    isPlanning: false,
    streamingCode: "",
    dreamTeamSettings: { enabled: false },
    startDreamTeamDiscussion: vi.fn(),
    toast: vi.fn(),
  };
  const renderPanels = (overrides: Record<string, unknown> = {}) => {
    const state = { ...defaultProps, ...overrides };
    return render(
      <WorkspaceProvider value={{ ...state, panels: state } as WorkspaceState}>
        <SidePanels />
      </WorkspaceProvider>
    );
  };

  it("renders without crashing", () => {
    const { container } = renderPanels();
    expect(container).toBeTruthy();
  });

  it("shows file explorer sheet when open", () => {
    renderPanels({ showFileExplorer: true });
    expect(screen.getByText("Files")).toBeInTheDocument();
  });

  it("shows database explorer sheet when open", () => {
    renderPanels({ showDatabasePanel: true });
    expect(screen.getByText("Database Explorer")).toBeInTheDocument();
  });

  it("shows no files message when no generated files", () => {
    renderPanels({ showFileExplorer: true });
    expect(screen.getByText("No files generated yet")).toBeInTheDocument();
  });
});
