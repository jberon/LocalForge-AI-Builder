import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Zap, FolderOpen, Briefcase, Search, BookOpen, ExternalLink, Loader2, User, CheckCircle2, UtensilsCrossed, Rocket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { PrivacyBadge } from "@/components/privacy-badge";
import { ConnectionPill } from "@/components/connection-pill";
import { useWorkspace } from "@/contexts/workspace-context";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DocumentationPage } from "@/components/documentation-page";
import { GitPublishingPanel } from "@/components/git-publishing-panel";
import { AgentControlCenter } from "@/components/agent-control-center";
import { ProjectCompare } from "@/components/project-compare";
import { TemplateGallery } from "@/components/template-gallery";
import { ContinuousWorkPanel } from "@/components/continuous-work/continuous-work-panel";
import { DesignSystemPicker } from "@/components/design-system-picker";
import { ImportFromUrl } from "@/components/import-from-url";
import { CodeImportDialog } from "@/components/code-import-dialog";
import { TemplateSelector } from "@/components/template-selector";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { MobileHomeScreen } from "@/components/home/mobile-home-screen";
import { HomeSidebar } from "@/components/home/home-sidebar";
import { PromptComposer } from "@/components/home/prompt-composer";
import { RecentProjectsGrid } from "@/components/home/recent-projects-grid";
import { FirstRunBanner } from "@/components/home/first-run-banner";
import { WelcomeOverlay } from "@/components/welcome-overlay";
import { IdleTipPill } from "@/components/idle-tip-pill";
import { useGlobalShortcuts } from "@/hooks/use-global-shortcuts";
import { useSidebar } from "@/components/ui/sidebar";
import { playClick } from "@/lib/sound";
import type { Project } from "@shared/schema";

type ProjectListItem = Pick<Project, "id" | "name" | "updatedAt"> & { messageCount?: number } & Record<string, any>;

const STARTER_PROMPTS: Array<{ id: string; label: string; icon: typeof User; prompt: string }> = [
  { id: "portfolio", label: "Portfolio site", icon: User, prompt: "Build a clean personal portfolio site with an about section, a project gallery, and a contact form." },
  { id: "habits", label: "Habit tracker", icon: CheckCircle2, prompt: "Build a habit tracker where I can add daily habits, check them off each day, and see my streaks." },
  { id: "recipes", label: "Recipe box", icon: UtensilsCrossed, prompt: "Build a recipe box app where I can save recipes, search them by ingredient, and view step-by-step instructions." },
  { id: "landing", label: "Landing page", icon: Rocket, prompt: "Build a modern startup landing page with a hero, feature highlights, pricing tiers, and a sign-up call to action." },
];

interface HomeScreenProps {
  projects: ProjectListItem[];
  onCreateProject: () => void;
  onSelectProject: (id: string) => void;
  onGenerate: (prompt: string, mode: "app" | "design") => void;
  isGenerating: boolean;
  isConnected: boolean;
  testModeActive?: boolean;
  testModeConnected?: boolean;
  onOpenSettings?: () => void;
  onNavigateAnalytics?: () => void;
}

