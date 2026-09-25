import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { PreviewIframe } from "./preview-iframe";

vi.mock("../visual-editor-overlay", () => ({
  VisualEditorOverlay: () => <div data-testid="mock-visual-editor" />,
}));

describe("PreviewIframe", () => {
  const baseProps = {
    code: "",
    localCode: "",
    isGenerating: false,
    hasFullStackProject: false,
    iframeKey: 1,
    previewIframeRef: { current: null },
    previewDataUrl: "data:text/html,test",
    isFullscreen: false,
    setIsFullscreen: vi.fn(),
    visualEditorEnabled: false,
    setVisualEditorEnabled: vi.fn(),
    setLocalCode: vi.fn(),
    setHasUnsavedChanges: vi.fn(),
    saveCode: vi.fn(),
    isCompiling: false,
    bundleErrors: [],
    bundledPreviewHtml: null,
    bundleWarnings: [],
    lastBundleTime: 0,
    rebundle: vi.fn(),
    safeGeneratedFiles: [],
    toast: vi.fn(),
  };

  it("returns null when no code and not generating", () => {
    const { container } = render(<PreviewIframe {...baseProps} />);
    expect(container.innerHTML).toBe("");
  });

  it("shows generating state", () => {
    render(<PreviewIframe {...baseProps} isGenerating={true} />);
    expect(screen.getByText("Creating your app")).toBeInTheDocument();
  });

  it("renders iframe when code is available", () => {
    render(<PreviewIframe {...baseProps} code="<html></html>" />);
    expect(screen.getByTestId("iframe-preview")).toHaveAttribute("sandbox", "allow-scripts allow-forms");
  });

  it("never embeds an unrestricted live server and sandboxes bundled previews", () => {
    const { rerender } = render(<PreviewIframe {...baseProps} hasFullStackProject
      devServerUrl="http://localhost:9999" previewMode="live-server" />);
    expect(screen.queryByTestId("iframe-live-preview")).toBeNull();
    expect(screen.getByText(/Live-server embedding is disabled/)).toBeInTheDocument();
    rerender(<PreviewIframe {...baseProps} hasFullStackProject
      bundledPreviewHtml="data:text/html,bundled" />);
    expect(screen.getByTestId("iframe-bundled-preview")).toHaveAttribute("sandbox", "allow-scripts allow-forms");
  });

  it("shows build errors for full-stack project", () => {
    render(
      <PreviewIframe
        {...baseProps}
        hasFullStackProject={true}
        bundleErrors={["Error: Module not found"]}
      />
    );
    expect(screen.getByText("Build Errors")).toBeInTheDocument();
    expect(screen.getByText("Error: Module not found")).toBeInTheDocument();
  });
});
