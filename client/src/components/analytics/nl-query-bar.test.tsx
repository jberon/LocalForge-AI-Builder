import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { NaturalLanguageQueryBar } from "./nl-query-bar";

describe("NaturalLanguageQueryBar", () => {
  const baseProps = {
    overview: undefined,
    events: [],
    settings: { endpoint: "http://localhost:1234/v1", model: "gpt-4", temperature: 0.7, useDualModels: false, plannerModel: "", plannerTemperature: 0.3, builderModel: "", builderTemperature: 0.5, webSearchEnabled: false, serperApiKey: "", productionMode: true, performanceProfile: "balanced" as const },
  };

  it("renders search input", () => {
    render(<NaturalLanguageQueryBar {...baseProps} />);
    expect(screen.getByTestId("input-nl-query")).toBeInTheDocument();
  });

  it("renders query button", () => {
    render(<NaturalLanguageQueryBar {...baseProps} />);
    expect(screen.getByTestId("button-query")).toBeInTheDocument();
  });

  it("renders suggested query buttons", () => {
    render(<NaturalLanguageQueryBar {...baseProps} />);
    expect(screen.getByText("What's my success rate?")).toBeInTheDocument();
    expect(screen.getByText("Show trends")).toBeInTheDocument();
  });
});
