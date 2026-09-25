import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Zap, Square, X, AlertTriangle, Search } from "lucide-react";
import { PreviewIframe } from "./preview-iframe";
import { PreviewReveal } from "./preview-reveal";
import type { GeneratedFile, ValidationResult } from "@shared/schema";

interface EnvVariable {
  name: string;
  description: string;
}

interface EnvResult {
  variables: EnvVariable[];
}

interface PreviewContentProps {
  code: string;
  localCode: string;
  isGenerating: boolean;
  hasFullStackProject: boolean;
  iframeKey: number;
  previewIframeRef: React.MutableRefObject<HTMLIFrameElement | null>;
  previewDataUrl: string;
  previewStorageCapability?: string;
  isFullscreen: boolean;
  setIsFullscreen: (v: boolean) => void;
  visualEditorEnabled: boolean;
  setVisualEditorEnabled: (v: boolean) => void;
  projectId?: string;
  setLocalCode: (code: string) => void;
  setHasUnsavedChanges: (v: boolean) => void;
  saveCode: (code: string) => Promise<void>;
  isCompiling: boolean;
  bundleErrors: string[];
  bundledPreviewHtml: string | null;
  bundleWarnings: string[];
  lastBundleTime: number;
  rebundle: () => void;
  safeGeneratedFiles: GeneratedFile[];
  validation?: ValidationResult;
  toast: ReturnType<typeof import("@/hooks/use-toast").useToast>["toast"];
  isHealing: boolean;
  healStatus: string | null;
  healCount: number;
  healQualityScore: number | null;
  cancelHeal: () => void;
  resetHealCount: () => void;
  hasEnvVars: boolean;
  envResult: EnvResult | null;
  dismissEnv: () => void;
  devServerUrl?: string | null;
  previewMode?: "live-server" | "quick-preview";
}

export function PreviewContent({
  code,
  localCode,
  isGenerating,
  hasFullStackProject,
  iframeKey,
  previewIframeRef,
  previewDataUrl,
  previewStorageCapability,
  isFullscreen,
  setIsFullscreen,
  visualEditorEnabled,
  setVisualEditorEnabled,
  projectId,
  setLocalCode,
  setHasUnsavedChanges,
  saveCode,
  isCompiling,
  bundleErrors,
  bundledPreviewHtml,
  bundleWarnings,
  lastBundleTime,
  rebundle,
  safeGeneratedFiles,
  validation,
  toast,
  isHealing,
  healStatus,
  healCount,
  healQualityScore,
  cancelHeal,
  resetHealCount,
  hasEnvVars,
  envResult,
  dismissEnv,
  devServerUrl,
  previewMode,
}: PreviewContentProps) {
  return (
    <div className="h-full flex flex-col bg-white dark:bg-background transition-opacity duration-300 relative">
      {isHealing && (
        <div className="absolute top-3 right-3 z-40 flex items-center gap-2 bg-card/90 backdrop-blur-lg border rounded-xl px-3.5 py-2 shadow-md" data-testid="status-auto-heal">
          <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
          <span className="text-sm text-muted-foreground">{healStatus || "Auto-healing..."}</span>
          <Button size="icon" variant="ghost" onClick={cancelHeal} data-testid="button-cancel-heal">
            <Square className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      {!isHealing && healCount > 0 && healStatus && !healStatus.startsWith("Waiting") && (
        <div className="absolute top-3 right-3 z-40 flex items-center gap-2 bg-card/90 backdrop-blur-lg border rounded-xl px-3.5 py-2 shadow-md" data-testid="status-heal-result">
          <Zap className={`h-4 w-4 ${healStatus.includes("failed") || healStatus.includes("Error") ? "text-amber-500" : "text-green-500"}`} />
          <span className="text-sm text-muted-foreground">{healStatus} ({healCount}/3)</span>
          {healQualityScore !== null && (
            <Badge variant="outline" className="text-xs px-2 py-0.5">{healQualityScore}%</Badge>
          )}
          <Button size="icon" variant="ghost" onClick={resetHealCount} data-testid="button-dismiss-heal-result">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      {hasEnvVars && envResult && (
        <div className="absolute top-3 left-3 right-3 z-30 bg-amber-50 dark:bg-amber-950/80 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 shadow-md backdrop-blur-lg" data-testid="banner-env-vars">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-sm font-medium text-amber-800 dark:text-amber-200 truncate">
                {envResult.variables.length} environment variable{envResult.variables.length > 1 ? "s" : ""} needed
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                size="icon"
                variant="ghost"
                onClick={() => {
                  toast({
                    title: "Environment Variables Required",
                    description: envResult.variables.map(v => `${v.name}: ${v.description}`).join("\n"),
                  });
                }}
                data-testid="button-env-details"
              >
                <Search className="h-3.5 w-3.5" />
              </Button>
              <Button size="icon" variant="ghost" onClick={dismissEnv} data-testid="button-dismiss-env">
                <Square className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {envResult.variables.slice(0, 4).map(v => (
              <Badge key={v.name} variant="outline" className="text-xs px-2 py-0.5 bg-amber-100 dark:bg-amber-900/50 border-amber-300 dark:border-amber-700">
                {v.name}
              </Badge>
            ))}
            {envResult.variables.length > 4 && (
              <Badge variant="outline" className="text-xs px-2 py-0.5">
                +{envResult.variables.length - 4} more
              </Badge>
            )}
          </div>
        </div>
      )}
      <PreviewReveal isGenerating={isGenerating}>
        <PreviewIframe
          code={code}
          localCode={localCode}
          isGenerating={isGenerating}
          hasFullStackProject={hasFullStackProject}
          iframeKey={iframeKey}
          previewIframeRef={previewIframeRef}
          previewDataUrl={previewDataUrl}
          previewStorageCapability={previewStorageCapability}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          visualEditorEnabled={visualEditorEnabled}
          setVisualEditorEnabled={setVisualEditorEnabled}
          projectId={projectId}
          setLocalCode={setLocalCode}
          setHasUnsavedChanges={setHasUnsavedChanges}
          saveCode={saveCode}
          isCompiling={isCompiling}
          bundleErrors={bundleErrors}
          bundledPreviewHtml={bundledPreviewHtml}
          bundleWarnings={bundleWarnings}
          lastBundleTime={lastBundleTime}
          rebundle={rebundle}
          safeGeneratedFiles={safeGeneratedFiles}
          validation={validation}
          toast={toast}
          devServerUrl={devServerUrl}
          previewMode={previewMode}
        />
      </PreviewReveal>
    </div>
  );
}
