import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MobileChatView } from "./mobile-chat-view";

vi.mock("@/components/chat-panel", () => ({
  ChatPanel: () => <div data-testid="chat-panel" />,
}));

vi.mock("@/components/ai-thinking-panel", () => ({
  AIThinkingPanel: () => <div data-testid="ai-thinking" />,
}));

vi.mock("@/components/dream-team-thinking-tab", () => ({
  DreamTeamThinkingTab: () => <div data-testid="dream-team-thinking" />,
}));

vi.mock("@/components/smart-error-recovery", () => ({
  SmartErrorRecovery: ({ error }: any) => <div data-testid="error-recovery">{error}</div>,
}));

vi.mock("@/components/plan-mode-task-list", () => ({
  PlanModeTaskList: () => <div data-testid="plan-task-list" />,
  PlanProgress: () => <div data-testid="plan-progress" />,
}));

vi.mock("@/components/plan-build-mode-toggle", () => ({
  PlanModeInfo: () => <div data-testid="plan-mode-info" />,
  DiscussModeInfo: () => <div data-testid="discuss-mode-info" />,
}));

vi.mock("@/components/task-progress-panel", () => ({
  TaskProgressPanel: () => <div data-testid="task-progress" />,
}));

describe("MobileChatView", () => {
  const defaultProps: any = {
    activeProject: undefined,
    activeProjectId: "proj-1",
    isGenerating: false,
    isPlanning: false,
    isBuilding: false,
    lastError: null,
    handleRetryFromError: vi.fn(),
    checkConnection: vi.fn(),
    settings: { useDualModels: false, endpoint: "", model: "", temperature: 0.7, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true },
    orchestratorThinking: null,
    orchestratorPhase: null,
    dreamTeamExpanded: false,
    setDreamTeamExpanded: vi.fn(),
    generationPhase: null,
    streamingCode: "",
    orchestratorTasks: { tasks: [], completedCount: 0, totalCount: 0 },
    planTasks: [],
    setPlanTasks: vi.fn(),
    handleStartBuildingFromPlan: vi.fn(),
    planSummary: "",
    setPlanSummary: vi.fn(),
    planArchitecture: "",
    setPlanArchitecture: vi.fn(),
    currentPlanTaskIndex: -1,
    agentMode: "build" as const,
    setAgentMode: vi.fn(),
    currentActions: [],
    handleIntelligentGenerate: vi.fn(),
    llmConnected: true,
    queueStatus: null,
    discussionHistory: [],
    dreamTeamSettings: { enabled: false, models: [], strategy: "round-robin" as const },
    handleMobileTabChange: vi.fn(),
  };

  it("renders mobile chat view container", () => {
    render(<MobileChatView {...defaultProps} />);
    expect(screen.getByTestId("mobile-chat-view")).toBeInTheDocument();
  });

  it("renders chat panel", () => {
    render(<MobileChatView {...defaultProps} />);
    expect(screen.getByTestId("chat-panel")).toBeInTheDocument();
  });

  it("shows error recovery when there is an error", () => {
    render(<MobileChatView {...defaultProps} lastError={{ message: "Connection failed" }} />);
    expect(screen.getByTestId("error-recovery")).toBeInTheDocument();
    expect(screen.getByText("Connection failed")).toBeInTheDocument();
  });

  it("hides error recovery when generating", () => {
    render(<MobileChatView {...defaultProps} lastError={{ message: "Error" }} isGenerating={true} />);
    expect(screen.queryByTestId("error-recovery")).not.toBeInTheDocument();
  });

  it("shows plan mode info when in plan mode with no tasks", () => {
    render(<MobileChatView {...defaultProps} agentMode="plan" />);
    expect(screen.getByTestId("plan-mode-info")).toBeInTheDocument();
  });

  it("shows discuss mode info when in discuss mode", () => {
    render(<MobileChatView {...defaultProps} agentMode="discuss" />);
    expect(screen.getByTestId("discuss-mode-info")).toBeInTheDocument();
  });
});
