import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExperienceLevelProvider } from "@/contexts/experience-level-context";

const mockNavigate = vi.fn();

vi.mock("wouter", () => ({
  useLocation: () => ["/settings", mockNavigate],
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ isDarkMode: false, toggleTheme: vi.fn() }),
}));

vi.mock("@/hooks/use-llm-connection", () => ({
  useLLMConnection: () => ({
    isConnected: false,
    loadedModel: null,
    isChecking: false,
    checkConnection: vi.fn(),
  }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, ...props }: any) => <button onClick={onClick} {...props}>{children}</button>,
}));

vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsList: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsTrigger: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

vi.mock("@/components/settings/connection-tab", () => ({
  ConnectionTab: () => <div data-testid="connection-tab">Connection</div>,
}));

vi.mock("@/components/settings/models-tab", () => ({
  ModelsTab: () => <div data-testid="models-tab">Models</div>,
}));

vi.mock("@/components/settings/cloud-tab", () => ({
  CloudTab: () => <div data-testid="cloud-tab">Cloud</div>,
  PROVIDER_INFO: {
    openai: { name: "OpenAI", defaultBaseUrl: "" },
    anthropic: { name: "Anthropic", defaultBaseUrl: "" },
    google: { name: "Google", defaultBaseUrl: "" },
  },
  DEFAULT_CLOUD_SETTINGS: {
    useCloud: false,
    primaryProvider: "openai",
    providers: {
      openai: { apiKey: "", model: "", enabled: false },
      anthropic: { apiKey: "", model: "", enabled: false },
      google: { apiKey: "", model: "", enabled: false },
    },
  },
}));

vi.mock("@/components/settings/interface-tab", () => ({
  InterfaceTab: () => <div data-testid="interface-tab">Interface</div>,
}));

vi.mock("@/components/settings/privacy-tab", () => ({
  PrivacyTab: () => <div data-testid="privacy-tab">Privacy</div>,
}));

import SettingsPage from "./settings";

const renderSettings = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ExperienceLevelProvider><SettingsPage /></ExperienceLevelProvider>
  </QueryClientProvider>
);

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("localforge-experience-level", "advanced");
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) });
  });

  it("renders without crashing", () => {
    renderSettings();
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("shows settings title", () => {
    renderSettings();
    expect(screen.getByTestId("text-settings-title").textContent).toBe("Settings");
  });

  it("shows settings breadcrumb context", () => {
    renderSettings();
    expect(screen.getByTestId("settings-breadcrumbs")).toHaveTextContent("Settings");
    expect(screen.getByTestId("text-breadcrumb-active")).toHaveTextContent("Connection");
  });

  it("shows back to home button", () => {
    renderSettings();
    expect(screen.getByTestId("button-back-to-home")).toBeInTheDocument();
  });

  it("navigates home when back button clicked", () => {
    renderSettings();
    screen.getByTestId("button-back-to-home").click();
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });

  it("renders all tab triggers", () => {
    renderSettings();
    expect(screen.getByTestId("tab-connection")).toBeInTheDocument();
    expect(screen.getByTestId("tab-models")).toBeInTheDocument();
    expect(screen.getByTestId("tab-cloud")).toBeInTheDocument();
    expect(screen.getByTestId("tab-interface")).toBeInTheDocument();
    expect(screen.getByTestId("tab-privacy")).toBeInTheDocument();
  });

  it("renders tab content components", () => {
    renderSettings();
    expect(screen.getByTestId("connection-tab")).toBeInTheDocument();
    expect(screen.getByTestId("models-tab")).toBeInTheDocument();
    expect(screen.getByTestId("cloud-tab")).toBeInTheDocument();
    expect(screen.getByTestId("interface-tab")).toBeInTheDocument();
    expect(screen.getByTestId("privacy-tab")).toBeInTheDocument();
  });
});
