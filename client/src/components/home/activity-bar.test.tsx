import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ActivityBar } from "./activity-bar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkspaceProvider, type WorkspaceState } from "@/contexts/workspace-context";

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: () => <div data-testid="theme-toggle" />,
}));

describe("ActivityBar", () => {
  const defaultProps = {
    isFeatureVisible: () => true,
    showFileExplorer: false,
    showDatabasePanel: false,
    showBuildProgress: false,
    showSelfTesting: false,
    showFeatureManifest: false,
    showProjectDashboard: false,
    showAIInsights: false,
    showIntelligenceDashboard: false,
    showParallelExecution: false,
    showSmartModel: false,
    showImageImport: false,
    showHooksConfig: false,
    togglePanel: vi.fn(),
    setPanel: vi.fn(),
    setActiveProjectId: vi.fn(),
    llmConnected: true,
    testModeConnected: false,
    health: null,
    checkConnection: vi.fn(),
    isGenerating: false,
    isPlanning: false,
  };
  const renderBar = (overrides: Partial<typeof defaultProps> = {}) => {
    const state = { ...defaultProps, ...overrides };
    return render(
      <WorkspaceProvider value={{ ...state, appErrors: [], panels: state } as unknown as WorkspaceState}>
        <TooltipProvider><ActivityBar /></TooltipProvider>
      </WorkspaceProvider>
    );
  };

  it("renders home button", () => {
    renderBar();
    expect(screen.getByTestId("button-strip-home")).toBeInTheDocument();
  });

  it("renders file explorer button", () => {
    renderBar();
    expect(screen.getByTestId("button-strip-files")).toBeInTheDocument();
  });

  it("calls setActiveProjectId when home is clicked", () => {
    renderBar();
    fireEvent.click(screen.getByTestId("button-strip-home"));
    expect(defaultProps.setActiveProjectId).toHaveBeenCalledWith(null);
  });

  it("calls togglePanel when file explorer is clicked", () => {
    renderBar();
    fireEvent.click(screen.getByTestId("button-strip-files"));
    expect(defaultProps.togglePanel).toHaveBeenCalledWith("showFileExplorer");
  });

  it("shows connected indicator when LLM is connected", () => {
    renderBar();
    expect(screen.getByTestId("indicator-strip-connected")).toBeInTheDocument();
  });

  it("shows reconnect button when disconnected", () => {
    renderBar({ llmConnected: false });
    expect(screen.getByTestId("button-strip-reconnect")).toBeInTheDocument();
  });

  it("renders theme toggle", () => {
    renderBar();
    expect(screen.getByTestId("theme-toggle")).toBeInTheDocument();
  });
});
