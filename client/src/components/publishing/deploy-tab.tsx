import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Server,
  Globe,
  CheckCircle2,
  ExternalLink,
  Zap,
  Cloud,
  Rocket,
  Copy,
  Check,
  Loader2,
  Trash2,
  Settings,
  History,
  RefreshCw,
  Eye,
  EyeOff,
  AlertCircle,
  Activity,
  Clock,
  Terminal,
  BarChart3,
  QrCode,
  ArrowUpRight,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

interface DeployTabProps {
  projectId?: number | string;
  projectName?: string;
  hasFiles?: boolean;
  isBrowserLocalStarter?: boolean;
}

type DeployProvider = "netlify" | "railway";
type DeployStatus = "pending" | "uploading" | "building" | "deploying" | "live" | "failed";

interface DeploymentRecord {
  id: string;
  projectId: string;
  provider: string;
  status: DeployStatus;
  url: string | null;
  siteId: string | null;
  error: string | null;
  logs: string[];
  createdAt: number;
  updatedAt: number;
}

interface ProviderInfo {
  id: DeployProvider;
  name: string;
  description: string;
  type: string;
}

interface DeployLogEntry {
  timestamp: string;
  message: string;
  level: "info" | "warning" | "error";
}

interface DeployAnalytics {
  provider: DeployProvider;
  siteId: string;
  siteName?: string;
  lastDeployTime?: string;
  deployDuration?: number;
  currentStatus: DeployStatus;
  siteUrl?: string;
  totalDeploys?: number;
  bandwidth?: { used: number; limit: number; unit: string };
  formSubmissions?: number;
}

interface ServiceStatus {
  provider: DeployProvider;
  healthy: boolean;
  status: DeployStatus;
  url?: string;
  siteId?: string;
  lastChecked: string;
  deployCount?: number;
  latestDeployId?: string;
}

const DEPLOY_PREFS_KEY = "localforge-deploy-prefs";

function getStoredPrefs(): { provider: DeployProvider; projectName: string } | null {
  try {
    const stored = localStorage.getItem(DEPLOY_PREFS_KEY);
    if (stored) return JSON.parse(stored);
  } catch (err) {
    console.warn("[deploy-tab] Failed to read deploy prefs from localStorage", err);
  }
  return null;
}

function storePrefs(prefs: { provider: DeployProvider; projectName: string }) {
  localStorage.setItem(DEPLOY_PREFS_KEY, JSON.stringify(prefs));
}

const STATUS_CONFIG: Record<DeployStatus, { label: string; color: string; icon: typeof Loader2 }> = {
  pending: { label: "Pending", color: "text-yellow-500", icon: Loader2 },
  uploading: { label: "Uploading", color: "text-blue-500", icon: Loader2 },
  building: { label: "Building", color: "text-blue-500", icon: Loader2 },
  deploying: { label: "Deploying", color: "text-purple-500", icon: Loader2 },
  live: { label: "Live", color: "text-emerald-500", icon: CheckCircle2 },
  failed: { label: "Failed", color: "text-red-500", icon: AlertCircle },
};

