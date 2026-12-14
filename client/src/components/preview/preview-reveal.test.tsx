import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { PreviewReveal } from "./preview-reveal";

describe("PreviewReveal", () => {
  it("lays the preview out as a flex column so it fills the panel", () => {
    // The preview body is a flex-1 element. Inside a plain block wrapper it
    // collapsed to the iframe's default height of 150px.
    render(
      <PreviewReveal isGenerating={false}>
        <div className="flex-1" data-testid="preview-body" />
      </PreviewReveal>,
    );
    const wrapper = screen.getByTestId("preview-reveal");
    expect(wrapper).toHaveClass("h-full", "w-full", "flex", "flex-col");
    expect(wrapper).toContainElement(screen.getByTestId("preview-body"));
  });
});
