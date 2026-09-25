import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MobilePreviewView } from "./mobile-preview-view";

vi.mock("@/components/preview-panel", () => ({
  PreviewPanel: () => <div data-testid="preview-panel" />,
}));

vi.mock("@/components/plan-review-panel", () => ({
  PlanReviewPanel: () => <div data-testid="plan-review" />,
}));

vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: vi.fn() },
}));

describe("MobilePreviewView", () => {
  const defaultProps: any = {
    activeProject: undefined,
    activeProjectId: "proj-1",
    isGenerating: false,
    isPlanning: false,
    isBuilding: false,
    isApproving: false,
    displayCode: "",
    generationPhase: null,
    streamingCode: "",
    setStreamingCode: vi.fn(),
    settings: { endpoint: "", model: "", temperature: 0.7, useDualModels: false, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true },
    handleSendMessage: vi.fn(),
    handleApprovePlan: vi.fn(),
    handleRejectPlan: vi.fn(),
    handleStartBuild: vi.fn(),
    handleDownload: vi.fn(),
  };

  it("renders mobile preview view container", () => {
    render(<MobilePreviewView {...defaultProps} />);
    expect(screen.getByTestId("mobile-preview-view")).toBeInTheDocument();
  });

  it("shows empty state when no content", () => {
    render(<MobilePreviewView {...defaultProps} />);
    expect(screen.getByText("No preview yet")).toBeInTheDocument();
  });

  it("shows loading state when generating", () => {
    render(<MobilePreviewView {...defaultProps} isGenerating={true} />);
    expect(screen.getByTestId("text-app-starting-mobile")).toBeInTheDocument();
    expect(screen.getByText("Your app is starting")).toBeInTheDocument();
  });

  it("shows generation phase text", () => {
    render(<MobilePreviewView {...defaultProps} isGenerating={true} generationPhase="Building components" />);
    expect(screen.getByText("Building components")).toBeInTheDocument();
  });

  it("shows preview panel when code exists", () => {
    render(<MobilePreviewView {...defaultProps} displayCode="<html></html>" />);
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
  });

  it("opens a completed brief on demand and returns to the working preview", () => {
    render(<MobilePreviewView {...defaultProps} displayCode="working code" activeProject={{
      id: "proj-1",
      plan: { id: "plan-1", status: "completed", brief: { version: 1 } },
    }} />);
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review brief" }));
    expect(screen.getByTestId("plan-review")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview existing app" }));
    expect(screen.getByTestId("preview-panel")).toBeInTheDocument();
  });
});
