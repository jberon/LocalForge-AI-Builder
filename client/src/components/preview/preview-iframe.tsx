import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Copy, Check, RefreshCw, Minimize2, Rocket, AlertTriangle, ExternalLink, Loader2, Zap } from "lucide-react";
import { VisualEditorOverlay } from "../visual-editor-overlay";
import type { useToast } from "@/hooks/use-toast";
import type { GeneratedFile, ValidationResult } from "@shared/schema";
import { useEffect, useRef } from "react";
import { attachStarterStorageBridge } from "./starter-storage-bridge";

export interface PreviewIframeProps {
  code: string;
  localCode: string;
  isGenerating: boolean;
  hasFullStackProject: boolean;
  iframeKey: number;
  previewIframeRef: React.RefObject<HTMLIFrameElement | null> | React.MutableRefObject<HTMLIFrameElement | null>;
  previewDataUrl: string;
  previewStorageCapability?: string;
  isFullscreen: boolean;
  setIsFullscreen: (v: boolean) => void;
  visualEditorEnabled: boolean;
  setVisualEditorEnabled: (v: boolean) => void;
  projectId?: string;
  setLocalCode: (v: string) => void;
  setHasUnsavedChanges: (v: boolean) => void;
  saveCode: (code: string) => void;
  isCompiling: boolean;
  bundleErrors: string[];
  bundledPreviewHtml: string | null;
  bundleWarnings: string[];
  lastBundleTime: number;
  rebundle: () => void;
  safeGeneratedFiles: GeneratedFile[];
  validation?: ValidationResult;
  toast: ReturnType<typeof useToast>["toast"];
  devServerUrl?: string | null;
  previewMode?: "live-server" | "quick-preview";
}

