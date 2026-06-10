import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DesktopChatPanel } from "./desktop-chat-panel";

function renderPanel(props: any) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <DesktopChatPanel {...props} />
    </QueryClientProvider>,
  );
}

vi.mock("@/components/chat-panel", () => ({
  ChatPanel: () => <div data-testid="chat-panel" />,
}));

vi.mock("@/components/smart-error-recovery", () => ({
  SmartErrorRecovery: ({ error }: any) => <div data-testid="error-recovery">{error}</div>,
}));

vi.mock("@/components/ai-thinking-panel", () => ({
  AIThinkingPanel: () => <div data-testid="ai-thinking" />,
}));

vi.mock("@/components/dream-team-thinking-tab", () => ({
  DreamTeamThinkingTab: () => <div data-testid="dream-team-thinking" />,
}));

vi.mock("@/components/task-progress-panel", () => ({
  TaskProgressPanel: () => <div data-testid="task-progress" />,
}));

vi.mock("@/components/plan-mode-task-list", () => ({
  PlanModeTaskList: () => <div data-testid="plan-task-list" />,
  PlanProgress: () => <div data-testid="plan-progress" />,
}));

vi.mock("@/components/plan-build-mode-toggle", () => ({
  PlanModeInfo: () => <div data-testid="plan-mode-info" />,
  DiscussModeInfo: () => <div data-testid="discuss-mode-info" />,
}));

describe("DesktopChatPanel", () => {
  const defaultProps: any = {
    activeProject: null,
    activeProjectId: null,
    lastError: null,
    isGenerating: false,
    isPlanning: false,
    isBuilding: false,
    handleRetryFromError: vi.fn(),
    checkConnection: vi.fn(),
    isFeatureVisible: () => true,
    settings: { useDualModels: false },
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
    setPlanSummary: vi.fn(),
    setPlanArchitecture: vi.fn(),
    planSummary: "",
    planArchitecture: "",
    currentPlanTaskIndex: -1,
    agentMode: "build" as const,
    setAgentMode: vi.fn(),
    currentActions: [],
    handleIntelligentGenerate: vi.fn(),
    llmConnected: true,
    queueStatus: null,
    discussionHistory: [],
    dreamTeamSettings: { enabled: false, models: [], strategy: "round-robin" as const },
    setCenterTab: vi.fn(),
    isDiscussionGenerating: false,
    handleSendMessage: vi.fn(),
  };

  it("renders chat header", () => {
    renderPanel(defaultProps);
    expect(screen.getByText("Chat")).toBeInTheDocument();
  });

  it("renders chat panel", () => {
    renderPanel(defaultProps);
    expect(screen.getByTestId("chat-panel")).toBeInTheDocument();
  });

  it("shows error recovery when lastError is set", () => {
    renderPanel({ ...defaultProps, lastError: { message: "Error occurred" } });
    expect(screen.getByTestId("error-recovery")).toBeInTheDocument();
  });

  it("hides error when generating", () => {
    renderPanel({ ...defaultProps, lastError: { message: "Error" }, isGenerating: true });
    expect(screen.queryByTestId("error-recovery")).not.toBeInTheDocument();
  });

  it("shows history and copy buttons", () => {
    renderPanel(defaultProps);
    expect(screen.getByTestId("button-chat-history")).toBeInTheDocument();
    expect(screen.getByTestId("button-chat-copy")).toBeInTheDocument();
  });

  it("shows plan mode info when in plan mode with no tasks", () => {
    renderPanel({ ...defaultProps, agentMode: "plan" });
    expect(screen.getByTestId("plan-mode-info")).toBeInTheDocument();
  });
});
