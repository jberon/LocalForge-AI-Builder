import { useState, useMemo, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Activity,
  Plus,
  GitCompare,
  LayoutGrid,
  Bot,
  Rocket,
  Bell,
  BellOff,
  Radio,
  BarChart3,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useIsMobile } from "@/hooks/use-mobile";
import { AgentsTab } from "./agents/agents-tab";
import { ProjectsTab } from "./agents/projects-tab";
import { ActivityTab } from "./agents/activity-tab";
import { MetricsDashboard } from "./agents/metrics-dashboard";
import { BatchLaunchWizard } from "./agents/batch-launch-wizard";
import { CompareView } from "./agents/compare-view";
import { RefactorDialog } from "./agents/refactor-dialog";
import { OnboardingBanner, shouldShowOnboardingBanner } from "./agents/onboarding-banner";
import { SkeletonPulse, formatTimeAgo, formatDuration, formatModelName } from "./agents/control-center-utils";
import type { TabView } from "./agents/control-center-utils";
import { useAgentSSE } from "./agents/use-agent-sse";
import { useAgentMutations } from "./agents/use-agent-mutations";
import { useAgentAudio } from "./agents/use-agent-audio";
import type { AgentJob, AgentEvent, ResourceInfo, QueueStats, GenerationStatus, ProjectSummary, PoolStats } from "@shared/agent-types";

export const friendlyStatus = (status: string): string => {
  const map: Record<string, string> = {
    queued: "Waiting in line",
    running: "Building",
    paused: "Paused",
    completed: "Done",
    failed: "Error",
    cancelled: "Stopped",
  };
  return map[status] || status;
};

interface AgentControlCenterProps {
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onCompareProjects?: (idA: string, idB: string) => void;
}

