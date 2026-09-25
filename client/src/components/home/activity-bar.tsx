import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { ThemeToggle } from "@/components/theme-toggle";
import { Hammer, FolderTree, Database, TestTube, ListChecks, Activity, Brain, GitBranch, ImageIcon, Zap, WifiOff, BarChart3, Workflow, Library, GitCompare, AlertCircle, Share2, Sparkles, MoreHorizontal, ChevronUp, ChevronDown, Search, ClipboardList, PenTool, Shield } from "lucide-react";
import { useWorkspace } from "@/contexts/workspace-context";

interface BarItem {
  key: string;
  icon: typeof Hammer;
  label: string;
  panelKey: string;
  stateKey: string;
  feature?: string;
  iconClass?: string;
  badge?: number;
  action?: "toggle" | "set";
}

const ESSENTIAL_ITEMS: BarItem[] = [
  { key: "files", icon: FolderTree, label: "Files", panelKey: "showFileExplorer", stateKey: "showFileExplorer", feature: "file-explorer" },
  { key: "versions", icon: GitCompare, label: "Versions", panelKey: "showVersionHistory", stateKey: "showVersionHistory" },
  { key: "errors", icon: AlertCircle, label: "Errors", panelKey: "showErrorRecovery", stateKey: "showErrorRecovery" },
  { key: "search", icon: Search, label: "Code Search", panelKey: "showCodeSearch", stateKey: "showCodeSearch" },
  { key: "security", icon: Shield, label: "Security", panelKey: "showSecurityPanel", stateKey: "showSecurityPanel" },
  { key: "canvas", icon: PenTool, label: "Design Canvas", panelKey: "showDesignCanvas", stateKey: "showDesignCanvas" },
  { key: "share", icon: Share2, label: "Share / Export", panelKey: "showShareDialog", stateKey: "", action: "set" },
];

const MORE_ITEMS: BarItem[] = [
  { key: "components", icon: Library, label: "Components", panelKey: "showComponentLibrary", stateKey: "showComponentLibrary" },
  { key: "database", icon: Database, label: "Database", panelKey: "showDatabasePanel", stateKey: "showDatabasePanel", feature: "database-panel" },
  { key: "prompt", icon: Sparkles, label: "Enhance Prompt", panelKey: "showPromptEnhancer", stateKey: "", action: "toggle" },
  { key: "pipeline", icon: Workflow, label: "Build Progress", panelKey: "showBuildProgress", stateKey: "showBuildProgress", feature: "build-progress" },
  { key: "testing", icon: TestTube, label: "Testing", panelKey: "showSelfTesting", stateKey: "showSelfTesting", feature: "self-testing" },
  { key: "features", icon: ListChecks, label: "Features", panelKey: "showFeatureManifest", stateKey: "showFeatureManifest", feature: "feature-manifest" },
  { key: "dashboard", icon: Activity, label: "Dashboard", panelKey: "showProjectDashboard", stateKey: "showProjectDashboard", feature: "project-dashboard" },
  { key: "ai-insights", icon: Brain, label: "AI Insights", panelKey: "showAIInsights", stateKey: "showAIInsights", feature: "ai-insights" },
  { key: "intelligence", icon: BarChart3, label: "Intelligence", panelKey: "showIntelligenceDashboard", stateKey: "showIntelligenceDashboard", feature: "intelligence-dashboard" },
  { key: "parallel", icon: GitBranch, label: "Parallel", panelKey: "showParallelExecution", stateKey: "showParallelExecution", feature: "parallel-execution" },
  { key: "smart-model", icon: Zap, label: "Smart Model", panelKey: "showSmartModel", stateKey: "showSmartModel", feature: "smart-model" },
  { key: "image-import", icon: ImageIcon, label: "Import Design", panelKey: "showImageImport", stateKey: "", feature: "image-import", action: "set" },
  { key: "hooks", icon: Zap, label: "Hooks", panelKey: "showHooksConfig", stateKey: "showHooksConfig", feature: "hooks-config" },
  { key: "research", icon: Search, label: "Research", panelKey: "showKnowledgeBase", stateKey: "showKnowledgeBase" },
  { key: "task-board", icon: ClipboardList, label: "Task Board", panelKey: "showTaskBoard", stateKey: "showTaskBoard" },
];

