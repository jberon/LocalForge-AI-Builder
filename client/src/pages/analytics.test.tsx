import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockUseQueryClient = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => mockUseQuery(opts),
  useMutation: (opts: any) => mockUseMutation(opts),
  useQueryClient: () => mockUseQueryClient(),
  QueryClient: vi.fn(),
  QueryClientProvider: ({ children }: any) => children,
}));

vi.mock("wouter", () => ({
  Link: ({ children, href, ...props }: any) => <a href={href} {...props}>{children}</a>,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/components/ui/card", () => ({
  Card: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  CardContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, ...props }: any) => <button onClick={onClick} {...props}>{children}</button>,
}));

vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
}));

vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsList: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  TabsTrigger: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: any) => <div>{children}</div>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  SelectTrigger: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  SelectValue: () => <span />,
}));

vi.mock("@/components/analytics", () => ({
  DashboardTab: () => <div data-testid="dashboard-tab">Dashboard</div>,
  InsightsTab: () => <div data-testid="insights-tab">Insights</div>,
  ExplorerTab: () => <div data-testid="explorer-tab">Explorer</div>,
  PortfolioTab: () => <div data-testid="portfolio-tab">Portfolio</div>,
  NaturalLanguageQueryBar: () => <div data-testid="nl-query-bar">Query</div>,
  QuickStatsGrid: () => <div data-testid="quick-stats">Stats</div>,
}));

import AnalyticsPage from "./analytics";

const defaultSettings = {
  endpoint: "http://localhost:1234/v1",
  model: "",
  temperature: 0.7,
  useDualModels: false,
  plannerModel: "",
  plannerTemperature: 0.3,
  builderModel: "",
  builderTemperature: 0.5,
  webSearchEnabled: false,
  serperApiKey: "",
  productionMode: true,
  performanceProfile: "balanced" as const,
};

describe("AnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseQueryClient.mockReturnValue({ invalidateQueries: vi.fn() });
    mockUseMutation.mockReturnValue({ isPending: false, mutate: vi.fn() });
    mockUseQuery.mockImplementation((opts: any) => {
      if (opts.queryKey[0] === "/api/analytics/overview") {
        return { data: undefined, isLoading: true, refetch: vi.fn() };
      }
      if (opts.queryKey[0] === "/api/analytics/insights") {
        return { data: [], isLoading: false, refetch: vi.fn() };
      }
      if (opts.queryKey[0] === "/api/analytics/events") {
        return { data: [] };
      }
      if (opts.queryKey[0] === "/api/analytics/code-inventory") {
        return { data: undefined, isLoading: true };
      }
      return { data: undefined, isLoading: false };
    });
  });

  it("renders without crashing", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByText("Analytics Studio")).toBeInTheDocument();
  });

  it("shows page heading and description", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByText("Analytics Studio")).toBeInTheDocument();
    expect(screen.getByText("Self-service analytics for your LocalForge usage")).toBeInTheDocument();
  });

  it("shows back home button", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByTestId("button-back-home")).toBeInTheDocument();
  });

  it("shows refresh button", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByTestId("button-refresh")).toBeInTheDocument();
  });

  it("renders tab triggers", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByTestId("tab-dashboard")).toBeInTheDocument();
    expect(screen.getByTestId("tab-insights")).toBeInTheDocument();
    expect(screen.getByTestId("tab-explorer")).toBeInTheDocument();
    expect(screen.getByTestId("tab-portfolio")).toBeInTheDocument();
  });

  it("renders child tab components", () => {
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByTestId("dashboard-tab")).toBeInTheDocument();
    expect(screen.getByTestId("insights-tab")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-tab")).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-tab")).toBeInTheDocument();
  });

  it("shows empty state when no data and not loading", () => {
    mockUseQuery.mockImplementation((opts: any) => {
      if (opts.queryKey[0] === "/api/analytics/overview") {
        return {
          data: { totalGenerations: 0, successRate: 0, averageGenerationTime: 0, templateUsage: {}, recentTrends: [] },
          isLoading: false,
          refetch: vi.fn(),
        };
      }
      if (opts.queryKey[0] === "/api/analytics/insights") {
        return { data: [], isLoading: false, refetch: vi.fn() };
      }
      if (opts.queryKey[0] === "/api/analytics/code-inventory") {
        return { data: undefined, isLoading: false };
      }
      return { data: [], isLoading: false };
    });
    render(<AnalyticsPage settings={defaultSettings} />);
    expect(screen.getByText("No Analytics Data Yet")).toBeInTheDocument();
    expect(screen.getByTestId("button-go-create")).toBeInTheDocument();
  });
});
