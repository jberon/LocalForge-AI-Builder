import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Eye, Copy, Check, RefreshCw, Maximize2, Minimize2, FolderTree, Download, Play, Terminal, Search, Package, Wrench, ChevronDown, ExternalLink, Loader2, Zap, Hammer, Square, RotateCcw, MousePointer2, AlertTriangle, ShieldCheck, Beaker, MoreHorizontal } from "lucide-react";
import type { ConsoleLog } from "../console-panel";
import type { GeneratedFile } from "@shared/schema";
import { SnapshotTimeline } from "../snapshot-timeline";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export interface PreviewToolbarProps {
  activeTab: "preview" | "files" | "publish" | "console" | "search" | "e2e";
  setActiveTab: (tab: "preview" | "files" | "publish" | "console" | "search" | "e2e") => void;
  hasFullStackProject: boolean;
  generatedFiles: GeneratedFile[];
  devToolsExpanded: boolean;
  setDevToolsExpanded: (v: boolean) => void;
  consoleLogs: ConsoleLog[];
  isGenerating: boolean;
  isCompiling: boolean;
  bundleErrors: string[];
  bundledPreviewHtml: string | null;
  safeGeneratedFiles: GeneratedFile[];
  code: string;
  copied: boolean;
  isFullscreen: boolean;
  setIsFullscreen: (v: boolean) => void;
  visualEditorEnabled: boolean;
  setVisualEditorEnabled: (v: boolean) => void;
  handleRefresh: () => void;
  setShowTestPreview: (v: boolean) => void;
  localBuildStatus: "idle" | "writing" | "installing" | "building" | "running" | "error" | "stopped";
  localBuildPort: number | null;
  handleLocalBuild: () => void;
  handleStopLocalBuild: () => void;
  showLocalBuildLogs: boolean;
  setShowLocalBuildLogs: (v: boolean) => void;
  projectId?: string;
  handleCopy: () => void;
  canRegenerate: boolean;
  handleOpenRegenerate: () => void;
  onDownload: () => void;
  autoHealEnabled: boolean;
  setAutoHealEnabled: (v: boolean) => void;
  isHealing: boolean;
  healCount: number;
  onRunTests?: () => void;
  isTestRunning?: boolean;
  testProgress?: { current: number; total: number; scenarioName: string };
  lastTestResult?: { totalPassed: number; totalFailed: number } | null;
  onVerify?: () => void;
  isVerifying?: boolean;
  previewMode?: "live-server" | "quick-preview";
  setPreviewMode?: (mode: "live-server" | "quick-preview") => void;
  devServerUrl?: string | null;
}