export function ActivityBar() {
  const w = useWorkspace();
  const [, navigate] = useLocation();
  const { isFeatureVisible, setActiveProjectId, health, checkConnection, isGenerating, isPlanning } = w;
  const { togglePanel, setPanel } = w.panels;
  const llmConnected = !!w.llmConnected;
  const testModeConnected = w.testModeConnected;
  const errorCount = w.appErrors.length;
  const [showMore, setShowMore] = useState(false);

  const panelStates: Record<string, boolean> = {
    showFileExplorer: w.panels.showFileExplorer,
    showDatabasePanel: w.panels.showDatabasePanel,
    showBuildProgress: w.panels.showBuildProgress,
    showSelfTesting: w.panels.showSelfTesting,
    showFeatureManifest: w.panels.showFeatureManifest,
    showProjectDashboard: w.panels.showProjectDashboard,
    showAIInsights: w.panels.showAIInsights,
    showIntelligenceDashboard: w.panels.showIntelligenceDashboard,
    showParallelExecution: w.panels.showParallelExecution,
    showSmartModel: w.panels.showSmartModel,
    showImageImport: w.panels.showImageImport,
    showHooksConfig: w.panels.showHooksConfig,
    showComponentLibrary: w.panels.showComponentLibrary,
    showVersionHistory: w.panels.showVersionHistory,
    showErrorRecovery: w.panels.showErrorRecovery,
    showTaskBoard: w.panels.showTaskBoard,
    showDesignCanvas: w.panels.showDesignCanvas,
    showSecurityPanel: w.panels.showSecurityPanel,
    showCodeSearch: w.panels.showCodeSearch,
  };

  const getActive = (stateKey: string): boolean => {
    if (!stateKey) return false;
    return panelStates[stateKey] ?? false;
  };

  const handleClick = (item: BarItem) => {
    if (item.key === "research" && w.activeProjectId) {
      navigate(`/knowledge-base/${w.activeProjectId}`);
      return;
    }
    if (item.action === "set") {
      setPanel(item.panelKey, true);
    } else {
      togglePanel(item.panelKey);
    }
  };

  const renderItem = (item: BarItem) => {
    if (item.feature && !isFeatureVisible(item.feature)) return null;
    const active = getActive(item.stateKey);
    const isError = item.key === "errors";
    const isAI = item.key === "ai-insights";

    return (
      <Tooltip key={item.key}>
        <TooltipTrigger asChild>
          <Button
            variant={active ? "secondary" : "ghost"}
            size="icon"
            onClick={() => handleClick(item)}
            data-testid={`button-strip-${item.key}`}
            className={`${active ? "toggle-elevate toggle-elevated" : ""} relative h-9 w-9 transition-colors duration-200`}
          >
            <item.icon className={`h-[18px] w-[18px] ${
              isError && errorCount > 0 ? "text-red-500" :
              isAI && (isGenerating || isPlanning) ? "text-purple-500 animate-pulse" :
              ""
            }`} />
            {isError && errorCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-red-500 text-[9px] text-white flex items-center justify-center font-medium">
                {errorCount > 9 ? "9+" : errorCount}
              </span>
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  };

  const visibleMoreItems = MORE_ITEMS.filter(i => !i.feature || isFeatureVisible(i.feature));

  return (
    <div className="flex flex-col h-full min-h-0 w-[52px] min-w-[52px] overflow-y-auto overflow-x-hidden border-r border-border/40 bg-sidebar/80 backdrop-blur-xl shrink-0">
      <div className="flex flex-col items-center pt-3 pb-2 gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveProjectId(null)}
              data-testid="button-strip-home"
              className="h-9 w-9 transition-colors duration-200"
            >
              <Hammer className="h-[18px] w-[18px] text-primary" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">Home</TooltipContent>
        </Tooltip>
      </div>

      <div className="mx-2.5 border-t border-border/30" />

      <div className="flex flex-col items-center py-2.5 gap-1.5">
        {ESSENTIAL_ITEMS.map(renderItem)}
      </div>

      {visibleMoreItems.length > 0 && (
        <>
          <div className="mx-2.5 border-t border-border/30" />
          <div className="flex flex-col items-center py-2 gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowMore(!showMore)}
                  data-testid="button-strip-more"
                  className="h-8 w-8 transition-colors duration-200"
                >
                  {showMore ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{showMore ? "Show less" : "More tools"}</TooltipContent>
            </Tooltip>
            {showMore && (
              <div className="flex flex-col items-center gap-1.5 animate-in fade-in">
                {visibleMoreItems.map(renderItem)}
              </div>
            )}
          </div>
        </>
      )}

      <div className="mt-auto flex flex-col items-center gap-1.5 py-3 border-t border-border/30">
        {(llmConnected || testModeConnected) ? (
          <div
            className="flex items-center justify-center w-9 h-9"
            title={testModeConnected ? "Connected to Replit AI" : "Connected to LM Studio"}
            data-testid="indicator-strip-connected"
          >
            <div className={`w-2 h-2 rounded-full transition-colors duration-300 ${
              health && !health.isHealthy && health.consecutiveFailures > 0
                ? 'bg-amber-500 animate-pulse' 
                : 'bg-emerald-500'
            }`} />
          </div>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={checkConnection}
                data-testid="button-strip-reconnect"
                className="h-9 w-9 transition-colors duration-200"
              >
                <WifiOff className="h-[18px] w-[18px] text-amber-500" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Offline - Click to retry</TooltipContent>
          </Tooltip>
        )}
        <ThemeToggle />
      </div>
    </div>
  );
}
