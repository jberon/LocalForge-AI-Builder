import { memo } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FolderTree, Database, Brain, TestTube, Router, Layers, Library, GitCompare, AlertCircle, ClipboardList, PenTool, Shield, Search } from "lucide-react";
import { FileExplorer } from "@/components/file-explorer";
import { DatabasePanel } from "@/components/database-panel";
import { AIInsightsPanel } from "@/components/ai-insights-panel";
import { SelfTestingPanel } from "@/components/self-testing-panel";
import { SmartModelSettings } from "@/components/smart-model-settings";
import { ParallelExecutionPanel } from "@/components/parallel-execution-panel";
import { IntelligenceDashboardPanel } from "@/components/intelligence-dashboard-panel";
import { ProjectTeamPanel } from "@/components/project-team-panel";
import { ImageImportDialog } from "@/components/image-import-dialog";
import { HooksConfigDialog } from "@/components/hooks-config-dialog";
import { ComponentLibraryPanel } from "@/components/component-library-panel";
import { VersionHistoryPanel } from "@/components/version-history-panel";
import { ErrorRecoveryPanel } from "@/components/error-recovery-panel";
import { ShareProjectDialog } from "@/components/share-project-dialog";
import { TaskBoardPanel } from "@/components/task-board-panel";
import { DesignCanvas } from "@/components/design-canvas/design-canvas";
import { SecurityPanel } from "@/components/security-panel";
import { CodeSearchPanel } from "@/components/code-search-panel";
import { useWorkspace } from "@/contexts/workspace-context";

const MemoizedFileExplorer = memo(FileExplorer);
const MemoizedProjectTeamPanel = memo(ProjectTeamPanel);

function PanelHeader({ icon: Icon, title, description }: { icon: typeof FolderTree; title: string; description: string }) {
  return (
    <SheetHeader className="px-4 py-3 border-b border-border/40 bg-muted/30 backdrop-blur-sm">
      <SheetTitle className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
        <div className="flex items-center justify-center w-6 h-6 rounded-md bg-primary/10">
          <Icon className="h-3.5 w-3.5 text-primary" />
        </div>
        {title}
      </SheetTitle>
      <SheetDescription className="sr-only">{description}</SheetDescription>
    </SheetHeader>
  );
}

function PanelBody({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`h-[calc(100vh-57px)] overflow-y-auto ${className}`}>
      {children}
    </div>
  );
}

