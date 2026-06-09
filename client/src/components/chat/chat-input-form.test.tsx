import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ChatInputForm } from "./chat-input-form";
import { PromptQueueProvider } from "@/contexts/prompt-queue-context";

vi.mock("@/hooks/use-speech-recognition", () => ({
  useSpeechRecognition: () => ({
    isListening: false,
    isSupported: true,
    toggleListening: vi.fn(),
    error: null,
  }),
}));

vi.mock("@/hooks/use-file-attachments", () => ({
  useFileAttachments: () => ({
    attachments: [],
    error: null,
    isDragging: false,
    fileInputRef: { current: null },
    removeAttachment: vi.fn(),
    clearAttachments: vi.fn(),
    openFilePicker: vi.fn(),
    handleFileInputChange: vi.fn(),
    dragHandlers: {},
    acceptString: "*",
    hasAttachments: false,
  }),
}));

vi.mock("../attachment-preview", () => ({
  AttachmentPreview: () => <div data-testid="attachment-preview" />,
  DropZoneOverlay: () => null,
}));

vi.mock("../plan-build-mode-toggle", () => ({
  PlanBuildModeToggle: () => <div data-testid="plan-build-toggle" />,
  PlanModeInfo: () => null,
  DiscussModeInfo: () => null,
}));

vi.mock("../design-keyword-picker", () => ({
  DesignKeywordPicker: () => <div data-testid="design-keyword-picker" />,
}));

vi.mock("../integrations-panel", () => ({
  IntegrationsPanel: () => <div data-testid="integrations-panel" />,
  getEnabledIntegrationPrompt: () => "",
}));

describe("ChatInputForm", () => {
  const defaultProps = {
    isLoading: false,
    onSendMessage: vi.fn(),
    isMobile: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders desktop layout by default", () => {
    render(<ChatInputForm {...defaultProps} />);
    expect(screen.getByTestId("input-chat")).toBeInTheDocument();
    expect(screen.getByTestId("button-send")).toBeInTheDocument();
  });

  it("renders mobile layout when isMobile is true", () => {
    render(<ChatInputForm {...defaultProps} isMobile={true} />);
    expect(screen.getByTestId("mobile-chat-input")).toBeInTheDocument();
    expect(screen.getByTestId("input-chat")).toBeInTheDocument();
  });

  it("disables send button when input is empty", () => {
    render(<ChatInputForm {...defaultProps} />);
    expect(screen.getByTestId("button-send")).toBeDisabled();
  });

  it("enables send button when input has text", () => {
    render(<ChatInputForm {...defaultProps} />);
    fireEvent.change(screen.getByTestId("input-chat"), { target: { value: "Hello" } });
    expect(screen.getByTestId("button-send")).not.toBeDisabled();
  });

  it("calls onSendMessage on form submit", () => {
    render(<ChatInputForm {...defaultProps} />);
    fireEvent.change(screen.getByTestId("input-chat"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByTestId("button-send"));
    expect(defaultProps.onSendMessage).toHaveBeenCalledWith("Hello", undefined, undefined);
  });

  it("clears input after sending", () => {
    render(<ChatInputForm {...defaultProps} />);
    const input = screen.getByTestId("input-chat");
    fireEvent.change(input, { target: { value: "Hello" } });
    fireEvent.click(screen.getByTestId("button-send"));
    expect(input).toHaveValue("");
  });

  it("shows queue warning when overloaded", () => {
    render(
      <ChatInputForm
        {...defaultProps}
        queueStatus={{ pending: 8, active: 2, isOverloaded: true, isFull: false, utilizationPercent: 80 }}
      />
    );
    expect(screen.getByTestId("text-queue-warning")).toBeInTheDocument();
  });

  it("keeps input enabled while loading so prompts can be queued", () => {
    render(<ChatInputForm {...defaultProps} isLoading={true} />);
    expect(screen.getByTestId("input-chat")).not.toBeDisabled();
  });

  it("disables input when the disabled prop is set", () => {
    render(<ChatInputForm {...defaultProps} disabled={true} />);
    expect(screen.getByTestId("input-chat")).toBeDisabled();
  });

  it("enqueues instead of sending when a generation is already running", () => {
    const onSendMessage = vi.fn();
    const { rerender } = render(
      <PromptQueueProvider>
        <ChatInputForm {...defaultProps} onSendMessage={onSendMessage} isLoading={false} />
      </PromptQueueProvider>
    );

    const input = screen.getByTestId("input-chat");
    fireEvent.change(input, { target: { value: "Queued follow-up" } });

    rerender(
      <PromptQueueProvider>
        <ChatInputForm {...defaultProps} onSendMessage={onSendMessage} isLoading={true} />
      </PromptQueueProvider>
    );

    fireEvent.click(screen.getByTestId("button-send"));

    expect(onSendMessage).not.toHaveBeenCalled();
    expect(input).toHaveValue("");
    expect(screen.getByTestId("badge-queue-count")).toHaveTextContent("1 queued");
    expect(screen.getByTestId("panel-prompt-queue")).toBeInTheDocument();
  });
});
