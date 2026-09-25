import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { SidebarFooterActions } from "./sidebar-footer-actions";
import { ExperienceLevelProvider } from "@/contexts/experience-level-context";

vi.mock("@/components/health-dashboard", () => ({
  HealthDashboard: () => <div data-testid="health-dashboard" />,
}));

vi.mock("@/components/sidebar/settings-dialog", () => ({
  SettingsDialog: () => <div data-testid="settings-dialog" />,
}));

vi.mock("@shared/version", () => ({
  APP_VERSION: "1.0.0",
}));

describe("SidebarFooterActions", () => {
  const renderFooter = (props: any) => {
    localStorage.setItem("localforge-experience-level", "intermediate");
    return render(<ExperienceLevelProvider><SidebarFooterActions {...props} /></ExperienceLevelProvider>);
  };
  const defaultProps: any = {
    settings: {
      endpoint: "http://127.0.0.1:1234/v1",
      model: "test-model",
      temperature: 0.7,
      useDualModels: false,
      plannerModel: "",
      plannerTemperature: 0.3,
      builderModel: "",
      builderTemperature: 0.5,
      webSearchEnabled: false,
      serperApiKey: "",
      productionMode: true,
    },
    onUpdateSettings: vi.fn(),
  };

  it("renders health dashboard", () => {
    renderFooter(defaultProps);
    expect(screen.getByTestId("health-dashboard")).toBeInTheDocument();
  });

  it("renders settings dialog", () => {
    renderFooter(defaultProps);
    expect(screen.getByTestId("settings-dialog")).toBeInTheDocument();
  });

  it("renders version number", () => {
    renderFooter(defaultProps);
    expect(screen.getByTestId("version-number")).toHaveTextContent("v1.0.0");
  });

  it("renders check for updates button", () => {
    renderFooter(defaultProps);
    expect(screen.getByTestId("button-github-releases")).toBeInTheDocument();
    expect(screen.getByText("Check for Updates")).toBeInTheDocument();
  });

  it("renders database button when handler provided", () => {
    const onOpenDatabase = vi.fn();
    renderFooter({ ...defaultProps, onOpenDatabase });
    fireEvent.click(screen.getByTestId("button-sidebar-database"));
    expect(onOpenDatabase).toHaveBeenCalled();
  });

  it("renders analytics button when handler provided", () => {
    const onOpenAnalytics = vi.fn();
    renderFooter({ ...defaultProps, onOpenAnalytics });
    fireEvent.click(screen.getByTestId("button-sidebar-analytics"));
    expect(onOpenAnalytics).toHaveBeenCalled();
  });

  it("shows author credit", () => {
    renderFooter(defaultProps);
    expect(screen.getByText("Built by Josh Beron")).toBeInTheDocument();
  });
});