export function SidePanels() {
  const w = useWorkspace();
  const {
    activeProjectId,
    activeProject,
    settings,
    selectedFile,
    setSelectedFile,
    isGenerating,
    isPlanning,
    streamingCode,
    dreamTeamSettings,
    startDreamTeamDiscussion,
    toast,
    isFixingError,
    handleFixError,
    handleDismissError,
    handleDismissAllErrors,
    handleRestoreVersion,
    handleRestoreServerVersion,
    handleUseComponentInPrompt,
  } = w;
  const projects = w.projects;
  const errors = w.appErrors;
  const { setPanel } = w.panels;
  const {
    showFileExplorer,
    showDatabasePanel,
    showAIInsights,
    showSelfTesting,
    showSmartModel,
    showParallelExecution,
    showIntelligenceDashboard,
    showImageImport,
    showHooksConfig,
    showComponentLibrary,
    showVersionHistory,
    showErrorRecovery,
    showShareDialog,
    showTaskBoard,
    showDesignCanvas,
    showSecurityPanel,
    showCodeSearch,
  } = w.panels;

  return (
    <>
      <Sheet open={showFileExplorer} onOpenChange={(v) => setPanel('showFileExplorer', v)}>
        <SheetContent side="left" className="w-80 p-0 sm:max-w-sm">
          <PanelHeader icon={FolderTree} title="Files" description="Browse and select generated project files" />
          <PanelBody>
            {settings.useDualModels && (
              <div className="p-2.5 border-b border-border/30">
                <MemoizedProjectTeamPanel
                  projectId={activeProjectId}
                  llmSettings={{
                    endpoint: settings.endpoint,
                    plannerModel: settings.plannerModel,
                    builderModel: settings.builderModel,
                  }}
                />
              </div>
            )}
            
            {activeProject?.generatedFiles && activeProject.generatedFiles.length > 0 ? (
              <MemoizedFileExplorer
                files={activeProject.generatedFiles}
                selectedFile={selectedFile}
                onSelectFile={setSelectedFile}
                isGenerating={isGenerating}
                className="h-full"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-64 p-6 text-center">
                <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-muted/50 mb-3">
                  <FolderTree className="h-5 w-5 text-muted-foreground/40" />
                </div>
                <p className="text-sm font-medium text-muted-foreground">
                  No files generated yet
                </p>
                <p className="text-xs text-muted-foreground/60 mt-1.5 max-w-[200px]">
                  Start a conversation to generate your app
                </p>
              </div>
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showDatabasePanel} onOpenChange={(v) => setPanel('showDatabasePanel', v)}>
        <SheetContent side="right" className="w-[90vw] max-w-[1200px] sm:max-w-[1200px] p-0">
          <PanelHeader icon={Database} title="Database Explorer" description="Explore and manage your project database" />
          <PanelBody>
            <DatabasePanel />
          </PanelBody>
        </SheetContent>
      </Sheet>
      
      <Sheet open={showAIInsights} onOpenChange={(v) => setPanel('showAIInsights', v)}>
        <SheetContent side="right" className="w-[450px] sm:max-w-[450px] p-0" aria-describedby="ai-insights-desc">
          <span id="ai-insights-desc" className="sr-only">AI-powered insights and suggestions for your project</span>
          <div className="h-full">
            <AIInsightsPanel 
              projectId={activeProjectId || undefined} 
              isThinking={isGenerating || isPlanning}
              onClose={() => setPanel('showAIInsights', false)}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showSelfTesting} onOpenChange={(v) => setPanel('showSelfTesting', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={TestTube} title="Self-Testing" description="Run automated tests on your generated code" />
          <PanelBody className="p-4">
            <SelfTestingPanel
              projectId={activeProjectId || "default"}
              code={activeProject?.generatedCode || streamingCode || undefined}
            />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showSmartModel} onOpenChange={(v) => setPanel('showSmartModel', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={Router} title="Smart Model Routing" description="Configure how prompts are routed to different AI models" />
          <PanelBody className="p-4">
            <SmartModelSettings />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showParallelExecution} onOpenChange={(v) => setPanel('showParallelExecution', v)}>
        <SheetContent side="right" className="w-[420px] sm:max-w-[420px] p-0">
          <PanelHeader icon={Layers} title="Parallel Execution" description="Manage parallel task execution settings" />
          <PanelBody className="p-4">
            <ParallelExecutionPanel />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showIntelligenceDashboard} onOpenChange={(v) => setPanel('showIntelligenceDashboard', v)}>
        <SheetContent side="right" className="w-[420px] sm:max-w-[420px] p-0">
          <PanelHeader icon={Brain} title="Intelligence Dashboard" description="View AI model performance metrics and analytics" />
          <PanelBody className="p-4">
            <IntelligenceDashboardPanel />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <ImageImportDialog
        projectId={activeProjectId || "default"}
        open={showImageImport}
        onOpenChange={(v) => setPanel('showImageImport', v)}
        onCodeGenerated={(prompt) => {
          setPanel('showImageImport', false);
          w.setPromptEnhancerInput(prompt);
          toast({ title: "Design imported", description: "Prompt injected into chat. Review and send to generate code." });
        }}
      />

      <HooksConfigDialog
        open={showHooksConfig}
        onOpenChange={(v) => setPanel('showHooksConfig', v)}
        projectId={activeProjectId}
      />

      <Sheet open={showComponentLibrary} onOpenChange={(v) => setPanel('showComponentLibrary', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={Library} title="Component Library" description="Browse reusable components extracted from your projects" />
          <PanelBody className="p-4">
            <ComponentLibraryPanel
              projects={projects.map((p) => ({
                id: p.id,
                name: p.name,
              }))}
              onUseInPrompt={handleUseComponentInPrompt}
              currentProjectDescription={activeProject?.description || activeProject?.name || ""}
              currentProjectId={activeProjectId || undefined}
            />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showVersionHistory} onOpenChange={(v) => setPanel('showVersionHistory', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={GitCompare} title="Version History" description="View and restore previous versions of your project" />
          <PanelBody className="p-4">
            {activeProjectId && (
              <VersionHistoryPanel
                projectId={activeProjectId}
                isGenerating={isGenerating}
                onRestoreServer={handleRestoreServerVersion}
                onRestoreLegacy={handleRestoreVersion}
              />
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showErrorRecovery} onOpenChange={(v) => setPanel('showErrorRecovery', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={AlertCircle} title="Error Recovery" description="Review and fix generation errors with suggested solutions" />
          <PanelBody className="p-4">
            <ErrorRecoveryPanel
              errors={errors}
              onFixError={handleFixError}
              onDismiss={handleDismissError}
              onDismissAll={handleDismissAllErrors}
              isFixing={isFixingError}
              lastPrompt={activeProject?.lastPrompt}
            />
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showTaskBoard} onOpenChange={(v) => setPanel('showTaskBoard', v)}>
        <SheetContent side="right" className="w-full max-w-full sm:w-[900px] sm:max-w-full p-0">
          <PanelHeader icon={ClipboardList} title="Task Board" description="Plan, queue, and track build tasks with AI-drafted instructions" />
          <PanelBody className="p-4">
            {activeProjectId ? (
              <TaskBoardPanel projectId={activeProjectId} />
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <ClipboardList className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">Select a project to view its task board</p>
              </div>
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showDesignCanvas} onOpenChange={(v) => setPanel('showDesignCanvas', v)}>
        <SheetContent side="right" className="w-[95vw] max-w-[1400px] sm:max-w-[1400px] p-0">
          <PanelHeader icon={PenTool} title="Design Canvas" description="Explore and compare design mockups on a spatial canvas" />
          <PanelBody>
            {activeProjectId ? (
              <DesignCanvas
                projectId={activeProjectId}
                onUseDesign={(code) => {
                  setPanel('showDesignCanvas', false);
                  toast({ title: "Design applied", description: "The approved design code has been promoted to your project." });
                }}
                onClose={() => setPanel('showDesignCanvas', false)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <PenTool className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">Select a project to open the design canvas</p>
              </div>
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showSecurityPanel} onOpenChange={(v) => setPanel('showSecurityPanel', v)}>
        <SheetContent side="right" className="w-[500px] sm:max-w-[500px] p-0">
          <PanelHeader icon={Shield} title="Security Scanner" description="Scan generated code for security vulnerabilities" />
          <PanelBody className="p-4">
            {activeProjectId ? (
              <SecurityPanel projectId={activeProjectId} />
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Shield className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">Select a project to scan for security issues</p>
              </div>
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <Sheet open={showCodeSearch} onOpenChange={(v) => setPanel('showCodeSearch', v)}>
        <SheetContent side="right" className="w-[460px] sm:max-w-[460px] p-0">
          <PanelHeader icon={Search} title="Code Search" description="Search and replace across project files" />
          <PanelBody>
            {activeProjectId ? (
              <CodeSearchPanel projectId={activeProjectId} />
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Search className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">Select a project to search</p>
              </div>
            )}
          </PanelBody>
        </SheetContent>
      </Sheet>

      <ShareProjectDialog
        open={showShareDialog}
        onOpenChange={(v) => setPanel('showShareDialog', v)}
        project={activeProject ? {
          id: activeProject.id || activeProjectId || "",
          name: activeProject.name || "Untitled",
          description: activeProject.description,
          generatedCode: activeProject.generatedCode,
          generatedFiles: activeProject.generatedFiles,
          messages: activeProject.messages,
          lastPrompt: activeProject.lastPrompt,
        } : null}
      />
    </>
  );
}
