import { memo, useEffect, useState } from "react";
import { PreviewPanel } from "@/components/preview-panel";
import { GenerationWizard } from "@/components/generation-wizard";
import { PlanReviewPanel } from "@/components/plan-review-panel";
import { DreamTeamFullPanel } from "@/components/dream-team-full-panel";
import { LivePreviewIndicator } from "@/components/live-preview-indicator";
import { TargetedPatchPreview } from "@/components/chat/targeted-patch-preview";
import { Terminal, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/lib/queryClient";
import { useWorkspace } from "@/contexts/workspace-context";

const MemoizedPreviewPanel = memo(PreviewPanel);

export function DesktopContentPanel() {
  const w = useWorkspace();
  const [showPreviousPreview, setShowPreviousPreview] = useState(false);
  const {
    centerTab,
    setCenterTab,
    displayCode,
    isGenerating,
    isPlanning,
    isBuilding,
    isApproving,
    generationPhase,
    activeProject,
    activeProjectId,
    agentMode,
    isFeatureVisible,
    activeDiscussion,
    llmConnected,
    checkConnection,
    settings,
    dreamTeamSettings,
    discussionHistory,
    isDiscussionGenerating,
    handleIntelligentGenerate,
    handleApprovePlan,
    handleRejectPlan,
    handleStartBuild,
    handleDownload,
    handleSendMessage,
    handleDreamTeamResponse,
    setStreamingCode,
    streamingCode,
    livePreviewEnabled,
    setLivePreviewEnabled: onToggleLivePreview,
    targetedPatch,
    setTargetedPatch,
  } = w;
  useEffect(() => setShowPreviousPreview(false), [activeProjectId, activeProject?.plan?.id, activeProject?.plan?.brief?.version]);

  const isEmpty = !displayCode && !isGenerating && !isPlanning && (!activeProject?.messages || activeProject.messages.length === 0) && !activeProject?.plan && (!activeProject?.generatedFiles || activeProject.generatedFiles.length === 0);
  const showPlanReview = activeProject?.plan && !isBuilding &&
    (!displayCode || (activeProject.plan.brief &&
      (activeProject.plan.status === "completed"
        ? showPreviousPreview
        : !showPreviousPreview && ["draft", "approved", "failed"].includes(activeProject.plan.status))));
  const showLoading = !displayCode && isGenerating;

  return (
    <div className="flex flex-col h-full">
      <div className="flex min-w-0 items-center gap-1.5 px-3 h-11 min-h-[44px] overflow-x-auto border-b border-border/40 bg-muted/20 backdrop-blur-sm shrink-0" aria-label="Workspace views">
        {!!displayCode && !!activeProject?.plan?.brief &&
          ["draft", "approved", "failed", "completed"].includes(activeProject.plan.status) && (
          <Button variant="outline" size="sm" onClick={() => setShowPreviousPreview(value => !value)}>
            {(activeProject.plan.status === "completed") === showPreviousPreview ? "Preview existing app" : "Review brief"}
          </Button>
        )}
        <button
          onClick={() => setCenterTab("preview")}
          className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
            centerTab === "preview" 
              ? "bg-background text-foreground shadow-sm" 
              : "text-muted-foreground hover-elevate"
          }`}
          data-testid="button-tab-preview"
        >
          <span className={`w-2 h-2 rounded-full ${displayCode || isGenerating ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />
          Preview
        </button>
        {isFeatureVisible("dream-team") && (
          <button
            onClick={() => setCenterTab("team")}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              centerTab === "team" 
                ? "bg-background text-foreground shadow-sm" 
                : "text-muted-foreground hover-elevate"
            }`}
            data-testid="button-tab-team"
          >
            <div className="relative">
              <Users className="h-3 w-3" />
              {activeDiscussion && (
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
              )}
            </div>
            Team
          </button>
        )}
        <button
          onClick={() => setCenterTab("console")}
          className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
            centerTab === "console" 
              ? "bg-background text-foreground shadow-sm" 
              : "text-muted-foreground hover-elevate"
          }`}
          data-testid="button-tab-console"
        >
          <Terminal className="h-3 w-3" />
          Console
        </button>
      </div>
      
      <div className="flex-1 overflow-hidden">
        {isEmpty ? (
          <div className="h-full flex flex-col">
            <GenerationWizard
              onGenerate={handleIntelligentGenerate}
              isGenerating={isGenerating || isPlanning}
              llmConnected={llmConnected}
              onCheckConnection={checkConnection}
              settings={settings}
              planBuildMode={agentMode === "build"}
            />
          </div>
        ) : showPlanReview ? (
          <div className="h-full max-w-3xl mx-auto">
            <PlanReviewPanel
              plan={activeProject!.plan!}
              projectId={activeProjectId}
              onApprove={handleApprovePlan}
              onReject={handleRejectPlan}
              onBuild={handleStartBuild}
              isApproving={isApproving}
              isBuilding={isBuilding}
            />
          </div>
        ) : showLoading ? (
          <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto px-4">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mb-4" />
            <p className="text-sm font-medium text-foreground" data-testid="text-app-starting">Your app is starting</p>
            {generationPhase && (
              <p className="text-xs text-muted-foreground mt-2 text-center">{generationPhase}</p>
            )}
          </div>
        ) : centerTab === "preview" ? (
          <div className="relative w-full h-full">
            {isGenerating && livePreviewEnabled && streamingCode && (
              <LivePreviewIndicator
                isGenerating={isGenerating}
                streamingCode={streamingCode}
                generationPhase={generationPhase || undefined}
                livePreviewEnabled={livePreviewEnabled}
                onToggleLivePreview={onToggleLivePreview}
              />
            )}
            {targetedPatch && targetedPatch.changes.length > 0 && (
              <div className="absolute inset-0 z-20 bg-background/80 backdrop-blur-sm overflow-auto p-6">
                <div className="max-w-3xl mx-auto">
                  <TargetedPatchPreview
                    changes={targetedPatch.changes}
                    onAccept={async () => {
                      if (activeProjectId) {
                        try {
                          await fetch(`/api/projects/${activeProjectId}/patch/accept`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                          });
                          queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
                        } catch (err) {
                          console.warn("[patch] Accept patch failed", err);
                        }
                      }
                      setTargetedPatch(null);
                    }}
                    onReject={async () => {
                      if (activeProjectId) {
                        try {
                          await fetch(`/api/projects/${activeProjectId}/patch/reject`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                          });
                        } catch (err) {
                          console.warn("[patch] Reject patch failed", err);
                        }
                      }
                      setTargetedPatch(null);
                    }}
                  />
                </div>
              </div>
            )}
          <MemoizedPreviewPanel
            code={displayCode}
            isGenerating={isGenerating}
            onDownload={handleDownload}
            generatedFiles={activeProject?.generatedFiles}
            projectName={activeProject?.name || "My Project"}
            lastPrompt={activeProject?.lastPrompt}
            dataModel={activeProject?.dataModel}
            validation={activeProject?.validation}
            projectId={activeProjectId || undefined}
            settings={settings}
            onRegenerate={(prompt, dataModel) => {
              if (activeProject && dataModel) {
                handleSendMessage(prompt, dataModel);
              }
            }}
            onCodeUpdate={(newCode) => {
              setStreamingCode(newCode);
              queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
            }}
            onFilesUpdate={() => {
              queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
            }}
          />
          </div>
        ) : centerTab === "team" ? (
          <DreamTeamFullPanel
            settings={dreamTeamSettings}
            activeDiscussion={activeDiscussion}
            discussionHistory={discussionHistory}
            onUserResponse={handleDreamTeamResponse}
            isGenerating={isDiscussionGenerating}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full bg-card p-4">
            <div className="text-center">
              <Terminal className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No console output yet</p>
              <p className="text-xs text-muted-foreground/70 mt-1">Console logs will appear here during generation</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
