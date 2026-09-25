import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExperienceLevelProvider } from "@/contexts/experience-level-context";

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
  useParams: () => ({}),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: [], isLoading: false, error: null }),
  QueryClient: vi.fn(),
  QueryClientProvider: ({ children }: any) => children,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ isDarkMode: false, toggleTheme: vi.fn() }),
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/hooks/use-swipe", () => ({
  useSwipeGesture: () => ({ onTouchStart: vi.fn(), onTouchEnd: vi.fn() }),
}));

vi.mock("@/hooks/use-keyboard-shortcuts", () => ({
  useKeyboardShortcuts: vi.fn(),
}));

vi.mock("@/hooks/use-llm-connection", () => ({
  useLLMConnection: () => ({
    isConnected: false,
    loadedModel: null,
    availableModels: [],
    queueStatus: null,
    health: null,
    telemetry: null,
    isChecking: false,
    testModeActive: false,
    testModeConnected: false,
    checkConnection: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-project-mutations", () => ({
  useProjectMutations: () => ({
    createProject: vi.fn(),
    deleteProject: vi.fn(),
    renameProject: vi.fn(),
    updateProjectName: vi.fn(),
    isCreating: false,
  }),
}));

vi.mock("@/hooks/use-plan-build", () => ({
  usePlanBuild: () => ({
    agentMode: "chat",
    setAgentMode: vi.fn(),
    planTasks: [],
    setPlanTasks: vi.fn(),
    planSummary: "",
    setPlanSummary: vi.fn(),
    planArchitecture: "",
    setPlanArchitecture: vi.fn(),
    currentPlanTaskIndex: 0,
    setCurrentPlanTaskIndex: vi.fn(),
    isPlanning: false,
    setIsPlanning: vi.fn(),
    isBuilding: false,
    setIsBuilding: vi.fn(),
    isApproving: false,
    setIsApproving: vi.fn(),
    streamingPlan: "",
    setStreamingPlan: vi.fn(),
    detectedIntent: null,
    setDetectedIntent: vi.fn(),
    autoRouting: false,
    setAutoRouting: vi.fn(),
    orchestratorPhase: null,
    setOrchestratorPhase: vi.fn(),
    orchestratorThinking: null,
    setOrchestratorThinking: vi.fn(),
    orchestratorTasks: [],
    setOrchestratorTasks: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-session-persistence", () => ({
  useSessionPersistence: () => ({ restoredSession: null }),
}));

vi.mock("@/hooks/use-generation-orchestrator", () => ({
  useGenerationOrchestrator: () => ({
    handleSendMessage: vi.fn(),
    handleCreatePlan: vi.fn(),
    handleApprovePlan: vi.fn(),
    handleRejectPlan: vi.fn(),
    handleStartBuild: vi.fn(),
    handleStartBuildingFromPlan: vi.fn(),
    handleDreamTeamResponse: vi.fn(),
    startDreamTeamDiscussion: vi.fn(),
    currentActions: [],
    webSearchPermissionPending: null,
    setWebSearchPermissionPending: vi.fn(),
    isDiscussionGenerating: false,
    generationRequestRef: { current: null },
  }),
}));

vi.mock("@/hooks/use-home-handlers", () => ({
  useHomeHandlers: () => ({
    handleIntelligentGenerate: vi.fn(),
    handleDownload: vi.fn(),
    handleRetryFromError: vi.fn(),
  }),
}));

vi.mock("@shared/schema", () => ({
  defaultDreamTeamPersonas: [],
}));

vi.mock("@/components/home/home-no-project", () => ({
  HomeNoProject: (props: any) => <div data-testid="home-no-project">No Project</div>,
}));

vi.mock("@/components/mobile-home-layout", () => ({
  MobileHomeLayout: () => <div data-testid="mobile-home-layout">Mobile</div>,
}));

vi.mock("@/components/ui/resizable", () => ({
  ResizablePanelGroup: ({ children }: any) => <div>{children}</div>,
  ResizablePanel: ({ children }: any) => <div>{children}</div>,
  ResizableHandle: () => <div />,
}));

vi.mock("@/components/success-celebration", () => ({
  SuccessCelebration: () => null,
}));

vi.mock("@/components/command-palette", () => ({
  CommandPalette: () => null,
}));

vi.mock("@/components/keyboard-shortcuts-dialog", () => ({
  KeyboardShortcutsDialog: () => null,
  useKeyboardShortcutsDialog: () => ({ open: false, setOpen: vi.fn() }),
}));

vi.mock("@/components/home-header", () => ({
  HomeHeader: () => <div data-testid="home-header">Header</div>,
}));

vi.mock("@/components/home/activity-bar", () => ({
  ActivityBar: () => <div data-testid="activity-bar">Activity</div>,
}));

vi.mock("@/components/home/home-settings-dialog", () => ({
  HomeSettingsDialog: () => null,
}));

vi.mock("@/components/home/web-search-dialog", () => ({
  WebSearchDialog: () => null,
}));

vi.mock("@/components/home/side-panels", () => ({
  SidePanels: () => null,
}));

vi.mock("@/components/home/desktop-chat-panel", () => ({
  DesktopChatPanel: () => <div data-testid="desktop-chat-panel">Chat</div>,
}));

vi.mock("@/components/home/desktop-content-panel", () => ({
  DesktopContentPanel: () => <div data-testid="desktop-content-panel">Content</div>,
}));

import Home from "./home";

const renderHome = () => render(<ExperienceLevelProvider><Home /></ExperienceLevelProvider>);

describe("Home Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders without crashing", () => {
    renderHome();
    expect(screen.getByTestId("home-no-project")).toBeInTheDocument();
  });

  it("shows HomeNoProject when no project is selected", () => {
    renderHome();
    expect(screen.getByTestId("home-no-project")).toBeInTheDocument();
  });
});