export function HomeScreen({
  projects,
  onCreateProject,
  onSelectProject,
  onGenerate,
  isGenerating,
  isConnected,
  testModeActive = false,
  testModeConnected = false,
  onOpenSettings,
  onNavigateAnalytics,
}: HomeScreenProps) {
  const [, navigate] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [activeNav, setActiveNav] = useState("Home");
  const [compareProjects, setCompareProjects] = useState<{ idA: string; idB: string } | null>(null);
  const [showDesignPicker, setShowDesignPicker] = useState(false);
  const [selectedDesignPresetId, setSelectedDesignPresetId] = useState<string | undefined>();
  const [showImportUrl, setShowImportUrl] = useState(false);
  const [showCodeImport, setShowCodeImport] = useState(false);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [autopilotActive, setAutopilotActive] = useState(false);
  const { toast } = useToast();

  const isMobile = useIsMobile();

  const handleSubmit = () => {
    if (prompt.trim() && !isGenerating && isConnected) {
      playClick();
      onGenerate(prompt.trim(), "app");
      setPrompt("");
    }
  };

  const handleStarter = (text: string) => {
    setPrompt(text);
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('[data-testid="textarea-home-prompt"]')?.focus();
    });
  };



  const handleTemplateCompose = async (templateIds: string[], projectName: string) => {
    try {
      const res = await apiRequest("POST", "/api/projects", { name: projectName });
      const project = await res.json();
      const composeRes = await apiRequest("POST", `/api/projects/${project.id}/template-compose`, {
        templateIds,
        projectName,
      });
      const result = await composeRes.json();
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setShowTemplateSelector(false);
      onSelectProject(project.id);
    } catch (error) {
      toast({ title: "Template compose failed", description: error instanceof Error ? error.message : "Unknown error", variant: "destructive" });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleNavClick = (label: string) => {
    if (label === "Analytics" && onNavigateAnalytics) {
      onNavigateAnalytics();
      return;
    }
    if (label === "Settings") {
      navigate("/settings");
      return;
    }
    if (label === "Agents") {
      navigate("/agents");
      return;
    }
    setActiveNav(label);
  };

  const recentProjects = projects
    .filter(p => p.messages && p.messages.length > 0 || p.generatedCode || (p.generatedFiles && p.generatedFiles.length > 0))
    .slice(0, 6);
  const hasRecent = recentProjects.length > 0;

  const SIDEBAR_WIDTH_KEY = "localforge-sidebar-width";
  const SIDEBAR_MIN = 180;
  const SIDEBAR_MAX = 420;
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 220;
    const stored = window.localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const n = stored ? parseInt(stored, 10) : NaN;
    return Number.isFinite(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX ? n : 220;
  });
  const resizingRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    }
  }, [sidebarWidth]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, e.clientX));
      setSidebarWidth(next);
    };
    const onUp = () => {
      if (resizingRef.current) {
        resizingRef.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const sidebarStyle = {
    "--sidebar-width": `${sidebarWidth}px`,
    "--sidebar-width-icon": "3rem",
  } as React.CSSProperties;

  if (isMobile) {
    return (
      <>
        {projects.length === 0 && <WelcomeOverlay />}
        <MobileHomeScreen
          projects={projects}
          onCreateProject={onCreateProject}
          onSelectProject={onSelectProject}
          onGenerate={onGenerate}
          isGenerating={isGenerating}
          isConnected={isConnected}
          testModeActive={testModeActive}
          testModeConnected={testModeConnected}
        />
      </>
    );
  }

  return (
    <SidebarProvider style={sidebarStyle} data-testid="home-screen">
      {projects.length === 0 && <WelcomeOverlay />}
      <HomeShortcutsAndTip
        onOpenSettings={() => navigate("/settings")}
        recentProjects={recentProjects}
        onSelectProject={onSelectProject}
        showIdleTip={activeNav === "Home" && !compareProjects}
      />
      <div className="flex h-screen w-full">
        <HomeSidebar
          activeNav={activeNav}
          onNavClick={handleNavClick}
          onCreateProject={onCreateProject}
          onImportCode={() => setShowCodeImport(true)}
          onTemplateSelect={() => setShowTemplateSelector(true)}
          autopilotActive={autopilotActive}
        />

        <div
          onMouseDown={startResize}
          className="hidden md:block w-1 cursor-col-resize bg-transparent hover:bg-primary/40 active:bg-primary/60 transition-colors group-data-[state=collapsed]/sidebar-wrapper:hidden"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          data-testid="handle-sidebar-resize"
          title="Drag to resize sidebar"
        />

        <main className="flex-1 overflow-y-auto min-w-0">
          {compareProjects ? (
            <ProjectCompare
              projectIdA={compareProjects.idA}
              projectIdB={compareProjects.idB}
              onClose={() => setCompareProjects(null)}
              allProjects={projects.map(p => ({ id: p.id, name: p.name }))}
            />
          ) : activeNav === "Projects" ? (
            <AgentControlCenter
              onSelectProject={onSelectProject}
              onCreateProject={onCreateProject}
              onCompareProjects={(idA, idB) => setCompareProjects({ idA, idB })}
            />
          ) : activeNav === "Templates" ? (
            <div className="p-6">
              <TemplateGallery
                onSelectTemplate={(templatePrompt) => {
                  setPrompt(templatePrompt);
                  setActiveNav("Home");
                }}
                onSelectProject={(projectId) => {
                  onSelectProject(projectId);
                }}
              />
            </div>
          ) : activeNav === "Autopilot" ? (
            <AutopilotView projects={projects} onSelectProject={onSelectProject} onSessionChange={setAutopilotActive} />
          ) : activeNav === "BusinessHub" ? (
            <BusinessHubView projects={projects} />
          ) : activeNav === "KnowledgeBase" ? (
            <KnowledgeBaseView projects={projects} />
          ) : activeNav === "Documentation" ? (
            <DocumentationPage onBack={() => setActiveNav("Home")} />
          ) : activeNav === "GitPublishing" ? (
            <GitPublishingPanel
              onBack={() => setActiveNav("Home")}
              projects={projects.map(p => ({ id: p.id, name: p.name }))}
            />
          ) : (
            <div className={`flex flex-col items-center px-4 min-h-full relative ${hasRecent ? "pt-12 pb-16" : "justify-center pb-16"}`}>
              <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full border border-border/50 bg-background/70 px-2 py-1 shadow-sm backdrop-blur-lg">
                <HomeConnectionPill onOpenSettings={onOpenSettings} />
                <div className="h-4 w-px bg-border/60" aria-hidden />
                <PrivacyBadge />
                <div className="h-4 w-px bg-border/60" aria-hidden />
                <ThemeToggle />
              </div>

              <div className="text-center mb-10 space-y-3 max-w-[640px]">
                <h1 className="text-hero text-foreground" data-testid="text-greeting">
                  {projects.length === 0
                    ? (isConnected ? "What do you want to build?" : "Welcome to LocalForge")
                    : "What do you want to make?"}
                </h1>
                {projects.length === 0 && !isConnected && (
                  <p className="text-subline" data-testid="text-welcome-subtitle">
                    Connect to an AI model, then describe what you want to build.
                  </p>
                )}
                {projects.length === 0 && isConnected && (
                  <p className="text-subline" data-testid="text-welcome-subtitle">
                    Describe an app. We'll build it locally.
                  </p>
                )}
                {projects.length > 0 && (
                  <p className="text-subline" data-testid="text-welcome-subtitle">
                    Describe an idea, refine a project, or pick up where you left off.
                  </p>
                )}
              </div>

              {projects.length === 0 && !isConnected && !testModeActive && (
                <FirstRunBanner
                  onOpenSettings={onOpenSettings}
                  onTryItNow={() => {
                    const el = document.querySelector<HTMLTextAreaElement>('[data-testid="textarea-home-prompt"]');
                    el?.focus();
                  }}
                  isConnected={isConnected}
                  testModeActive={testModeActive}
                  testModeConnected={testModeConnected}
                />
              )}

              <PromptComposer
                prompt={prompt}
                setPrompt={setPrompt}
                mode="app"
                setMode={() => {}}
                onSubmit={handleSubmit}
                onKeyDown={handleKeyDown}
                isGenerating={isGenerating}
                isConnected={isConnected}
                selectedDesignPresetId={selectedDesignPresetId}
                onOpenDesignPicker={() => setShowDesignPicker(true)}
                onOpenImportUrl={() => setShowImportUrl(true)}
              />

              {isConnected && !prompt.trim() && !hasRecent && (
                <div
                  className="w-full max-w-[600px] mt-5 flex flex-wrap items-center justify-center gap-2"
                  data-testid="starter-prompts"
                >
                  {STARTER_PROMPTS.map((s) => {
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.id}
                        onClick={() => handleStarter(s.prompt)}
                        className="group inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3.5 py-1.5 text-sm text-muted-foreground transition-all duration-200 hover:bg-muted hover:text-foreground hover:border-primary/30"
                        data-testid={`button-starter-${s.id}`}
                      >
                        <Icon className="h-3.5 w-3.5 opacity-60 transition-opacity group-hover:opacity-100" />
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <RecentProjectsGrid
                projects={recentProjects}
                onSelectProject={onSelectProject}
                onViewAll={() => setActiveNav("Projects")}
              />
            </div>
          )}
        </main>
      </div>
      <DesignSystemPicker
        open={showDesignPicker}
        onOpenChange={setShowDesignPicker}
        onSelectPreset={(preset) => setSelectedDesignPresetId(preset.id)}
        selectedPresetId={selectedDesignPresetId}
      />
      <ImportFromUrl
        open={showImportUrl}
        onOpenChange={setShowImportUrl}
        onImportComplete={(generatedPrompt) => setPrompt(generatedPrompt)}
      />
      <CodeImportDialog
        open={showCodeImport}
        onOpenChange={setShowCodeImport}
        onImportComplete={(projectId) => onSelectProject(projectId)}
      />
      <TemplateSelector
        open={showTemplateSelector}
        onOpenChange={setShowTemplateSelector}
        onSelectTemplates={handleTemplateCompose}
      />
    </SidebarProvider>
  );
}

function BusinessHubView({ projects }: { projects: ProjectListItem[] }) {
  const [, navigate] = useLocation();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || "");

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-20 text-muted-foreground">
        <FolderOpen className="h-12 w-12 mb-4 opacity-30" />
        <p className="text-lg font-medium">No projects yet</p>
        <p className="text-sm mt-1">Create a project first, then launch your AI executive team</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b px-6 py-3 flex items-center gap-3">
        <Briefcase className="h-4 w-4 text-primary" />
        <label className="text-sm text-muted-foreground">Project:</label>
        <select
          className="bg-background border rounded px-2 py-1 text-sm"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          data-testid="select-business-hub-project"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button
          className="ml-auto text-sm text-primary hover:underline"
          onClick={() => navigate(`/business-hub/${selectedProjectId}`)}
          data-testid="button-open-business-hub"
        >
          Open Full View
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        <BusinessHubInline projectId={selectedProjectId} />
      </div>
    </div>
  );
}

function BusinessHubInline({ projectId }: { projectId: string }) {
  const { toast } = useToast();
  const [budget, setBudget] = useState("50.00");
  const [isStarting, setIsStarting] = useState(false);

  const { data: hubData, isLoading } = useQuery<{
    hub: any;
    isRunning: boolean;
    currentPhase: string | null;
    executives: any[];
  }>({
    queryKey: ["/api/projects", projectId, "business-hub"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/business-hub`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 5000,
  });

  const handleStart = async () => {
    setIsStarting(true);
    try {
      const budgetCents = Math.round(parseFloat(budget) * 100);
      await apiRequest("POST", `/api/projects/${projectId}/business-hub/start`, {
        budget: budgetCents,
        config: { pace: "balanced", maxIterations: 5, webSearchEnabled: true },
      });
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({ title: "Executive team started" });
    } catch (err: any) {
      toast({ title: "Failed to start", description: err.message, variant: "destructive" });
    } finally {
      setIsStarting(false);
    }
  };

  const handleStop = async () => {
    try {
      await apiRequest("POST", `/api/projects/${projectId}/business-hub/stop`);
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "business-hub"] });
      toast({ title: "Executive team stopped" });
    } catch (err) {
      console.warn("[home-screen] Failed to stop business hub", err);
    }
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-20 text-muted-foreground">Loading...</div>;
  }

  const hub = hubData?.hub;
  const isRunning = hubData?.isRunning || false;
  const executives = hubData?.executives || [];

  return (
    <div className="p-6 space-y-6">
      <div className="grid grid-cols-5 gap-3">
        {executives.map((exec: any) => (
          <div key={exec.id} className="p-3 rounded-lg border text-center space-y-1" data-testid={`card-exec-inline-${exec.id}`}>
            <div className="text-2xl">{exec.emoji}</div>
            <div className="text-xs font-medium truncate">{exec.name}</div>
            <div className="text-xs text-muted-foreground truncate">{exec.title}</div>
          </div>
        ))}
      </div>

      {hub && (
        <div className="flex items-center gap-4 text-sm">
          <span className="text-muted-foreground">Budget: ${(hub.budget / 100).toFixed(2)}</span>
          <span className="text-muted-foreground">Spent: ${(hub.budgetSpent / 100).toFixed(2)}</span>
          <span className="text-muted-foreground">Status: {hub.status}</span>
          {hubData?.currentPhase && (
            <Badge variant="secondary" className="text-xs">{hubData.currentPhase}</Badge>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        {!isRunning && !hub && (
          <>
            <input
              type="number"
              className="border rounded px-3 py-1.5 text-sm bg-background w-32"
              placeholder="Budget ($)"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              step="0.01"
              min="0"
              data-testid="input-inline-budget"
            />
            <button
              className="px-4 py-1.5 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90 disabled:opacity-50"
              onClick={handleStart}
              disabled={isStarting}
              data-testid="button-inline-start"
            >
              {isStarting ? "Starting..." : "Start Executive Team"}
            </button>
          </>
        )}
        {isRunning && (
          <button
            className="px-4 py-1.5 bg-destructive text-destructive-foreground rounded text-sm hover:bg-destructive/90"
            onClick={handleStop}
            data-testid="button-inline-stop"
          >
            Stop Team
          </button>
        )}
        {hub && !isRunning && (
          <button
            className="px-4 py-1.5 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90"
            onClick={handleStart}
            data-testid="button-inline-restart"
          >
            Resume Team
          </button>
        )}
      </div>
    </div>
  );
}

function KnowledgeBaseView({ projects }: { projects: ProjectListItem[] }) {
  const [, navigate] = useLocation();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || "");

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-20 text-muted-foreground">
        <FolderOpen className="h-12 w-12 mb-4 opacity-30" />
        <p className="text-lg font-medium">No projects yet</p>
        <p className="text-sm mt-1">Create a project first, then build your research knowledge base</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b px-6 py-3 flex items-center gap-3">
        <Search className="h-4 w-4 text-primary" />
        <label className="text-sm text-muted-foreground">Project:</label>
        <select
          className="bg-background border rounded px-2 py-1 text-sm"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          data-testid="select-kb-project"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button
          className="ml-auto text-sm text-primary hover:underline flex items-center gap-1"
          onClick={() => navigate(`/knowledge-base/${selectedProjectId}`)}
          data-testid="button-open-knowledge-base"
        >
          Open Full View
          <ExternalLink className="h-3 w-3" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <KnowledgeBaseInline projectId={selectedProjectId} />
      </div>
    </div>
  );
}

function KnowledgeBaseInline({ projectId }: { projectId: string }) {
  const [, navigate] = useLocation();

  const { data: kbData, isLoading } = useQuery<{
    knowledgeBase: any;
    isResearching: boolean;
    entryCount: number;
  }>({
    queryKey: ["/api/projects", projectId, "knowledge-base"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/knowledge-base`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 10000,
  });

  const { data: entriesData } = useQuery<{ entries: any[]; total: number }>({
    queryKey: ["/api/projects", projectId, "knowledge-base", "entries", "inline"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/knowledge-base/entries?limit=5`);
      return res.json();
    },
    enabled: !!projectId && !!kbData?.knowledgeBase,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Loading...
      </div>
    );
  }

  const kb = kbData?.knowledgeBase;
  const entries = entriesData?.entries || [];

  if (!kb) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center space-y-4 px-6">
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
          <BookOpen className="h-7 w-7 text-primary" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium">No Knowledge Base Yet</p>
          <p className="text-xs text-muted-foreground max-w-sm">
            Research topics relevant to your project. The AI will gather and structure
            knowledge to inform code generation.
          </p>
        </div>
        <button
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm hover:bg-primary/90 transition-colors"
          onClick={() => navigate(`/knowledge-base/${projectId}`)}
          data-testid="button-inline-start-kb"
        >
          Set Up Knowledge Base
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4" data-testid="kb-inline-view">
      <div className="flex items-center gap-4 text-sm">
        <Badge variant="secondary" className="text-xs">
          {kbData?.entryCount ?? 0} entries
        </Badge>
        <span className="text-xs text-muted-foreground capitalize">
          Status: {kb.status}
        </span>
        {kb.lastResearchedAt && (
          <span className="text-xs text-muted-foreground">
            Last researched: {new Date(kb.lastResearchedAt).toLocaleDateString()}
          </span>
        )}
        {kbData?.isResearching && (
          <Badge variant="default" className="text-xs animate-pulse">
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            Researching
          </Badge>
        )}
      </div>

      {entries.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground font-medium">Recent Entries</p>
          {entries.map((entry: any) => (
            <div key={entry.id} className="p-3 rounded-lg border text-sm space-y-1" data-testid={`kb-inline-entry-${entry.id}`}>
              <div className="font-medium text-sm truncate">{entry.title}</div>
              <p className="text-xs text-muted-foreground line-clamp-2">
                {entry.summary || entry.content?.substring(0, 150)}
              </p>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">{entry.category}</Badge>
                {entry.sourceUrl && (
                  <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-primary/70 hover:text-primary flex items-center gap-0.5">
                    <ExternalLink className="h-2.5 w-2.5" />
                    Source
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        className="w-full px-4 py-2 border rounded-lg text-sm text-muted-foreground hover:bg-muted/50 transition-colors"
        onClick={() => navigate(`/knowledge-base/${projectId}`)}
        data-testid="button-inline-view-all-kb"
      >
        View Full Knowledge Base
      </button>
    </div>
  );
}

function AutopilotView({ projects, onSelectProject, onSessionChange }: { projects: ProjectListItem[]; onSelectProject: (id: string) => void; onSessionChange?: (active: boolean) => void }) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || "");

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-20 text-muted-foreground">
        <FolderOpen className="h-12 w-12 mb-4 opacity-30" />
        <p className="text-lg font-medium">No projects yet</p>
        <p className="text-sm mt-1">Create a project first, then use Autopilot to build it continuously</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b px-6 py-3 flex items-center gap-3">
        <Zap className="h-4 w-4 text-amber-500" />
        <label className="text-sm text-muted-foreground">Project:</label>
        <select
          className="bg-background border rounded px-2 py-1 text-sm"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          data-testid="select-autopilot-project"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
      {selectedProjectId && (
        <ContinuousWorkPanel projectId={selectedProjectId} onSessionChange={onSessionChange} />
      )}
    </div>
  );
}

function HomeShortcutsAndTip({
  onOpenSettings,
  recentProjects,
  onSelectProject,
  showIdleTip,
}: {
  onOpenSettings: () => void;
  recentProjects: ProjectListItem[];
  onSelectProject: (id: string) => void;
  showIdleTip: boolean;
}) {
  const { toggleSidebar } = useSidebar();
  const [navIdx, setNavIdx] = useState<number>(-1);

  useGlobalShortcuts({
    onOpenSettings,
    onToggleSidebar: toggleSidebar,
    onFocusComposer: () => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-testid="textarea-home-prompt"]');
      el?.focus();
    },
    onNavigateProjectPrev: () => {
      if (recentProjects.length === 0) return;
      setNavIdx((i) => {
        const next = i <= 0 ? recentProjects.length - 1 : i - 1;
        const p = recentProjects[next];
        if (p) onSelectProject(p.id);
        return next;
      });
    },
    onNavigateProjectNext: () => {
      if (recentProjects.length === 0) return;
      setNavIdx((i) => {
        const next = i >= recentProjects.length - 1 ? 0 : i + 1;
        const p = recentProjects[next];
        if (p) onSelectProject(p.id);
        return next;
      });
    },
  });

  return showIdleTip ? <IdleTipPill /> : null;
}

function HomeConnectionPill({ onOpenSettings }: { onOpenSettings?: () => void }) {
  const w = useWorkspace();
  return (
    <ConnectionPill
      state={w.connectionState}
      provider={w.activeProvider}
      testModeActive={w.testModeActive}
      testModeConnected={w.testModeConnected}
      loadedModel={w.loadedModel}
      endpoint={w.settings?.endpoint ?? null}
      tokensPerSecond={w.telemetry?.lastTokensPerSecond ?? null}
      onOpenSettings={onOpenSettings}
    />
  );
}