export function AgentControlCenter({
  onSelectProject,
  onCreateProject,
  onCompareProjects,
}: AgentControlCenterProps) {
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [activeTab, setActiveTab] = useState<TabView>("agents");
  const [search, setSearch] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const [sortField, setSortField] = useState<"updatedAt" | "name" | "createdAt">("updatedAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [filterStatus, setFilterStatus] = useState<"all" | "generating" | "has-code" | "empty">("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [expandedJob, setExpandedJob] = useState<string | null>(null);
  const [showCompareView, setShowCompareView] = useState(false);
  const [batchWizardOpen, setBatchWizardOpen] = useState(false);
  const [batchSelectedProjects, setBatchSelectedProjects] = useState<Set<string>>(new Set());
  const [batchPrompt, setBatchPrompt] = useState("");
  const [batchSearchFilter, setBatchSearchFilter] = useState("");
  const [dragOverJobId, setDragOverJobId] = useState<string | null>(null);
  const [refactorDialogOpen, setRefactorDialogOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => shouldShowOnboardingBanner());
  const dragSourceRef = useRef<string | null>(null);

  const { data: projects = [] } = useQuery<ProjectSummary[]>({ queryKey: ["/api/projects"], refetchInterval: 5000 });
  const { data: generationStatuses } = useQuery<{ activeCount: number; statuses: GenerationStatus[] }>({ queryKey: ["/api/projects/status/generations"], refetchInterval: 5000 });
  const { data: resources, isLoading: resourcesLoading } = useQuery<ResourceInfo>({ queryKey: ["/api/agent-queue/resources"], staleTime: Infinity });
  const { data: queueStats, isLoading: statsLoading } = useQuery<QueueStats>({ queryKey: ["/api/agent-queue/stats"], staleTime: Infinity });
  const { data: jobs = [], isLoading: jobsLoading } = useQuery<AgentJob[]>({ queryKey: ["/api/agent-queue/jobs"], staleTime: Infinity });
  const { data: events = [] } = useQuery<AgentEvent[]>({ queryKey: ["/api/agent-queue/events"], staleTime: Infinity });
  const { data: poolStats } = useQuery<PoolStats>({ queryKey: ["/api/parallel/pool/stats"], refetchInterval: 3000 });

  const { sseConnected } = useAgentSSE();
  const { audioEnabled, notificationsEnabled, toggleAudio, toggleNotifications } = useAgentAudio(jobs);
  const {
    cancelMutation, pauseMutation, resumeMutation, retryMutation,
    duplicateMutation, deleteMutation, clearCompletedMutation, reorderMutation,
  } = useAgentMutations();

  const statusMap = useMemo(() => { const map = new Map<string, GenerationStatus>(); generationStatuses?.statuses.forEach(s => map.set(s.projectId, s)); return map; }, [generationStatuses]);
  const activeCount = generationStatuses?.activeCount ?? 0;

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try {
      localStorage.setItem("localforge-onboarding-completed", "true");
      localStorage.removeItem("localforge-onboarding-skipped");
    } catch (err) {
      console.warn("[agent-control] Failed to save onboarding state to localStorage", err);
    }
  }, []);

  const handleDragStart = useCallback((jobId: string) => { dragSourceRef.current = jobId; }, []);
  const handleDragOver = useCallback((e: React.DragEvent, jobId: string) => { e.preventDefault(); if (dragSourceRef.current && dragSourceRef.current !== jobId) setDragOverJobId(jobId); }, []);
  const handleDragLeave = useCallback(() => { setDragOverJobId(null); }, []);
  const handleDrop = useCallback((targetJobId: string) => {
    const sourceId = dragSourceRef.current; setDragOverJobId(null); dragSourceRef.current = null;
    if (!sourceId || sourceId === targetJobId) return;
    const sourceJob = jobs.find(j => j.id === sourceId); const targetJob = jobs.find(j => j.id === targetJobId);
    if (sourceJob?.status === "queued" && targetJob?.status === "queued") reorderMutation.mutate({ jobId: sourceId, newPriority: targetJob.priority });
  }, [jobs, reorderMutation]);
  const handleDragEnd = useCallback(() => { setDragOverJobId(null); dragSourceRef.current = null; }, []);

  const handleReorder = useCallback((jobId: string, newIndex: number) => {
    const queuedJobs = jobs.filter(j => j.status === "queued");
    if (newIndex < 0 || newIndex >= queuedJobs.length) return;
    const targetJob = queuedJobs[newIndex];
    if (targetJob && targetJob.id !== jobId) {
      reorderMutation.mutate({ jobId, newPriority: targetJob.priority });
    }
  }, [jobs, reorderMutation]);

  const batchEnqueueMutation = useMutation({
    mutationFn: async (items: Array<{ projectId: string; projectName: string; prompt: string }>) => { const res = await apiRequest("POST", "/api/agent-queue/enqueue/batch", { items }); return res.json(); },
    onSuccess: (data: { enqueued: number; skipped: number; skippedDetails?: Array<{ projectName: string; reason: string }> }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/jobs"] }); queryClient.invalidateQueries({ queryKey: ["/api/agent-queue/stats"] }); queryClient.invalidateQueries({ queryKey: ["/api/projects/status/generations"] });
      if (data.skipped > 0 && data.skippedDetails) { toast({ title: `Launched ${data.enqueued} agents`, description: `${data.skipped} skipped (already active): ${data.skippedDetails.map(s => s.projectName).join(", ")}` }); }
      else { toast({ title: `Launched ${data.enqueued} agents` }); }
      setBatchWizardOpen(false); setBatchSelectedProjects(new Set()); setBatchPrompt(""); setBatchSearchFilter(""); setActiveTab("agents");
    },
    onError: () => { toast({ title: "Failed to launch batch", variant: "destructive" }); },
  });

  const handleBatchLaunch = useCallback(() => {
    if (batchSelectedProjects.size === 0 || !batchPrompt.trim()) return;
    const items = Array.from(batchSelectedProjects).map(projectId => ({ projectId, projectName: projects.find(p => p.id === projectId)?.name || "Unknown", prompt: batchPrompt.trim() }));
    batchEnqueueMutation.mutate(items);
  }, [batchSelectedProjects, batchPrompt, projects, batchEnqueueMutation]);

  const handleBatchProjectToggle = useCallback((projectId: string) => {
    setBatchSelectedProjects(prev => { const next = new Set(prev); if (next.has(projectId)) next.delete(projectId); else if (next.size < 10) next.add(projectId); return next; });
  }, []);

  const batchFilteredProjects = useMemo(() => {
    if (!batchSearchFilter.trim()) return projects;
    const q = batchSearchFilter.toLowerCase();
    return projects.filter(p => p.name.toLowerCase().includes(q));
  }, [projects, batchSearchFilter]);

  const handleOpenCompareView = useCallback(() => {
    if (compareSelection.length === 2) {
      setShowCompareView(true);
    }
  }, [compareSelection]);

  const handleCloseCompareView = useCallback(() => {
    setShowCompareView(false);
    setCompareMode(false);
    setCompareSelection([]);
  }, []);

  const handleCompareToggle = useCallback((projectId: string) => {
    setCompareSelection(prev => { if (prev.includes(projectId)) return prev.filter(id => id !== projectId); if (prev.length >= 2) return [prev[1], projectId]; return [...prev, projectId]; });
  }, []);

  const handleDeleteConfirm = useCallback(() => {
    if (deleteConfirm) {
      deleteMutation.mutate(deleteConfirm);
      setDeleteConfirm(null);
    }
  }, [deleteConfirm, deleteMutation]);

  const activeJobs = jobs.filter(j => j.status === "running" || j.status === "queued" || j.status === "paused");
  const completedJobs = jobs.filter(j => j.status === "completed" || j.status === "failed" || j.status === "cancelled");

  const filteredProjects = useMemo(() => {
    let result = [...projects];
    if (search.trim()) { const q = search.toLowerCase(); result = result.filter(p => p.name.toLowerCase().includes(q)); }
    if (filterStatus !== "all") { result = result.filter(p => { const status = statusMap.get(p.id); switch (filterStatus) { case "generating": return status?.status === "generating"; case "has-code": return p.hasCode; case "empty": return !p.hasCode && p.messageCount === 0; default: return true; } }); }
    result.sort((a, b) => { let cmp = 0; switch (sortField) { case "name": cmp = a.name.localeCompare(b.name); break; case "createdAt": cmp = a.createdAt - b.createdAt; break; default: cmp = a.updatedAt - b.updatedAt; break; } return sortOrder === "desc" ? -cmp : cmp; });
    return result;
  }, [projects, search, filterStatus, sortField, sortOrder, statusMap]);

  const tabs: { id: TabView; label: string; icon: typeof Activity; count?: number }[] = [
    { id: "agents", label: "Agents", icon: Bot, count: activeJobs.length || undefined },
    { id: "projects", label: "Projects", icon: LayoutGrid, count: projects.length || undefined },
    { id: "activity", label: "Activity", icon: Radio, count: events.length > 0 ? events.length : undefined },
    { id: "metrics", label: "Metrics", icon: BarChart3 },
  ];

  return (
    <div className={`${isMobile ? "px-4 pt-4 pb-20" : "p-6 max-w-[1200px] mx-auto"}`} data-testid="agent-control-center">
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className={`${isMobile ? "text-xl" : "text-2xl"} font-semibold text-foreground`} data-testid="text-control-center-title">Control Center</h1>
          {activeCount > 0 && (
            <Badge variant="secondary" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20 border gap-1" data-testid="badge-active-count">
              <Activity className="h-3 w-3 animate-pulse" />{activeCount} active
            </Badge>
          )}
          <div className="flex items-center gap-1" data-testid="indicator-sse-status" aria-live="polite" aria-label={sseConnected ? "Connected to live updates" : "Reconnecting to live updates"}>
            <div className={`w-2 h-2 rounded-full ${sseConnected ? "bg-emerald-500" : "bg-red-500 animate-pulse"}`} />
            <span className="text-[10px] text-muted-foreground">{sseConnected ? "Live" : "Reconnecting..."}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab === "projects" && !compareMode && !showCompareView && projects.length >= 2 && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCompareMode(true)} data-testid="button-compare">
              <GitCompare className="h-3.5 w-3.5" />{!isMobile && "Compare"}
            </Button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setRefactorDialogOpen(true)}
                  disabled={projects.length < 2}
                  data-testid="button-refactor"
                >
                  <Wrench className="h-3.5 w-3.5" />{!isMobile && "Refactor"}
                </Button>
              </span>
            </TooltipTrigger>
            {projects.length < 2 && (
              <TooltipContent data-testid="tooltip-refactor-disabled">
                Need at least 2 projects to refactor
              </TooltipContent>
            )}
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setBatchWizardOpen(true)}
                  disabled={projects.length < 2}
                  data-testid="button-batch-launch"
                >
                  <Rocket className="h-3.5 w-3.5" />{!isMobile && "Batch Launch"}
                </Button>
              </span>
            </TooltipTrigger>
            {projects.length < 2 && (
              <TooltipContent data-testid="tooltip-batch-launch-disabled">
                Need at least 2 projects to batch launch
              </TooltipContent>
            )}
          </Tooltip>
          <Button variant="ghost" size="icon" onClick={toggleAudio} title={audioEnabled ? "Sound on" : "Sound off"} data-testid="button-toggle-audio">
            {audioEnabled ? (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-muted-foreground"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
            )}
          </Button>
          <Button variant="ghost" size="icon" onClick={toggleNotifications} title={notificationsEnabled ? "Notifications on" : "Notifications off"} data-testid="button-toggle-notifications">
            {notificationsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4 text-muted-foreground" />}
          </Button>
          <Button variant="default" size="sm" className="gap-1.5" onClick={onCreateProject} data-testid="button-new-project">
            <Plus className="h-3.5 w-3.5" />New Project
          </Button>
        </div>
      </div>

      <div className="flex w-full min-w-0 items-center gap-1 mb-4 border-b border-border/40 overflow-x-auto" role="tablist" aria-label="Control center navigation">
        {tabs.map(tab => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`tabpanel-${tab.id}`}
            id={`tab-${tab.id}`}
            className={`flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${activeTab === tab.id ? "text-foreground border-primary" : "text-muted-foreground border-transparent hover:text-foreground"}`}
            onClick={() => setActiveTab(tab.id)}
            data-testid={`tab-${tab.id}`}
          >
            <tab.icon className="h-4 w-4" />{tab.label}
            {tab.count !== undefined && (<Badge variant="secondary" className="text-[10px] h-5 min-w-[20px] justify-center">{tab.count}</Badge>)}
          </button>
        ))}
      </div>

      {showOnboarding && projects.length === 0 && (
        <OnboardingBanner onDismiss={dismissOnboarding} onCreateProject={onCreateProject} />
      )}

      {activeTab === "agents" && (
        <div role="tabpanel" id="tabpanel-agents" aria-labelledby="tab-agents">
          {(resourcesLoading || jobsLoading) ? (
            <div className="space-y-3" data-testid="skeleton-loading">
              <div className="grid grid-cols-4 gap-3">
                {Array.from({length: 4}).map((_, i) => <SkeletonPulse key={i} className="h-20" />)}
              </div>
              <SkeletonPulse className="h-48" />
            </div>
          ) : (
            <AgentsTab
              activeJobs={activeJobs} completedJobs={completedJobs} allJobs={jobs}
              resources={resources} queueStats={queueStats} poolStats={poolStats}
              expandedJob={expandedJob} dragOverJobId={dragOverJobId}
              onExpandToggle={setExpandedJob} onSelectProject={onSelectProject} onCreateProject={onCreateProject}
              onPause={(id) => pauseMutation.mutate(id)} onResume={(id) => resumeMutation.mutate(id)}
              onRetry={(id) => retryMutation.mutate(id)} onCancel={(id) => cancelMutation.mutate(id)}
              onClearCompleted={() => setClearConfirmOpen(true)}
              onDragStart={handleDragStart} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
              onDrop={handleDrop} onDragEnd={handleDragEnd} onReorder={handleReorder}
              formatDuration={formatDuration} formatModelName={formatModelName}
            />
          )}
        </div>
      )}
      {activeTab === "projects" && (
        <div role="tabpanel" id="tabpanel-projects" aria-labelledby="tab-projects">
          {!showCompareView ? (
            <ProjectsTab
              filteredProjects={filteredProjects} statusMap={statusMap}
              search={search} filterStatus={filterStatus} sortField={sortField} sortOrder={sortOrder}
              viewMode={viewMode} compareMode={compareMode} compareSelection={compareSelection} isMobile={isMobile}
              onSearchChange={setSearch} onFilterStatusChange={setFilterStatus}
              onSortChange={(f, o) => { setSortField(f); setSortOrder(o); }}
              onViewModeChange={setViewMode}
              onCompareModeCancel={() => { setCompareMode(false); setCompareSelection([]); }}
              onCompareToggle={handleCompareToggle}
              onCompare={handleOpenCompareView}
              onSelectProject={onSelectProject}
              onDuplicate={(id) => duplicateMutation.mutate(id)}
              onDeleteConfirm={setDeleteConfirm}
              formatTimeAgo={formatTimeAgo}
            />
          ) : (
            <CompareView
              projects={projects}
              initialLeftId={compareSelection[0]}
              initialRightId={compareSelection[1]}
              onClose={handleCloseCompareView}
            />
          )}
        </div>
      )}
      {activeTab === "activity" && (
        <div role="tabpanel" id="tabpanel-activity" aria-labelledby="tab-activity">
          <ActivityTab events={events} onSelectProject={onSelectProject} formatTimeAgo={formatTimeAgo} />
        </div>
      )}
      {activeTab === "metrics" && (
        <div role="tabpanel" id="tabpanel-metrics" aria-labelledby="tab-metrics">
          <MetricsDashboard />
        </div>
      )}

      <AlertDialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Project</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete this project and all its data. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={handleDeleteConfirm} data-testid="button-confirm-delete">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BatchLaunchWizard
        open={batchWizardOpen} onOpenChange={setBatchWizardOpen}
        projects={projects} statusMap={statusMap} resources={resources}
        batchSelectedProjects={batchSelectedProjects} batchPrompt={batchPrompt}
        batchSearchFilter={batchSearchFilter} batchFilteredProjects={batchFilteredProjects}
        isPending={batchEnqueueMutation.isPending}
        onBatchProjectToggle={handleBatchProjectToggle} onBatchPromptChange={setBatchPrompt}
        onBatchSearchFilterChange={setBatchSearchFilter} onBatchLaunch={handleBatchLaunch}
        onClose={() => { setBatchWizardOpen(false); setBatchSelectedProjects(new Set()); setBatchPrompt(""); setBatchSearchFilter(""); }}
      />

      <RefactorDialog
        open={refactorDialogOpen}
        onOpenChange={setRefactorDialogOpen}
        projects={projects}
      />

      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear completed jobs?</AlertDialogTitle>
            <AlertDialogDescription>This will remove all completed, failed, and stopped jobs from the list. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => clearCompletedMutation.mutate()} data-testid="button-confirm-clear">Clear All</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
