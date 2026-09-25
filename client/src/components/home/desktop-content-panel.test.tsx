import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DesktopContentPanel } from "./desktop-content-panel";

let mockWorkspace: any;

vi.mock("@/contexts/workspace-context", () => ({
  useWorkspace: () => mockWorkspace,
}));

vi.mock("@/components/preview-panel", () => ({
  PreviewPanel: () => <div data-testid="preview-panel" />,
}));

vi.mock("@/components/generation-wizard", () => ({
  GenerationWizard: () => <div data-testid="generation-wizard" />,
}));

vi.mock("@/components/plan-review-panel", () => ({
  PlanReviewPanel: () => <div data-testid="plan-review" />,
}));

vi.mock("@/components/dream-team-full-panel", () => ({
  DreamTeamFullPanel: () => <div data-testid="dream-team-panel" />,
}));

vi.mock("@/components/plan-build-mode-toggle", () => ({
  PlanModeInfo: () => <div data-testid="plan-mode-info" />,
  DiscussModeInfo: () => <div data-testid="discuss-mode-info" />,
}));

vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: vi.fn() },
}));

describe("DesktopContentPanel", () => {
  beforeEach(() => {
    mockWorkspace = {
      centerTab: "preview" as const,
      setCenterTab: vi.fn(),
      displayCode: "",
      isGenerating: false,
      isPlanning: false,
      isBuilding: false,
      isApproving: false,
      generationPhase: null,
      activeProject: undefined,
      activeProjectId: null,
      agentMode: "build" as const,
      isFeatureVisible: () => true,
      activeDiscussion: null,
      llmConnected: true,
      checkConnection: vi.fn(),
      settings: { endpoint: "", model: "", temperature: 0.7, useDualModels: false, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true },
      dreamTeamSettings: { enabled: false, models: [], strategy: "round-robin" as const },
      discussionHistory: [],
      isDiscussionGenerating: false,
      handleIntelligentGenerate: vi.fn(),
      handleApprovePlan: vi.fn(),
      handleRejectPlan: vi.fn(),
      handleStartBuild: vi.fn(),
      handleDownload: vi.fn(),
      handleSendMessage: vi.fn(),
      handleDreamTeamResponse: vi.fn(),
      setStreamingCode: vi.fn(),
      streamingCode: "",
      livePreviewEnabled: false,
      setLivePreviewEnabled: vi.fn(),
      targetedPatch: null,
      setTargetedPatch: vi.fn(),
    };
  });

  it("renders preview tab button", () => {
    render(<DesktopContentPanel />);
    expect(screen.getByTestId("button-tab-preview")).toBeInTheDocument();
  });

  it("renders preview text in tab", () => {
    render(<DesktopContentPanel />);
    expect(screen.getByText("Preview")).toBeInTheDocument();
  });

  it("shows generation wizard when no content", () => {
    render(<DesktopContentPanel />);
    expect(screen.getByTestId("generation-wizard")).toBeInTheDocument();
  });

  it("shows preview panel when code exists", () => {
    mockWorkspace.displayCode = "<html></html>";
    render(<DesktopContentPanel />);
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
  });

  it("keeps a completed brief reachable without hiding the working preview by default", () => {
    mockWorkspace.displayCode = "working code";
    mockWorkspace.activeProjectId = "proj-1";
    mockWorkspace.activeProject = {
      id: "proj-1",
      plan: { id: "plan-1", status: "completed", brief: { version: 1 } },
    };
    render(<DesktopContentPanel />);
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review brief" }));
    expect(screen.getByTestId("plan-review")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview existing app" }));
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
  });

  it("switches tabs on click", () => {
    render(<DesktopContentPanel />);
    fireEvent.click(screen.getByTestId("button-tab-console"));
    expect(mockWorkspace.setCenterTab).toHaveBeenCalledWith("console");
  });

  it("shows centered empty state on console tab with no output", () => {
    mockWorkspace.displayCode = "<html></html>";
    mockWorkspace.centerTab = "console";
    render(<DesktopContentPanel />);
    expect(screen.getByText("No console output yet")).toBeInTheDocument();
  });
});