export function PreviewToolbar({
  activeTab,
  setActiveTab,
  hasFullStackProject,
  generatedFiles,
  devToolsExpanded,
  setDevToolsExpanded,
  consoleLogs,
  isGenerating,
  isCompiling,
  bundleErrors,
  bundledPreviewHtml,
  safeGeneratedFiles,
  code,
  copied,
  isFullscreen,
  setIsFullscreen,
  visualEditorEnabled,
  setVisualEditorEnabled,
  handleRefresh,
  setShowTestPreview,
  localBuildStatus,
  localBuildPort,
  handleLocalBuild,
  handleStopLocalBuild,
  showLocalBuildLogs,
  setShowLocalBuildLogs,
  projectId,
  handleCopy,
  canRegenerate,
  handleOpenRegenerate,
  onDownload,
  autoHealEnabled,
  setAutoHealEnabled,
  isHealing,
  healCount,
  onRunTests,
  isTestRunning,
  testProgress,
  lastTestResult,
  onVerify,
  isVerifying,
  previewMode,
  setPreviewMode,
  devServerUrl,
}: PreviewToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b min-w-0">
      <div className="flex flex-[1_1_16rem] items-center gap-3 min-w-0 overflow-x-auto" aria-label="Preview views">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "preview" | "files" | "publish" | "console" | "search" | "e2e")}>
          <TabsList className="h-9">
            <TabsTrigger value="preview" className="text-sm gap-1.5" data-testid="tab-preview">
              <Eye className="h-4 w-4" />
              Preview
            </TabsTrigger>
            {hasFullStackProject && (
              <>
                <TabsTrigger value="files" className="text-sm gap-1.5" data-testid="tab-files">
                  <FolderTree className="h-4 w-4" />
                  Files
                  <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">{generatedFiles.length}</Badge>
                </TabsTrigger>
                <TabsTrigger value="publish" className="text-sm gap-1.5" data-testid="tab-publish">
                  <Package className="h-4 w-4" />
                  Publish
                </TabsTrigger>
                <div className="relative flex items-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDevToolsExpanded(!devToolsExpanded);
                    }}
                    className="text-sm gap-1.5 text-muted-foreground"
                    data-testid="button-dev-tools-toggle"
                  >
                    <Wrench className="h-4 w-4" />
                    Dev
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${devToolsExpanded ? 'rotate-180' : ''}`} />
                  </Button>
                  {devToolsExpanded && (
                    <div className="flex items-center ml-1 animate-in fade-in slide-in-from-left-2 duration-200">
                      <TabsTrigger value="search" className="text-sm gap-1.5" data-testid="tab-search">
                        <Search className="h-4 w-4" />
                        Search
                      </TabsTrigger>
                      <TabsTrigger value="console" className="text-sm gap-1.5" data-testid="tab-console">
                        <Terminal className="h-4 w-4" />
                        Console
                        {consoleLogs.length > 0 && (
                          <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">{consoleLogs.length}</Badge>
                        )}
                      </TabsTrigger>
                      <TabsTrigger value="e2e" className="text-sm gap-1.5" data-testid="tab-e2e">
                        <Beaker className="h-4 w-4" />
                        E2E
                      </TabsTrigger>
                    </div>
                  )}
                </div>
              </>
            )}
          </TabsList>
        </Tabs>
        {!isGenerating && hasFullStackProject && (
          <div className="flex items-center gap-2">
            {isCompiling ? (
              <Badge variant="secondary" className="gap-1.5 text-xs animate-pulse" data-testid="badge-compiling">
                <Loader2 className="h-3 w-3 animate-spin" />
                Compiling...
              </Badge>
            ) : bundleErrors.length > 0 ? (
              <Badge variant="destructive" className="gap-1.5 text-xs" data-testid="badge-build-error">
                <AlertTriangle className="h-3 w-3" />
                Build failed
              </Badge>
            ) : bundledPreviewHtml ? (
              <Badge variant="outline" className="gap-1.5 text-xs border-green-500/50 text-green-600 dark:text-green-400" data-testid="badge-build-success">
                <Check className="h-3 w-3" />
                {safeGeneratedFiles.length} files
              </Badge>
            ) : null}
          </div>
        )}
      </div>

      <div className="flex flex-[1_1_18rem] min-w-0 items-center gap-1 overflow-x-auto" aria-label="Preview actions">
        {/* Contextual: live/quick preview mode toggle (only with a dev server) */}
        {activeTab === "preview" && hasFullStackProject && projectId && devServerUrl && setPreviewMode && (
          <div className="flex items-center border rounded-md overflow-hidden mr-0.5" data-testid="preview-mode-toggle">
            <Button
              size="sm"
              variant={previewMode === "live-server" ? "default" : "ghost"}
              onClick={() => setPreviewMode("live-server")}
              className="gap-1 rounded-none h-7 text-xs px-2"
              title="Live dev server preview"
              data-testid="button-mode-live-server"
            >
              <div className="h-1.5 w-1.5 rounded-full bg-green-500" />
              Live
            </Button>
            <Button
              size="sm"
              variant={previewMode === "quick-preview" ? "default" : "ghost"}
              onClick={() => setPreviewMode("quick-preview")}
              className="gap-1 rounded-none h-7 text-xs px-2"
              title="Quick in-browser preview"
              data-testid="button-mode-quick-preview"
            >
              <Zap className="h-3 w-3" />
              Quick
            </Button>
          </div>
        )}

        {/* Contextual: local build status */}
        {activeTab === "preview" && hasFullStackProject && projectId && localBuildStatus === "running" && localBuildPort && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.open(`http://localhost:${localBuildPort}`, "_blank")}
            className="gap-1 text-green-600 border-green-600"
            title={`Open localhost:${localBuildPort}`}
            data-testid="button-open-local-build"
          >
            <ExternalLink className="h-3 w-3" />
            :{localBuildPort}
          </Button>
        )}
        {activeTab === "preview" && hasFullStackProject && projectId && ["writing", "installing", "building"].includes(localBuildStatus) && (
          <Badge variant="secondary" className="gap-1.5 text-xs animate-pulse">
            <Loader2 className="h-3 w-3 animate-spin" />
            {localBuildStatus === "writing" ? "Writing..." : localBuildStatus === "installing" ? "Installing..." : "Building..."}
          </Badge>
        )}

        {/* Contextual: test progress (only while running) */}
        {isTestRunning && (
          <Badge variant="secondary" className="gap-1.5 text-xs animate-pulse" data-testid="badge-test-progress">
            <Loader2 className="h-3 w-3 animate-spin" />
            {testProgress ? `${testProgress.current}/${testProgress.total}` : "Testing..."}
          </Badge>
        )}

        {/* Primary: Visual Editor + Refresh */}
        {activeTab === "preview" && (code || hasFullStackProject) && (
          <>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setVisualEditorEnabled(!visualEditorEnabled)}
              className={`toggle-elevate ${visualEditorEnabled ? "toggle-elevated text-primary" : ""}`}
              data-testid="button-visual-editor"
              title="Visual Editor - Click to edit elements"
            >
              <MousePointer2 className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleRefresh}
              data-testid="button-refresh-preview"
              title="Refresh preview (⌘R / Ctrl+R)"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </>
        )}

        {/* Overflow menu: secondary actions, progressively disclosed */}
        {(code || hasFullStackProject) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                data-testid="button-toolbar-more"
                title="More actions"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {activeTab === "preview" && (code || hasFullStackProject) && (
                <>
                  <DropdownMenuCheckboxItem
                    checked={autoHealEnabled}
                    onCheckedChange={setAutoHealEnabled}
                    data-testid="button-toggle-auto-heal"
                    className={isHealing ? "animate-pulse" : ""}
                  >
                    <Zap className="h-4 w-4 mr-2" />
                    Auto-heal
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuItem
                    onClick={onRunTests || (() => setShowTestPreview(true))}
                    disabled={isTestRunning || !code}
                    data-testid="button-test-preview"
                    title={lastTestResult ? `Last run: ${lastTestResult.totalPassed} passed, ${lastTestResult.totalFailed} failed` : undefined}
                  >
                    {isTestRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                    Run self-tests
                  </DropdownMenuItem>
                  {onVerify && (
                    <DropdownMenuItem
                      onClick={onVerify}
                      disabled={isVerifying || isGenerating || (!code && !hasFullStackProject)}
                      data-testid="button-verify-fix"
                    >
                      {isVerifying ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                      Verify &amp; fix
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                </>
              )}
              {code && (
                <>
                  <DropdownMenuItem onClick={handleCopy} data-testid="button-copy-code">
                    {copied ? <Check className="h-4 w-4 mr-2 text-green-500" /> : <Copy className="h-4 w-4 mr-2" />}
                    {copied ? "Copied" : "Copy code"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setIsFullscreen(!isFullscreen)} data-testid="button-fullscreen">
                    {isFullscreen ? <Minimize2 className="h-4 w-4 mr-2" /> : <Maximize2 className="h-4 w-4 mr-2" />}
                    {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  </DropdownMenuItem>
                </>
              )}
              {canRegenerate && (
                <DropdownMenuItem onClick={handleOpenRegenerate} data-testid="button-regenerate">
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Regenerate
                </DropdownMenuItem>
              )}
              {hasFullStackProject && projectId && (
                <>
                  <DropdownMenuSeparator />
                  {!["running", "writing", "installing", "building"].includes(localBuildStatus) && (
                    <DropdownMenuItem onClick={handleLocalBuild} data-testid="button-local-build">
                      <Hammer className="h-4 w-4 mr-2" />
                      Build &amp; run locally
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setShowLocalBuildLogs(!showLocalBuildLogs)} data-testid="button-build-logs">
                    <Terminal className="h-4 w-4 mr-2" />
                    Build logs
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Primary: version history, download, open in browser */}
        {(code || hasFullStackProject) && projectId && (
          <SnapshotTimeline projectId={projectId} />
        )}
        {(code || hasFullStackProject) && (
          <Button
            size="sm"
            variant="default"
            onClick={onDownload}
            className="gap-1.5"
            data-testid="button-download"
            title="Download project"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Download</span>
          </Button>
        )}
        {(code || hasFullStackProject) && projectId && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.open(`/preview/${projectId}`, "_blank")}
            className="gap-1.5"
            data-testid="button-open-browser"
            title="View in Browser"
          >
            <ExternalLink className="h-4 w-4" />
            <span className="hidden md:inline">View in Browser</span>
          </Button>
        )}
      </div>
    </div>
  );
}
