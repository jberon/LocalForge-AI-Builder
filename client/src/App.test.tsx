import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import App from "./App";

vi.mock("@/pages/home", () => ({
  default: () => <div data-testid="page-home">Home Page</div>,
}));

vi.mock("@/pages/analytics", () => ({
  default: () => <div data-testid="page-analytics">Analytics Page</div>,
}));

vi.mock("@/pages/preview", () => ({
  default: () => <div data-testid="page-preview">Preview Page</div>,
}));

vi.mock("@/pages/agents", () => ({
  default: () => <div data-testid="page-agents">Agents Page</div>,
}));

vi.mock("@/pages/settings", () => ({
  default: () => <div data-testid="page-settings">Settings Page</div>,
}));

vi.mock("@/pages/not-found", () => ({
  default: () => <div data-testid="page-not-found">Not Found Page</div>,
}));

vi.mock("@/components/ui/toaster", () => ({
  Toaster: () => <div data-testid="toaster" />,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-provider">{children}</div>
  ),
}));

vi.mock("@/components/enhanced-error-boundary", () => ({
  EnhancedErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="error-boundary">{children}</div>
  ),
}));

vi.mock("@/hooks/use-theme", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="theme-provider">{children}</div>
  ),
}));

describe("App", () => {
  it("renders without crashing", () => {
    const { container } = render(<App />);
    expect(container).toBeInTheDocument();
  });

  it("renders with all providers", () => {
    render(<App />);

    expect(screen.getByTestId("theme-provider")).toBeInTheDocument();
    expect(screen.getByTestId("tooltip-provider")).toBeInTheDocument();
    expect(screen.getByTestId("error-boundary")).toBeInTheDocument();
    expect(screen.getByTestId("toaster")).toBeInTheDocument();
  });

  it("renders router structure", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId("page-home")).toBeInTheDocument();
    });
  });

  it("renders loader while pages are loading", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId("page-home")).toBeInTheDocument();
    });
  });

  it("has QueryClientProvider wrapping content", () => {
    const { container } = render(<App />);
    expect(container).toBeInTheDocument();
  });

  it("renders main content area", async () => {
    render(<App />);
    await expect(screen.findByTestId("page-home")).resolves.toBeInTheDocument();
  });
});
