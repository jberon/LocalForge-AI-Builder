import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MobileHomeScreen } from "./mobile-home-screen";
import { WorkspaceProvider, type WorkspaceState } from "@/contexts/workspace-context";

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
}));

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: () => <div data-testid="theme-toggle" />,
}));

vi.mock("@/components/agent-control-center", () => ({
  AgentControlCenter: () => <div data-testid="agent-control-center" />,
}));

vi.mock("@/components/project-compare", () => ({
  ProjectCompare: () => <div data-testid="project-compare" />,
}));

describe("MobileHomeScreen", () => {
  const defaultProps = {
    projects: [],
    onCreateProject: vi.fn(),
    onSelectProject: vi.fn(),
    onGenerate: vi.fn(),
    isGenerating: false,
    isConnected: true,
    testModeActive: false,
    testModeConnected: false,
  };
  const renderMobile = () => render(
    <WorkspaceProvider value={{
      connectionState: "connected",
      activeProvider: "local",
      testModeActive: false,
      testModeConnected: false,
      loadedModel: "test-model",
      settings: { endpoint: "http://localhost:1234/v1" },
      telemetry: null,
    } as unknown as WorkspaceState}>
      <MobileHomeScreen {...defaultProps} />
    </WorkspaceProvider>
  );

  it("renders without crashing", () => {
    renderMobile();
    expect(screen.getByTestId("mobile-home-screen")).toBeInTheDocument();
  });

  it("renders new blank project button", () => {
    renderMobile();
    expect(screen.getByTestId("button-new-project-mobile")).toBeInTheDocument();
    expect(screen.getByText("New Blank Project")).toBeInTheDocument();
  });

  it("calls onCreateProject when new project button clicked", () => {
    renderMobile();
    fireEvent.click(screen.getByTestId("button-new-project-mobile"));
    expect(defaultProps.onCreateProject).toHaveBeenCalled();
  });

  it("renders prompt textarea", () => {
    renderMobile();
    expect(screen.getByTestId("textarea-home-prompt")).toBeInTheDocument();
  });

  it("shows no projects message when empty", () => {
    renderMobile();
    expect(screen.getByTestId("text-no-projects-mobile")).toBeInTheDocument();
  });

  it("shows welcome greeting when no projects", () => {
    renderMobile();
    expect(screen.getByTestId("text-greeting-mobile")).toHaveTextContent("Welcome to LocalForge");
  });

  it("shows connection status", () => {
    renderMobile();
    expect(screen.getByTestId("connection-pill")).toBeInTheDocument();
  });
});
