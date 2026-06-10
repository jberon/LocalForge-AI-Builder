import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TemplateSelector } from "./template-selector";

describe("TemplateSelector", () => {
  const mockOnSelect = vi.fn();
  const mockOnSelectProduction = vi.fn();
  const mockOnGenerate = vi.fn();
  const mockOnCheckConnection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders without crashing", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByText(/What will you create/i)).toBeInTheDocument();
  });

  it("displays main heading", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByText(/What will you create/i)).toBeInTheDocument();
  });

  it("displays subtitle", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByText(/Describe your vision and let AI build it for you/i)).toBeInTheDocument();
  });

  it("displays freeform prompt form", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByTestId("form-freeform")).toBeInTheDocument();
  });

  it("displays idea starters heading", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByText(/Idea Starters/i)).toBeInTheDocument();
  });

  it("displays quick templates heading", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    fireEvent.click(screen.getByTestId("button-toggle-templates"));
    expect(screen.getByTestId("button-filter-quick")).toBeInTheDocument();
  });

  it("displays production ready templates heading", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    fireEvent.click(screen.getByTestId("button-toggle-templates"));
    expect(screen.getByTestId("button-filter-production")).toBeInTheDocument();
  });

  it("displays search input", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    fireEvent.click(screen.getByTestId("button-toggle-templates"));
    expect(screen.getByPlaceholderText(/Search templates/i)).toBeInTheDocument();
  });

  it("displays category filter buttons", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    fireEvent.click(screen.getByTestId("button-toggle-templates"));
    expect(screen.getByText(/All/i)).toBeInTheDocument();
  });

  it("renders idea starter buttons", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    expect(screen.getByText(/Personal finance tracker/i)).toBeInTheDocument();
  });

  it("displays template cards", () => {
    render(
      <TemplateSelector
        onSelect={mockOnSelect}
        onSelectProduction={mockOnSelectProduction}
        onGenerate={mockOnGenerate}
        isGenerating={false}
        llmConnected={false}
        onCheckConnection={mockOnCheckConnection}
      />
    );

    const cards = screen.getAllByRole("button").filter(btn => btn.classList.length > 0);
    expect(cards.length).toBeGreaterThan(0);
  });
});
