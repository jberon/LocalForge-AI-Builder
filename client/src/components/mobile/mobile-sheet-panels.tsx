import { memo } from "react";
import { FileExplorer } from "@/components/file-explorer";
import { DatabasePanel } from "@/components/database-panel";
import { AIInsightsPanel } from "@/components/ai-insights-panel";
import { SelfTestingPanel } from "@/components/self-testing-panel";
import { SmartModelSettings } from "@/components/smart-model-settings";
import { ParallelExecutionPanel } from "@/components/parallel-execution-panel";
import { IntelligenceDashboardPanel } from "@/components/intelligence-dashboard-panel";
import { ImageImportDialog } from "@/components/image-import-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FolderTree, Database, TestTube, Router, Layers, Brain } from "lucide-react";
import type { Project, GeneratedFile } from "@shared/schema";

const MemoizedFileExplorer = memo(FileExplorer);

type PanelName = "showFileExplorer" | "showDatabasePanel" | "showAIInsights" | "showSelfTesting" | "showSmartModel" | "showImageImport" | "showHomeSettings" | "showQuickUndo" | "showHooksConfig" | "showFeatureManifest" | "showBuildProgress" | "showProjectDashboard" | "showParallelExecution" | "showIntelligenceDashboard";

export interface MobileSheetPanelsProps {
  activeProject: Project | undefined;
  activeProjectId: string;
  isGenerating: boolean;
  isPlanning: boolean;
  streamingCode: string;
  showFileExplorer: boolean;
  showDatabasePanel: boolean;
  showAIInsights: boolean;
  showSelfTesting: boolean;
  showSmartModel: boolean;
  showParallelExecution: boolean;
  showIntelligenceDashboard: boolean;
  showImageImport: boolean;
  setPanel: (panel: PanelName, value: boolean) => void;
  selectedFile: GeneratedFile | null;
  setSelectedFile: (file: GeneratedFile | null) => void;
  onDesignPromptReady?: (prompt: string) => void;
}

export function MobileSheetPanels({
  activeProject,
  activeProjectId,
  isGenerating,
  isPlanning,
  streamingCode,
  showFileExplorer,
  showDatabasePanel,
  showAIInsights,
  showSelfTesting,
  showSmartModel,
  showParallelExecution,
  showIntelligenceDashboard,
  showImageImport,
  setPanel,
  selectedFile,
  setSelectedFile,
  onDesignPromptReady,
}: MobileSheetPanelsProps) {
  const { toast } = useToast();

  return (
    <>
      <Sheet open={showFileExplorer} onOpenChange={(v) => setPanel('showFileExplorer', v)}>
        <SheetContent side="left" className="flex flex-col w-full max-w-full sm:max-w-sm p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2 text-sm">
              <FolderTree className="h-4 w-4 text-muted-foreground" />
              Files
            </SheetTitle>
          </SheetHeader>
           <div className="flex-1 min-h-0 overflow-y-auto">
            {activeProject?.generatedFiles && activeProject.generatedFiles.length > 0 ? (
              <MemoizedFileExplorer
                files={activeProject.generatedFiles}
                selectedFile={selectedFile}
                onSelectFile={setSelectedFile}
                isGenerating={isGenerating}
                className="h-full"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-64 p-4 text-center">
                <FolderTree className="h-8 w-8 text-muted-foreground/50 mb-2" />
                <p className="text-sm text-muted-foreground">No files generated yet</p>
                <p className="text-xs text-muted-foreground/70 mt-1">Start a conversation to generate your app</p>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showDatabasePanel} onOpenChange={(v) => setPanel('showDatabasePanel', v)}>
        <SheetContent side="right" className="flex flex-col w-full max-w-full sm:max-w-[1200px] p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              Database Explorer
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <DatabasePanel />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showAIInsights} onOpenChange={(v) => setPanel('showAIInsights', v)}>
        <SheetContent side="right" className="w-full max-w-full sm:max-w-[450px] p-0">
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
        <SheetContent side="right" className="flex flex-col w-full max-w-full sm:max-w-[500px] p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2">
              <TestTube className="h-5 w-5" />
              Self-Testing
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <SelfTestingPanel
              projectId={activeProjectId || "default"}
              code={activeProject?.generatedCode || streamingCode || undefined}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showSmartModel} onOpenChange={(v) => setPanel('showSmartModel', v)}>
        <SheetContent side="right" className="flex flex-col w-full max-w-full sm:max-w-[500px] p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2">
              <Router className="h-5 w-5" />
              Smart Model Routing
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <SmartModelSettings />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showParallelExecution} onOpenChange={(v) => setPanel('showParallelExecution', v)}>
        <SheetContent side="right" className="flex flex-col w-full max-w-full sm:max-w-[420px] p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5" />
              Parallel Execution
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <ParallelExecutionPanel />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showIntelligenceDashboard} onOpenChange={(v) => setPanel('showIntelligenceDashboard', v)}>
        <SheetContent side="right" className="flex flex-col w-full max-w-full sm:max-w-[420px] p-0">
          <SheetHeader className="shrink-0 px-4 py-3 pr-12 border-b">
            <SheetTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              Intelligence Dashboard
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <IntelligenceDashboardPanel />
          </div>
        </SheetContent>
      </Sheet>

      <ImageImportDialog
        projectId={activeProjectId || "default"}
        open={showImageImport}
        onOpenChange={(v) => setPanel('showImageImport', v)}
        onCodeGenerated={(prompt) => {
          setPanel('showImageImport', false);
          onDesignPromptReady?.(prompt);
          toast({ title: "Design imported", description: "Prompt injected into chat. Review and send to generate code." });
        }}
      />
    </>
  );
}
