import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DeployTab } from "./deploy-tab";

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  );
}

describe("DeployTab", () => {
  it("renders without crashing", () => {
    renderWithQuery(<DeployTab />);
    expect(screen.getByText(/Self-Hosted Publish/i)).toBeInTheDocument();
  });

  it("displays self-hosted publish section", () => {
    renderWithQuery(<DeployTab />);
    expect(screen.getByText(/Self-Hosted Publish/i)).toBeInTheDocument();
  });

  it("displays cloud deployment section", () => {
    renderWithQuery(<DeployTab />);
    expect(screen.getByText(/Cloud Deployment/i)).toBeInTheDocument();
  });

  it("shows publish button when not published", async () => {
    renderWithQuery(<DeployTab projectId="test-1" hasFiles={true} />);
    expect(await screen.findByTestId("button-publish")).toBeInTheDocument();
  });

  it("shows deploy settings toggle", () => {
    renderWithQuery(<DeployTab projectId="test-1" hasFiles={true} />);
    expect(screen.getByTestId("button-toggle-deploy-settings")).toBeInTheDocument();
  });

  it("shows cloud deploy button", () => {
    renderWithQuery(<DeployTab projectId="test-1" hasFiles={true} />);
    expect(screen.getByTestId("button-deploy-cloud")).toBeInTheDocument();
  });

  it("disables publish when no files", async () => {
    renderWithQuery(<DeployTab projectId="test-1" hasFiles={false} />);
    const btn = await screen.findByTestId("button-publish");
    expect(btn).toBeDisabled();
  });
  it("explains why browser-local starters cannot be self-hosted here", async () => {
    renderWithQuery(<DeployTab projectId="private-starter" hasFiles isBrowserLocalStarter />);
    expect(screen.getByRole("status")).toHaveTextContent("published pages have no localStorage");
    expect(await screen.findByTestId("button-publish")).toBeDisabled();
  });
});