export function DeployTab({ projectId, projectName, hasFiles, isBrowserLocalStarter = false }: DeployTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [monitoringDismissed, setMonitoringDismissed] = useState(false);

  const stored = getStoredPrefs();
  const [provider, setProvider] = useState<DeployProvider>(stored?.provider || "netlify");
  const [apiToken, setApiToken] = useState("");
  const [deployProjectName, setDeployProjectName] = useState(stored?.projectName || projectName || "");

  useEffect(() => {
    if (projectName && !deployProjectName) {
      setDeployProjectName(projectName);
    }
  }, [projectName]);

  const { data: publishStatus, isLoading: isStatusLoading } = useQuery<{
    published: boolean;
    url?: string;
    publishedAt?: number;
    projectName?: string;
  }>({
    queryKey: ["/api/projects", projectId, "publish", "status"],
    queryFn: async () => {
      if (!projectId) return { published: false };
      const res = await fetch(`/api/projects/${projectId}/publish/status`);
      return res.json();
    },
    enabled: !!projectId,
    staleTime: 10_000,
  });

  const { data: deploymentsData, isLoading: deploymentsLoading } = useQuery<{ deployments: DeploymentRecord[] }>({
    queryKey: ["/api/deploy", projectId, "deployments"],
    queryFn: async () => {
      if (!projectId) return { deployments: [] };
      const res = await fetch(`/api/deploy/${projectId}/deployments`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 5000,
  });

  const { data: providersData } = useQuery<{ providers: ProviderInfo[] }>({
    queryKey: ["/api/deploy/providers"],
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (isBrowserLocalStarter) throw new Error("Browser-local starters cannot be published here. Download the package and host it on your own origin instead.");
      const res = await apiRequest("POST", `/api/projects/${projectId}/publish`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "publish", "status"] });
      toast({ title: "Published!", description: "Your app is now live at a shareable link." });
    },
    onError: (error: Error) => {
      toast({ title: "Publish failed", description: error.message, variant: "destructive" });
    },
  });

  const unpublishMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/projects/${projectId}/publish`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "publish", "status"] });
      toast({ title: "Unpublished", description: "Your app has been taken offline." });
    },
  });

  const deployMutation = useMutation({
    mutationFn: async () => {
      storePrefs({ provider, projectName: deployProjectName });
      const res = await apiRequest("POST", `/api/deploy/${projectId}/deploy`, {
        provider,
        apiToken,
        projectName: deployProjectName,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/deploy", projectId, "deployments"] });
      toast({ title: "Deployment started!", description: `Deploying to ${provider}...` });
    },
    onError: (error: Error) => {
      toast({ title: "Deploy failed", description: error.message, variant: "destructive" });
    },
  });

  const handleCopyUrl = (url: string, id?: string) => {
    const fullUrl = url.startsWith("http") ? url : `${window.location.origin}${url}`;
    navigator.clipboard.writeText(fullUrl);
    setCopied(id || "publish");
    toast({ title: "Link copied!" });
    setTimeout(() => setCopied(null), 2000);
  };

  const latestDeployment = deploymentsData?.deployments?.[0];
  const deployHistory = deploymentsData?.deployments?.slice(1) || [];
  const isDeploying = latestDeployment &&
    ["pending", "uploading", "building", "deploying"].includes(latestDeployment.status);

  const fullPublishUrl = publishStatus?.url ? `${window.location.origin}${publishStatus.url}` : null;

  const hasMonitorableDeployment = latestDeployment && ["live", "failed"].includes(latestDeployment.status);
  const showMonitoring = hasMonitorableDeployment && !monitoringDismissed;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Rocket className="h-4 w-4" />
            Self-Hosted Publish
          </CardTitle>
          <CardDescription>
            Instantly make your app available at a live URL on this server
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isBrowserLocalStarter && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
            Browser-local starters cannot be published here: published pages have no localStorage or private preview storage bridge.
            Download the package and host it on your own origin instead.
          </p>}
          {isStatusLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground" data-testid="text-publish-loading">Checking publish status...</span>
            </div>
          ) : publishStatus?.published ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Live
                </Badge>
                <span className="text-xs text-muted-foreground">
                  Published {publishStatus.publishedAt ? new Date(publishStatus.publishedAt).toLocaleString() : ""}
                </span>
              </div>

              <div className="flex items-center gap-2 p-3 rounded-md border bg-muted/30">
                <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
                <code className="text-sm flex-1 truncate" data-testid="text-publish-url">{fullPublishUrl}</code>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleCopyUrl(publishStatus.url!, "publish")}
                  data-testid="button-copy-url"
                >
                  {copied === "publish" ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>

              <div className="flex gap-2">
                <Button asChild className="flex-1" data-testid="button-open-published">
                  <a href={publishStatus.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Open Live App
                  </a>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => publishMutation.mutate()}
                  disabled={publishMutation.isPending || isBrowserLocalStarter}
                  data-testid="button-republish"
                >
                  {publishMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => unpublishMutation.mutate()}
                  disabled={unpublishMutation.isPending}
                  data-testid="button-unpublish"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Publish your app to get an instant shareable link served from this server.
              </p>
              <Button
                onClick={() => publishMutation.mutate()}
                disabled={publishMutation.isPending || !projectId || !hasFiles || isBrowserLocalStarter}
                className="w-full"
                size="lg"
                data-testid="button-publish"
              >
                {publishMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Publishing...
                  </>
                ) : (
                  <>
                    <Rocket className="h-4 w-4 mr-2" />
                    Publish Now
                  </>
                )}
              </Button>
              {!hasFiles && (
                <p className="text-xs text-muted-foreground text-center">
                  Generate some code first to publish your app
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Cloud className="h-4 w-4" />
                Cloud Deployment
              </CardTitle>
              <CardDescription>
                Deploy to Netlify or Railway with one click
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowSettings(!showSettings)}
              data-testid="button-toggle-deploy-settings"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showSettings && (
            <div className="space-y-3 p-3 rounded-md border bg-muted/20">
              <div className="space-y-2">
                <Label htmlFor="deploy-provider">Provider</Label>
                <Select value={provider} onValueChange={(v) => setProvider(v as DeployProvider)}>
                  <SelectTrigger id="deploy-provider" data-testid="select-deploy-provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="netlify">Netlify (Static / Frontend)</SelectItem>
                    <SelectItem value="railway">Railway (Full-Stack)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="deploy-token">API Token</Label>
                <div className="relative">
                  <Input
                    id="deploy-token"
                    type={showToken ? "text" : "password"}
                    placeholder={provider === "netlify" ? "Netlify personal access token" : "Railway API token"}
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    data-testid="input-deploy-token"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full"
                    onClick={() => setShowToken(!showToken)}
                    data-testid="button-toggle-token-visibility"
                  >
                    {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {provider === "netlify"
                    ? "Get your token at app.netlify.com/user/applications#personal-access-tokens"
                    : "Get your token at railway.app/account/tokens"}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="deploy-project-name">Project Name</Label>
                <Input
                  id="deploy-project-name"
                  placeholder="my-awesome-app"
                  value={deployProjectName}
                  onChange={(e) => setDeployProjectName(e.target.value)}
                  data-testid="input-deploy-project-name"
                />
              </div>
            </div>
          )}

          {latestDeployment && latestDeployment.status === "live" && latestDeployment.url && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Live on {latestDeployment.provider}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {new Date(latestDeployment.updatedAt).toLocaleString()}
                </span>
              </div>

              <div className="flex items-center gap-2 p-3 rounded-md border bg-muted/30">
                <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
                <code className="text-sm flex-1 truncate" data-testid="text-deploy-url">{latestDeployment.url}</code>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleCopyUrl(latestDeployment.url!, latestDeployment.id)}
                  data-testid="button-copy-deploy-url"
                >
                  {copied === latestDeployment.id ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>

              <div className="flex gap-2">
                <Button asChild className="flex-1" data-testid="button-open-deployed">
                  <a href={latestDeployment.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Open Live Site
                  </a>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setMonitoringDismissed(!monitoringDismissed)}
                  data-testid="button-toggle-monitoring"
                >
                  <Activity className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  onClick={() => deployMutation.mutate()}
                  disabled={deployMutation.isPending || !apiToken}
                  data-testid="button-redeploy"
                >
                  {deployMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          )}

          {isDeploying && latestDeployment && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                <span className="text-sm font-medium">
                  {STATUS_CONFIG[latestDeployment.status]?.label || "Deploying"}...
                </span>
                <Badge variant="secondary" className="text-xs">
                  {latestDeployment.provider}
                </Badge>
              </div>
              <DeployProgressBar status={latestDeployment.status} />
            </div>
          )}

          {latestDeployment?.status === "failed" && (
            <div className="p-3 rounded-md border border-red-500/30 bg-red-500/5">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-red-500" />
                  <span className="text-sm font-medium text-red-500">Deployment Failed</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setMonitoringDismissed(false)}
                  data-testid="button-view-failure-logs"
                >
                  <Terminal className="h-3 w-3 mr-1" />
                  View Logs
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{latestDeployment.error || "An error occurred during deployment"}</p>
            </div>
          )}

          {(!latestDeployment || latestDeployment.status === "failed") && (
            <div className="space-y-3">
              {!showSettings && !apiToken && (
                <p className="text-sm text-muted-foreground">
                  Configure your deploy settings to get started. Click the gear icon above to set your provider and API token.
                </p>
              )}
              <Button
                onClick={() => {
                  if (!apiToken) {
                    setShowSettings(true);
                    toast({ title: "Configure first", description: "Add your API token to deploy", variant: "destructive" });
                    return;
                  }
                  deployMutation.mutate();
                }}
                disabled={deployMutation.isPending || !projectId || !hasFiles}
                className="w-full"
                size="lg"
                data-testid="button-deploy-cloud"
              >
                {deployMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Starting Deploy...
                  </>
                ) : (
                  <>
                    <Cloud className="h-4 w-4 mr-2" />
                    Deploy to {provider === "netlify" ? "Netlify" : "Railway"}
                  </>
                )}
              </Button>
              {!hasFiles && (
                <p className="text-xs text-muted-foreground text-center">
                  Generate some code first to deploy your app
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {showMonitoring && hasMonitorableDeployment && latestDeployment && (
        <DeployMonitoringPanel
          projectId={String(projectId)}
          deployment={latestDeployment}
          apiToken={apiToken}
        />
      )}

      {deployHistory.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4" />
              Deploy History
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {deployHistory.map((d) => {
                const config = STATUS_CONFIG[d.status] || STATUS_CONFIG.pending;
                const StatusIcon = config.icon;
                return (
                  <div key={d.id} className="flex items-center gap-3 p-2 rounded-md border" data-testid={`deploy-history-${d.id}`}>
                    <StatusIcon className={`h-4 w-4 ${config.color} ${d.status !== "live" && d.status !== "failed" ? "animate-spin" : ""}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium capitalize">{d.provider}</span>
                        <Badge variant="secondary" className="text-xs">{config.label}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {new Date(d.createdAt).toLocaleString()}
                        {d.url && ` • ${d.url}`}
                      </p>
                    </div>
                    {d.url && d.status === "live" && (
                      <Button variant="ghost" size="icon" asChild data-testid={`button-open-deploy-${d.id}`}>
                        <a href={d.url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DeployMonitoringPanel({
  projectId,
  deployment,
  apiToken,
}: {
  projectId: string;
  deployment: DeploymentRecord;
  apiToken: string;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "logs" | "analytics">("overview");

  const { data: serviceStatus, isLoading: statusLoading } = useQuery<ServiceStatus>({
    queryKey: ["/api/deploy", projectId, "deployments", deployment.id, "status-check"],
    queryFn: async () => {
      if (!apiToken) return null;
      const res = await fetch(`/api/deploy/${projectId}/deployments/${deployment.id}/status-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiToken }),
      });
      return res.json();
    },
    enabled: !!apiToken,
    refetchInterval: 15000,
  });

  const { data: logsData, isLoading: logsLoading } = useQuery<{ logs: DeployLogEntry[] }>({
    queryKey: ["/api/deploy", projectId, "deployments", deployment.id, "logs"],
    queryFn: async () => {
      if (!apiToken) return { logs: [] };
      const res = await fetch(`/api/deploy/${projectId}/deployments/${deployment.id}/logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiToken }),
      });
      return res.json();
    },
    enabled: !!apiToken && activeTab === "logs",
    refetchInterval: 10000,
  });

  const { data: analyticsData, isLoading: analyticsLoading } = useQuery<DeployAnalytics>({
    queryKey: ["/api/deploy", projectId, "deployments", deployment.id, "analytics"],
    queryFn: async () => {
      if (!apiToken) return null;
      const res = await fetch(`/api/deploy/${projectId}/deployments/${deployment.id}/analytics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiToken }),
      });
      return res.json();
    },
    enabled: !!apiToken && activeTab === "analytics",
    refetchInterval: 30000,
  });

  const tabs = [
    { id: "overview" as const, label: "Overview", icon: Activity },
    { id: "logs" as const, label: "Logs", icon: Terminal },
    { id: "analytics" as const, label: "Analytics", icon: BarChart3 },
  ];

  if (!apiToken) {
    return (
      <Card>
        <CardContent className="py-6">
          <p className="text-sm text-muted-foreground text-center">
            Enter your API token in settings above to view monitoring data.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="deploy-monitoring-panel">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Activity className="h-4 w-4" />
          Deployment Monitoring
        </CardTitle>
        <div className="flex gap-1 mt-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-200 ${
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
                data-testid={`tab-monitoring-${tab.id}`}
              >
                <Icon className="h-3 w-3" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </CardHeader>
      <CardContent>
        {activeTab === "overview" && (
          <MonitoringOverview
            deployment={deployment}
            serviceStatus={serviceStatus}
            isLoading={statusLoading}
          />
        )}
        {activeTab === "logs" && (
          <MonitoringLogs
            logs={logsData?.logs || []}
            storedLogs={deployment.logs || []}
            isLoading={logsLoading}
          />
        )}
        {activeTab === "analytics" && (
          <MonitoringAnalytics
            analytics={analyticsData}
            isLoading={analyticsLoading}
          />
        )}
      </CardContent>
    </Card>
  );
}

function MonitoringOverview({
  deployment,
  serviceStatus,
  isLoading,
}: {
  deployment: DeploymentRecord;
  serviceStatus?: ServiceStatus | null;
  isLoading: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="p-3 rounded-xl border bg-muted/20">
          <div className="flex items-center gap-2 mb-1">
            <Activity className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Health</span>
          </div>
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${serviceStatus?.healthy ? "bg-emerald-500" : "bg-red-500"}`} />
              <span className="text-sm font-medium" data-testid="text-health-status">
                {serviceStatus?.healthy ? "Healthy" : "Unhealthy"}
              </span>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl border bg-muted/20">
          <div className="flex items-center gap-2 mb-1">
            <Server className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Provider</span>
          </div>
          <span className="text-sm font-medium capitalize" data-testid="text-provider-name">{deployment.provider}</span>
        </div>

        <div className="p-3 rounded-xl border bg-muted/20">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Last Deploy</span>
          </div>
          <span className="text-xs font-medium" data-testid="text-last-deploy-time">
            {new Date(deployment.updatedAt).toLocaleString()}
          </span>
        </div>

        <div className="p-3 rounded-xl border bg-muted/20">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Status</span>
          </div>
          <Badge
            variant="outline"
            className={`text-xs ${STATUS_CONFIG[deployment.status]?.color || ""}`}
            data-testid="badge-deploy-status"
          >
            {STATUS_CONFIG[deployment.status]?.label || deployment.status}
          </Badge>
        </div>
      </div>

      {deployment.url && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 p-3 rounded-xl border bg-muted/20">
            <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
            <code className="text-xs flex-1 truncate" data-testid="text-monitoring-url">{deployment.url}</code>
            <Button variant="ghost" size="icon" className="h-7 w-7" asChild data-testid="button-monitoring-open-url">
              <a href={deployment.url} target="_blank" rel="noopener noreferrer">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </Button>
          </div>

          <QRCodeDisplay url={deployment.url} />
        </div>
      )}

      {serviceStatus?.lastChecked && (
        <p className="text-xs text-muted-foreground text-center">
          Last checked: {new Date(serviceStatus.lastChecked).toLocaleTimeString()}
          {serviceStatus.deployCount != null && ` • ${serviceStatus.deployCount} total deploys`}
        </p>
      )}
    </div>
  );
}

function QRCodeDisplay({ url }: { url: string }) {
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(url)}&bgcolor=1a1a1a&color=ffffff`;

  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border bg-muted/20">
      <img
        src={qrUrl}
        alt="QR code for deployed site"
        className="w-[60px] h-[60px] rounded-lg"
        data-testid="img-qr-code"
      />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium">Mobile Access</p>
        <p className="text-xs text-muted-foreground">Scan to open on your phone</p>
      </div>
    </div>
  );
}

function MonitoringLogs({
  logs,
  storedLogs,
  isLoading,
}: {
  logs: DeployLogEntry[];
  storedLogs: string[];
  isLoading: boolean;
}) {
  const allLogs = logs.length > 0 ? logs : storedLogs.map((msg) => ({
    timestamp: "",
    message: msg,
    level: msg.toLowerCase().includes("error") ? "error" as const : "info" as const,
  }));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="ml-2 text-sm text-muted-foreground">Loading logs...</span>
      </div>
    );
  }

  if (allLogs.length === 0) {
    return (
      <div className="text-center py-8">
        <Terminal className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
        <p className="text-sm text-muted-foreground">No logs available</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-[240px]">
      <div className="font-mono text-xs space-y-0.5 p-2 rounded-xl bg-black/80 dark:bg-black/60" data-testid="deploy-logs-viewer">
        {allLogs.map((entry, i) => (
          <div
            key={i}
            className={`flex gap-2 px-2 py-0.5 rounded ${
              entry.level === "error"
                ? "text-red-400 bg-red-500/10"
                : entry.level === "warning"
                ? "text-yellow-400"
                : "text-emerald-300"
            }`}
          >
            {entry.timestamp && (
              <span className="text-muted-foreground/60 shrink-0">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
            )}
            <span className="break-all">{entry.message}</span>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}

function MonitoringAnalytics({
  analytics,
  isLoading,
}: {
  analytics?: DeployAnalytics | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="ml-2 text-sm text-muted-foreground">Loading analytics...</span>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="text-center py-8">
        <BarChart3 className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
        <p className="text-sm text-muted-foreground">No analytics available</p>
      </div>
    );
  }

  const cards = [
    analytics.siteName && {
      label: "Site Name",
      value: analytics.siteName,
      icon: Globe,
    },
    analytics.lastDeployTime && {
      label: "Last Deploy",
      value: new Date(analytics.lastDeployTime).toLocaleString(),
      icon: Clock,
    },
    analytics.deployDuration != null && {
      label: "Deploy Duration",
      value: `${analytics.deployDuration}s`,
      icon: Zap,
    },
    analytics.totalDeploys != null && {
      label: "Total Deploys",
      value: String(analytics.totalDeploys),
      icon: History,
    },
    {
      label: "Status",
      value: STATUS_CONFIG[analytics.currentStatus]?.label || analytics.currentStatus,
      icon: Activity,
    },
    analytics.bandwidth && {
      label: "Bandwidth",
      value: `${analytics.bandwidth.used}/${analytics.bandwidth.limit} ${analytics.bandwidth.unit}`,
      icon: BarChart3,
    },
    analytics.formSubmissions != null && {
      label: "Form Submissions",
      value: String(analytics.formSubmissions),
      icon: Server,
    },
  ].filter(Boolean) as { label: string; value: string; icon: typeof Globe }[];

  return (
    <div className="grid grid-cols-2 gap-3" data-testid="analytics-grid">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div key={card.label} className="p-3 rounded-xl border bg-muted/20">
            <div className="flex items-center gap-2 mb-1">
              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">{card.label}</span>
            </div>
            <span className="text-sm font-medium" data-testid={`text-analytics-${card.label.toLowerCase().replace(/\s+/g, "-")}`}>
              {card.value}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function DeployProgressBar({ status }: { status: DeployStatus }) {
  const steps: { key: DeployStatus; label: string }[] = [
    { key: "uploading", label: "Upload" },
    { key: "building", label: "Build" },
    { key: "deploying", label: "Deploy" },
    { key: "live", label: "Live" },
  ];

  const currentIndex = steps.findIndex((s) => s.key === status);

  return (
    <div className="flex items-center gap-1">
      {steps.map((step, i) => {
        const isActive = i === currentIndex;
        const isDone = i < currentIndex;
        return (
          <div key={step.key} className="flex-1">
            <div
              className={`h-1.5 rounded-full transition-colors ${
                isDone ? "bg-emerald-500" : isActive ? "bg-blue-500 animate-pulse" : "bg-muted"
              }`}
            />
            <p className={`text-xs mt-1 text-center ${isActive ? "text-blue-500 font-medium" : isDone ? "text-emerald-500" : "text-muted-foreground"}`}>
              {step.label}
            </p>
          </div>
        );
      })}
    </div>
  );
}