export function PreviewIframe({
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
  devServerUrl,
  previewMode = "live-server",
}: PreviewIframeProps) {
  const bridgeCleanup = useRef<() => void>(() => {});
  useEffect(() => () => bridgeCleanup.current(), [projectId, iframeKey, previewMode, previewDataUrl, previewStorageCapability]);
  const starter = safeGeneratedFiles.some(file => file.path === "localforge-starter.json"
    && file.content.includes('"provenance": "localforge-first-party"'));
  const connectStarterFrame = (event: React.SyntheticEvent<HTMLIFrameElement>) => {
    bridgeCleanup.current();
    bridgeCleanup.current = projectId && starter && previewStorageCapability
      ? attachStarterStorageBridge(event.currentTarget, projectId, previewStorageCapability)
      : () => {};
  };
  if (devServerUrl && previewMode === "live-server" && hasFullStackProject && !isGenerating) {
    return (
      <div role="status" className="p-6 text-sm text-muted-foreground">
        Live-server embedding is disabled because its generated HTML cannot be restricted by the preview content security policy.
        Select Quick Preview to run the app in an isolated sandbox. Exported projects can be run separately on your own origin.
      </div>
    );
  }

  if (code && !isGenerating) {
    return (
      <>
        <div className="flex-1 overflow-hidden animate-in fade-in duration-500 relative flex">
          <div className={`${visualEditorEnabled ? "flex-1" : "w-full"} h-full relative`}>
            <iframe
              key={`${projectId ?? "untitled"}-${iframeKey}`}
              ref={previewIframeRef as React.LegacyRef<HTMLIFrameElement>}
              src={previewDataUrl}
              onLoad={connectStarterFrame}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-forms"
              title="App Preview"
              data-testid="iframe-preview"
            />
            <Button
              size="icon"
              variant="secondary"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="absolute bottom-4 right-4 shadow-lg z-10"
              data-testid="button-popout-preview"
              title={isFullscreen ? "Exit fullscreen" : "Open fullscreen preview"}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
            </Button>
          </div>
          {visualEditorEnabled && (
            <div className="w-64 border-l bg-background shrink-0 overflow-hidden">
              <VisualEditorOverlay
                enabled={visualEditorEnabled}
                onToggle={() => setVisualEditorEnabled(false)}
                projectId={projectId}
                code={localCode}
                onCodeUpdate={(updated) => {
                  setLocalCode(updated);
                  setHasUnsavedChanges(true);
                  saveCode(updated);
                }}
                iframeRef={previewIframeRef}
              />
            </div>
          )}
        </div>
      </>
    );
  }

  if (isGenerating) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 p-8 animate-in fade-in duration-500">
        <div className="relative">
          <div className="w-16 h-16 border-2 border-primary/20 rounded-full" />
          <div className="absolute inset-0 w-16 h-16 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <div className="absolute inset-2 w-12 h-12 border-2 border-primary/30 border-b-transparent rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
        </div>
        <div className="text-center space-y-2">
          <p className="font-semibold text-lg">Creating your app</p>
          <p className="text-sm text-muted-foreground max-w-xs">
            {code ? "Code is streaming in. Preview will appear when complete." : "Connecting to your local AI..."}
          </p>
        </div>
        <div className="flex gap-2 mt-2">
          <div className="w-2 h-2 bg-primary/60 rounded-full animate-pulse" style={{ animationDelay: '0ms' }} />
          <div className="w-2 h-2 bg-primary/60 rounded-full animate-pulse" style={{ animationDelay: '200ms' }} />
          <div className="w-2 h-2 bg-primary/60 rounded-full animate-pulse" style={{ animationDelay: '400ms' }} />
        </div>
      </div>
    );
  }

  if (hasFullStackProject) {
    if (isCompiling) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 p-8 text-center">
          <div className="relative">
            <div className="w-16 h-16 border-2 border-primary/20 rounded-full" />
            <div className="absolute inset-0 w-16 h-16 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <Zap className="absolute inset-0 m-auto h-6 w-6 text-primary" />
          </div>
          <div className="text-center space-y-2">
            <p className="font-semibold text-lg">Compiling Project</p>
            <p className="text-sm text-muted-foreground max-w-xs">
              Bundling {safeGeneratedFiles.length} files with esbuild...
            </p>
          </div>
        </div>
      );
    }

    if (bundleErrors.length > 0) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
            <AlertTriangle className="h-8 w-8 text-red-500" />
          </div>
          <div>
            <h3 className="font-semibold text-lg mb-2">Build Errors</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {bundleErrors.length} error{bundleErrors.length > 1 ? 's' : ''} found while compiling your project
            </p>
            <div className="text-left max-w-lg mx-auto bg-muted/50 rounded-lg p-4">
              <ScrollArea className="max-h-48">
                {bundleErrors.map((error, i) => (
                  <p key={i} className="text-sm text-red-600 dark:text-red-400 font-mono mb-2">{error}</p>
                ))}
              </ScrollArea>
            </div>
            <div className="flex items-center justify-center gap-2 mt-4">
              <Button 
                onClick={rebundle} 
                variant="outline" 
                className="gap-2" 
                disabled={isCompiling}
                data-testid="button-retry-build"
              >
                <RefreshCw className={`h-4 w-4 ${isCompiling ? 'animate-spin' : ''}`} />
                {isCompiling ? 'Building...' : 'Retry Build'}
              </Button>
              <Button 
                variant="ghost" 
                className="gap-2"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(bundleErrors.join('\n'));
                    toast({ title: "Errors copied to clipboard" });
                  } catch (err) {
                    toast({ title: "Failed to copy errors", variant: "destructive" });
                  }
                }}
                data-testid="button-copy-errors"
              >
                <Copy className="h-4 w-4" />
                Copy Errors
              </Button>
            </div>
          </div>
        </div>
      );
    }

    if (bundledPreviewHtml) {
      return (
        <div className="flex-1 overflow-hidden animate-in fade-in duration-500 relative h-full flex">
          <div className={`${visualEditorEnabled ? "flex-1" : "w-full"} h-full relative`}>
            <iframe
              key={iframeKey}
              ref={previewIframeRef as React.LegacyRef<HTMLIFrameElement>}
              src={bundledPreviewHtml}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-forms"
              title="App Preview"
              data-testid="iframe-bundled-preview"
            />
            <div className="absolute bottom-4 left-4 flex items-center gap-2">
              <Badge variant="secondary" className="gap-1 text-xs">
                <Zap className="h-3 w-3" />
                Bundled in {lastBundleTime}ms
              </Badge>
              {bundleWarnings.length > 0 && (
                <Badge variant="secondary" className="gap-1 text-xs bg-yellow-500/10 text-yellow-700 dark:text-yellow-400">
                  <AlertTriangle className="h-3 w-3" />
                  {bundleWarnings.length} warning{bundleWarnings.length > 1 ? "s" : ""}
                </Badge>
              )}
            </div>
            <Button
              size="icon"
              variant="secondary"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="absolute bottom-4 right-4 shadow-lg z-10"
              data-testid="button-popout-bundled-preview"
              title={isFullscreen ? "Exit fullscreen" : "Open fullscreen preview"}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
            </Button>
          </div>
          {visualEditorEnabled && (
            <div className="w-64 border-l bg-background shrink-0 overflow-hidden">
              <VisualEditorOverlay
                enabled={visualEditorEnabled}
                onToggle={() => setVisualEditorEnabled(false)}
                projectId={projectId}
                code={localCode}
                onCodeUpdate={(updated) => {
                  setLocalCode(updated);
                  setHasUnsavedChanges(true);
                  saveCode(updated);
                }}
                iframeRef={previewIframeRef}
              />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 p-8 text-center">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center ${
          validation && !validation.valid ? "bg-yellow-500/10" : "bg-green-500/10"
        }`}>
          {validation && !validation.valid ? (
            <AlertTriangle className="h-8 w-8 text-yellow-500" />
          ) : (
            <Rocket className="h-8 w-8 text-green-500" />
          )}
        </div>
        <div>
          <h3 className="font-semibold text-lg mb-2">
            {validation && !validation.valid ? "Project Generated (with warnings)" : "Full-Stack Project Ready!"}
          </h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Your complete project has been generated. Use the <strong>Files</strong> tab to browse all generated code,
            or the <strong>Launch</strong> tab for step-by-step instructions to run your app.
          </p>
          {validation && (validation.warnings.length > 0 || validation.errors.length > 0) && (
            <div className="mt-4 flex flex-wrap gap-2 justify-center">
              {validation.valid ? (
                <Badge variant="secondary" className="gap-1">
                  <Check className="h-3 w-3" />
                  Validated
                </Badge>
              ) : validation.errors.length > 0 ? (
                <Badge variant="destructive" className="gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {validation.errors.length} error{validation.errors.length > 1 ? "s" : ""}
                </Badge>
              ) : null}
              {validation.warnings.length > 0 && (
                <Badge variant="secondary" className="gap-1 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400">
                  <AlertTriangle className="h-3 w-3" />
                  {validation.warnings.length} warning{validation.warnings.length > 1 ? "s" : ""}
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
