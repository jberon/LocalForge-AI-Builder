import { useState, useCallback } from "react";
import { useLLMConnection } from "@/hooks/use-llm-connection";
import { useServiceHealth } from "@/hooks/use-service-health";
import { useParams, Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft,
  Play,
  Square,
  Briefcase,
  Users,
  FileText,
  Activity,
  Loader2,
  Settings,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Wifi,
  WifiOff,
  Download,
  Package,
  Code,
  Target,
} from "lucide-react";
import { ExecutiveCard } from "@/components/business-hub/executive-card";
import { BudgetDisplay } from "@/components/business-hub/budget-display";
import { ActivityFeed } from "@/components/business-hub/activity-feed";
import { DeliverableViewer } from "@/components/business-hub/deliverable-viewer";
import { GoalTracker } from "@/components/business-hub/goal-tracker";
import { PhaseIndicator } from "@/components/business-hub/phase-indicator";
import { useBusinessHubStream, type BusinessHubEvent } from "@/hooks/use-business-hub-stream";

type ActivePanel = "activity" | "deliverables" | "goals";

export default function BusinessHubPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { connectionState } = useLLMConnection();
  const isOffline = connectionState === "disconnected";
  const { serperConfigured, serperReachable, cloudActive, cloudReachable, cloudProvider } = useServiceHealth();
  const serperUnavailable = !serperConfigured || !serperReachable;
  const cloudUnavailable = cloudActive && !cloudReachable;

  const [budget, setBudget] = useState("50.00");
  const [pace, setPace] = useState("balanced");
  const [maxIterations, setMaxIterations] = useState("5");
  const [isStarting, setIsStarting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>("activity");
  const [activeExecId, setActiveExecId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<string>("");
  const [currentIteration, setCurrentIteration] = useState(0);

  const { data: hubData, isLoading: isHubLoading } = useQuery<{
    hub: any;
    isRunning: boolean;
    currentPhase: string | null;
    executives: Array<{
      id: string;
      name: string;
      title: string;
      emoji: string;
      expertise: string[];
      budgetPhilosophy: string;
    }>;
  }>({
    queryKey: ["/api/projects", projectId, "business-hub"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/business-hub`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 5000,
  });

  const { data: activitiesData } = useQuery<{ activities: any[] }>({
    queryKey: ["/api/projects", projectId, "business-hub", "activities"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/business-hub/activities?limit=50`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 10000,
  });

  const { data: deliverablesData } = useQuery<{ deliverables: any[] }>({
    queryKey: ["/api/projects", projectId, "business-hub", "deliverables"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/business-hub/deliverables`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 10000,
  });

  const onEvent = useCallback((event: BusinessHubEvent) => {
    if (event.type === "executive_working") {
      setActiveExecId(event.data.executiveId as string);
      setActiveAction(`Working on ${event.data.phase}...`);
    } else if (event.type === "executive_complete") {
      setActiveExecId(null);
      setActiveAction("");
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub", "activities"] });
    } else if (event.type === "deliverable_created") {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub", "deliverables"] });
      toast({ title: "New deliverable", description: event.data.title as string });
    } else if (event.type === "budget_update") {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
    } else if (event.type === "iteration_start") {
      setCurrentIteration(event.data.iteration as number);
    } else if (event.type === "budget_exhausted") {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({
        title: "Budget exhausted",
        description: "The executive team has used the entire budget and stopped.",
        variant: "destructive",
      });
    } else if (event.type === "complete") {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({ title: "Executive team finished", description: `Completed ${event.data.totalIterations} iterations` });
      setActiveExecId(null);
      setActiveAction("");
    }
  }, [projectId, queryClient, toast]);

  const { events, connected } = useBusinessHubStream({
    projectId,
    enabled: hubData?.isRunning || false,
    onEvent,
  });

  const handleStart = async () => {
    if (!projectId) return;
    setIsStarting(true);
    try {
      const budgetCents = Math.round(parseFloat(budget) * 100);
      let serperApiKey: string | undefined;
      try {
        const saved = localStorage.getItem("llm-settings");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.serperApiKey) serperApiKey = parsed.serperApiKey;
        }
      } catch (err) {
        console.warn("[business-hub] Failed to read LLM settings from localStorage", err);
      }
      await apiRequest("POST", `/api/projects/${projectId}/business-hub/start`, {
        budget: budgetCents,
        config: {
          pace,
          maxIterations: parseInt(maxIterations),
          webSearchEnabled: true,
        },
        ...(serperApiKey ? { serperApiKey } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({ title: "Executive team started", description: "Your AI business team is now working." });
    } catch (err: any) {
      toast({ title: "Failed to start", description: err.message, variant: "destructive" });
    } finally {
      setIsStarting(false);
    }
  };

  const handleStop = async () => {
    if (!projectId) return;
    try {
      await apiRequest("POST", `/api/projects/${projectId}/business-hub/stop`);
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({ title: "Executive team paused" });
    } catch (err: any) {
      toast({ title: "Failed to stop", description: err.message, variant: "destructive" });
    }
  };

  const hub = hubData?.hub;
  const isRunning = hubData?.isRunning || false;
  const executives = hubData?.executives || [];
  const activities = activitiesData?.activities || [];
  const deliverables = deliverablesData?.deliverables || [];
  const currentPhase = hubData?.currentPhase;
  const budgetExhausted = hub && hub.budgetSpent >= hub.budget && hub.budget > 0;

  const strategy = hub?.strategy || {};
  const hasStrategy = !!strategy.businessModel;

  if (isHubLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh md:h-dvh flex flex-col bg-background" data-testid="business-hub-page">
      {(isOffline || serperUnavailable || cloudUnavailable) && (
        <div className="space-y-0" data-testid="banner-business-hub-offline">
          {isOffline && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <WifiOff className="h-3.5 w-3.5" />
              <span>AI features are unavailable while disconnected.</span>
            </div>
          )}
          {cloudUnavailable && !isOffline && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <WifiOff className="h-3.5 w-3.5" />
              <span>{cloudProvider} cloud provider is unreachable. AI features may be limited.</span>
            </div>
          )}
          {serperUnavailable && !isOffline && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <WifiOff className="h-3.5 w-3.5" />
              <span>
                {!serperConfigured
                  ? "Web research requires a Serper API key. Configure one in Settings for real market data."
                  : "Serper web search is currently unreachable. Market research will use AI-only analysis."}
              </span>
            </div>
          )}
        </div>
      )}
      <div className="border-b border-border/30 px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <Link href="/">
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl" data-testid="button-back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="p-2.5 rounded-2xl bg-primary/8">
            <Briefcase className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-semibold text-xl tracking-tight">Business Hub</h1>
              {isRunning && (
                connected ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-amber-500" />
                )
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isRunning ? (
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Team active
                </span>
              ) : budgetExhausted ? (
                <span className="flex items-center gap-2 text-amber-500">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Budget exhausted — increase budget to continue
                </span>
              ) : (
                "AI executive team for your app"
              )}
            </p>
          </div>
           <div className="flex w-full items-center justify-end gap-3 sm:w-auto sm:shrink-0">
            {hub && (
              <div className="hidden md:block">
                <BudgetDisplay budget={hub.budget} budgetSpent={hub.budgetSpent} />
              </div>
            )}
            {isRunning ? (
              <Button variant="destructive" size="sm" className="rounded-xl" onClick={handleStop} data-testid="button-stop">
                <Square className="h-4 w-4 mr-1.5" />
                Stop
              </Button>
            ) : (
              <Button size="sm" className="rounded-xl" onClick={handleStart} disabled={isStarting || isOffline || cloudUnavailable} data-testid="button-start">
                {isStarting ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Play className="h-4 w-4 mr-1.5" />}
                {hub ? "Resume Team" : "Start Team"}
              </Button>
            )}
          </div>
        </div>

        {isRunning && currentPhase && (
          <PhaseIndicator currentPhase={currentPhase} iteration={currentIteration} />
        )}
      </div>

      <div className="flex-1 min-h-0 min-w-0 flex flex-col md:flex-row md:overflow-hidden">
        <div className="w-full md:w-72 border-b md:border-b-0 md:border-r border-border/30 flex flex-col shrink-0 bg-muted/20 md:overflow-hidden">
          <div className="px-4 py-3.5 border-b border-border/30">
            <h3 className="font-medium text-sm flex items-center gap-2.5 tracking-tight">
              <Users className="h-4 w-4 text-muted-foreground" />
              Executive Team
            </h3>
          </div>
          <div className="max-h-[30dvh] md:max-h-none md:flex-1 overflow-y-auto p-3 space-y-2.5">
            {executives.map((exec) => (
              <ExecutiveCard
                key={exec.id}
                executive={exec}
                isActive={activeExecId === exec.id}
                currentAction={activeExecId === exec.id ? activeAction : undefined}
              />
            ))}
          </div>

          {!isRunning && (
            <div className="p-4 border-t border-border/30 space-y-3">
              {hub && (
                <div className="md:hidden">
                  <BudgetDisplay budget={hub.budget} budgetSpent={hub.budgetSpent} />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="budget" className="text-xs text-muted-foreground">Budget ($)</Label>
                <Input
                  id="budget"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="50.00"
                  type="number"
                  step="0.01"
                  min="0"
                  className="rounded-xl"
                  data-testid="input-budget"
                />
              </div>

              <div
                className="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground hover:text-foreground transition-colors duration-200"
                onClick={() => setShowSettings(!showSettings)}
                data-testid="toggle-hub-settings"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Settings</span>
                {showSettings ? <ChevronUp className="h-3.5 w-3.5 ml-auto" /> : <ChevronDown className="h-3.5 w-3.5 ml-auto" />}
              </div>

              {showSettings && (
                <div className="space-y-3 animate-in fade-in">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Pace</Label>
                    <Select value={pace} onValueChange={setPace}>
                      <SelectTrigger className="h-9 text-xs rounded-xl" data-testid="select-pace">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="careful">Careful (5s delay)</SelectItem>
                        <SelectItem value="balanced">Balanced (2s delay)</SelectItem>
                        <SelectItem value="fast">Fast (0.5s delay)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Max Iterations</Label>
                    <Input
                      value={maxIterations}
                      onChange={(e) => setMaxIterations(e.target.value)}
                      type="number"
                      min="1"
                      max="50"
                      className="h-9 text-xs rounded-xl"
                      data-testid="input-max-iterations"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 min-h-[20rem] md:min-h-0 flex flex-col overflow-hidden">
          <div className="border-b border-border/30 px-3 sm:px-5 py-2.5 flex min-w-0 items-center gap-1.5 overflow-x-auto">
            <Button
              variant={activePanel === "activity" ? "secondary" : "ghost"}
              size="sm"
              className="shrink-0 rounded-xl"
              onClick={() => setActivePanel("activity")}
              data-testid="panel-tab-team"
            >
              <Activity className="h-4 w-4 mr-1.5" />
              Activity
              {activities.length > 0 && (
                <Badge variant="secondary" className="ml-1.5 text-xs py-0.5 rounded-full">{activities.length}</Badge>
              )}
            </Button>
            <Button
              variant={activePanel === "deliverables" ? "secondary" : "ghost"}
              size="sm"
              className="shrink-0 rounded-xl"
              onClick={() => setActivePanel("deliverables")}
              data-testid="panel-tab-deliverables"
            >
              <FileText className="h-4 w-4 mr-1.5" />
              Deliverables
              {deliverables.length > 0 && (
                <Badge variant="secondary" className="ml-1.5 text-xs py-0.5 rounded-full">{deliverables.length}</Badge>
              )}
            </Button>
            <Button
              variant={activePanel === "goals" ? "secondary" : "ghost"}
              size="sm"
              className="shrink-0 rounded-xl"
              onClick={() => setActivePanel("goals")}
              data-testid="panel-tab-goals"
            >
              <Target className="h-4 w-4 mr-1.5" />
              Goals
            </Button>
            {deliverables.length > 0 && (
              <div className="ml-auto">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl"
                      data-testid="button-export-strategy-pack"
                    >
                      <Package className="h-4 w-4 mr-1.5" />
                      Strategy Pack
                      <ChevronDown className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-xl">
                    <DropdownMenuItem
                      onClick={() => {
                        window.open(`/api/projects/${projectId}/business-hub/export?format=pdf`, "_blank");
                      }}
                      data-testid="export-strategy-pack-pdf"
                    >
                      <FileText className="h-3.5 w-3.5 mr-2" />
                      Download PDF
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        window.open(`/api/projects/${projectId}/business-hub/export?format=md`, "_blank");
                      }}
                      data-testid="export-strategy-pack-md"
                    >
                      <Code className="h-3.5 w-3.5 mr-2" />
                      Download Markdown
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        window.open(`/api/projects/${projectId}/business-hub/export?format=zip`, "_blank");
                      }}
                      data-testid="export-strategy-pack-zip"
                    >
                      <Download className="h-3.5 w-3.5 mr-2" />
                      Download ZIP Bundle
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-hidden p-5">
            {activePanel === "activity" && (
              <div className="h-full flex flex-col gap-4">
                {hasStrategy && (
                  <Card data-testid="card-strategy">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Current Strategy</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {strategy.businessModel && (
                        <div>
                          <span className="text-muted-foreground">Model:</span>{" "}
                          <span className="font-medium">{strategy.businessModel}</span>
                        </div>
                      )}
                      {strategy.targetAudience && (
                        <div>
                          <span className="text-muted-foreground">Audience:</span>{" "}
                          <span>{strategy.targetAudience}</span>
                        </div>
                      )}
                      {strategy.valueProposition && (
                        <div>
                          <span className="text-muted-foreground">Value Prop:</span>{" "}
                          <span>{strategy.valueProposition}</span>
                        </div>
                      )}
                      {strategy.pricingApproach && (
                        <div>
                          <span className="text-muted-foreground">Pricing:</span>{" "}
                          <span>{strategy.pricingApproach}</span>
                        </div>
                      )}
                      {strategy.keyChannels?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          <span className="text-muted-foreground">Channels:</span>
                          {strategy.keyChannels.map((c: string) => (
                            <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
                <div className="flex-1 overflow-hidden">
                  <ActivityFeed events={events} activities={activities} />
                </div>
              </div>
            )}

            {activePanel === "deliverables" && projectId && (
              <DeliverableViewer deliverables={deliverables} projectId={projectId} />
            )}

            {activePanel === "goals" && projectId && (
              <GoalTracker projectId={projectId} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
