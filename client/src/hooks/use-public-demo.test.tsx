import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { SidebarFooterActions } from "@/components/sidebar/sidebar-footer-actions";
import { ExperienceLevelProvider } from "@/contexts/experience-level-context";
import { __setPublicDemoStatusForTests } from "./use-public-demo";

vi.mock("@/components/health-dashboard", () => ({ HealthDashboard: () => <div /> }));
vi.mock("@/components/sidebar/settings-dialog", () => ({ SettingsDialog: () => <div /> }));

const props: any = {
  settings: { endpoint: "http://127.0.0.1:1234/v1", model: "m", temperature: 0.7 },
  onUpdateSettings: vi.fn(),
};

function renderFooter() {
  localStorage.setItem("localforge-experience-level", "advanced");
  return render(<ExperienceLevelProvider><SidebarFooterActions {...props} /></ExperienceLevelProvider>);
}

describe("public demo UI gating", () => {
  afterEach(() => __setPublicDemoStatusForTests(null));

  it("shows the Platform Editor locally", () => {
    __setPublicDemoStatusForTests({ publicDemo: false, blockedFeatures: [] });
    renderFooter();
    expect(screen.getByTestId("button-sidebar-platform-editor")).toBeInTheDocument();
  });

  it("hides the Platform Editor in the public demo", () => {
    __setPublicDemoStatusForTests({ publicDemo: true, blockedFeatures: ["self-edit", "git", "deploy", "local-build", "native-export", "runtime"] });
    renderFooter();
    expect(screen.queryByTestId("button-sidebar-platform-editor")).not.toBeInTheDocument();
  });
});
