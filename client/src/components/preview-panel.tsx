import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Eye, Minimize2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { PublishingPanel } from "./publishing-panel";
import { TestPreview } from "./test-preview";
import type { GeneratedFile, DataModel, ValidationResult, LLMSettings } from "@shared/schema";
import type { editor } from "monaco-editor";
import { useBundler } from "@/hooks/use-bundler";
import { useAutoHeal } from "@/hooks/use-auto-heal";
import { usePreviewTesting } from "@/hooks/use-preview-testing";
import { useEnvDetection } from "@/hooks/use-env-detection";
import { PreviewToolbar } from "./preview/preview-toolbar";
import { CodeEditorPane } from "./preview/code-editor-pane";
import { ConsoleTabContent } from "./preview/console-tab";
import { SearchTabContent } from "./preview/search-tab";
import type { SearchResult } from "./preview/search-tab";
import { LocalBuildDialog } from "./preview/local-build-dialog";
import { RegenerateDialog } from "./preview/regenerate-dialog";
import { PreviewContent } from "./preview/preview-content";
import { PreviewErrorBoundary } from "./error-boundary";
import { BuildStatusBar } from "./preview/build-status-bar";
import { usePreviewDataUrl } from "./preview/use-preview-data-url";
import { useLocalBuild } from "./preview/use-local-build";
import { useFileOperations } from "./preview/use-file-operations";
import { useCodeEditor } from "./preview/use-code-editor";
import { VerifyProgressIndicator } from "./verify-progress";
import { E2ETestResultsPanel } from "./e2e-test-results";
import { useE2ETesting } from "@/hooks/use-e2e-testing";
import { queryClient } from "@/lib/queryClient";

export { getFileLanguage } from "./preview/code-editor-pane";

interface PreviewPanelProps {
  code: string;
  isGenerating: boolean;
  onDownload: () => void;
  generatedFiles?: GeneratedFile[];
  projectName?: string;
  lastPrompt?: string;
  dataModel?: DataModel;
  validation?: ValidationResult;
  onRegenerate?: (prompt: string, dataModel?: DataModel) => void;
  projectId?: string;
  settings?: LLMSettings;
  onCodeUpdate?: (code: string) => void;
  onFilesUpdate?: () => void;
}

export function PreviewPanel({ 
  code, 
  isGenerating, 
  onDownload, 
  generatedFiles = [], 
  projectName = "My Project",
  lastPrompt,
  dataModel,
  validation,
  onRegenerate,
  projectId,
  settings,
  onCodeUpdate,
  onFilesUpdate,
}: PreviewPanelProps) {
  const [activeTab, setActiveTab] = useState<"preview" | "files" | "publish" | "console" | "search" | "e2e">("preview");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const safeGeneratedFiles = generatedFiles ?? [];
  const [showRegenerateDialog, setShowRegenerateDialog] = useState(false);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [showFeedback, setShowFeedback] = useState(true);
  const [showTestPreview, setShowTestPreview] = useState(false);
  const [codeSearchQuery, setCodeSearchQuery] = useState("");
  const [codeSearchResults, setCodeSearchResults] = useState<SearchResult[]>([]);
  const [devToolsExpanded, setDevToolsExpanded] = useState(false);
  const [bundlerEnabled, setBundlerEnabled] = useState(true);
  const [visualEditorEnabled, setVisualEditorEnabled] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [showVerifyProgress, setShowVerifyProgress] = useState(false);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const fileEditorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const nonceRef = useRef<string>(crypto.randomUUID());
  const autoHealEnabledRef = useRef(true);
  const reportAutoHealErrorRef = useRef<(err: { message: string; line?: number; type?: string }) => void>(() => {});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);
  const { toast } = useToast();

  const {
    localCode,
    setLocalCode,
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isSaving,
    consoleLogs,
    setConsoleLogs,
    iframeKey,
    setIframeKey,
    copied,
    selectedCode,
    selectionRange,
    showAssistant,
    editorRef,
    handleEditorMount,
    saveCode,
    handleCodeChange,
    handleManualSave,
    handleCopy,
  } = useCodeEditor({
    code,
    projectId,
    isGenerating,
    onCodeUpdate,
    autoHealEnabledRef,
    reportAutoHealErrorRef,
    nonceRef,
    toast,
  });

  const {
    localBuildStatus,
    localBuildPort,
    localBuildLogs,
    localBuildPath,
    showLocalBuildLogs,
    setShowLocalBuildLogs,
    handleLocalBuild,
    handleStopLocalBuild,
    devServerUrl,
    previewMode,
    setPreviewMode,
  } = useLocalBuild({ 
    projectId, 
    toast, 
    // Built-in browser-local starters use the quick preview's origin. A
    // background Vite server has a different storage origin and would appear
    // to lose records; exported copies still include a runnable Vite package.
    autoStart: !safeGeneratedFiles.some(file => file.path === "localforge-starter.json"
      && file.content.includes('"provenance": "localforge-first-party"')),
    generatedFiles: safeGeneratedFiles,
    isGenerating,
    onServerError: useCallback((error: { message: string; line?: number; type?: string }) => {
      reportAutoHealErrorRef.current(error);
    }, []),
  });

  const isFirstPartyStarter = safeGeneratedFiles.some(file => file.path === "localforge-starter.json"
    && file.content.includes('"provenance": "localforge-first-party"'));
  const { previewDataUrl, previewStorageCapability } = usePreviewDataUrl(localCode, nonceRef.current, isFirstPartyStarter);

  const {
    selectedFile,
    editingFileContent,
    hasFileChanges,
    isFileSaving,
    handleCreateFile,
    handleDeleteFile,
    handleUpsertFile,
    handleSaveFile,
    handleSelectFile,
    handleFileContentChange,
  } = useFileOperations({ projectId, generatedFiles, onFilesUpdate, toast });

  
  const hasFullStackProject = safeGeneratedFiles.length > 0;
  
  const bundlerFiles = useMemo(() => {
    return safeGeneratedFiles.map(f => ({ path: f.path, content: f.content }));
  }, [safeGeneratedFiles]);
  
  const { 
    previewHtml: bundledPreviewHtml, 
    isCompiling, 
    errors: bundleErrors, 
    warnings: bundleWarnings,
    lastBundleTime,
    rebundle 
  } = useBundler({
    files: bundlerFiles,
    enabled: bundlerEnabled && hasFullStackProject && !isGenerating,
    nonce: nonceRef.current,
  });
  
  const hasRunnableMultiFileProject = hasFullStackProject && bundledPreviewHtml && !isCompiling && bundleErrors.length === 0;
  const canRegenerate = hasFullStackProject && onRegenerate && !isGenerating;

  const [autoHealEnabled, setAutoHealEnabled] = useState(true);
  useEffect(() => { autoHealEnabledRef.current = autoHealEnabled; }, [autoHealEnabled]);

  const handleAutoHealCodeFixed = useCallback((fixedCode: string) => {
    setLocalCode(fixedCode);
    setIframeKey(k => k + 1);
    if (onCodeUpdate) onCodeUpdate(fixedCode);
    toast({
      title: "Auto-Healed",
      description: "Runtime errors were detected and fixed automatically.",
    });
  }, [onCodeUpdate, toast, setLocalCode, setIframeKey]);

  const {
    isHealing,
    healCount,
    status: healStatus,
    qualityScore: healQualityScore,
    reportError: reportAutoHealError,
    resetHealCount,
    cancelHeal,
    canHeal,
  } = useAutoHeal({
    projectId,
    code: localCode,
    enabled: autoHealEnabled && !isGenerating && !!code,
    maxAutoHeals: 3,
    cooldownMs: 5000,
    settings: settings ? {
      endpoint: settings.endpoint,
      model: settings.builderModel || settings.model,
      temperature: settings.temperature,
    } : undefined,
    onCodeFixed: handleAutoHealCodeFixed,
    isGenerating,
  });

  useEffect(() => { reportAutoHealErrorRef.current = reportAutoHealError; }, [reportAutoHealError]);

  const {
    isRunning: isTestRunning,
    progress: testProgress,
    lastResult: lastTestResult,
    generateAndRun: generateAndRunTests,
  } = usePreviewTesting({ projectId });

  const handleRunTests = useCallback(() => {
    if (previewIframeRef.current && localCode) {
      generateAndRunTests(localCode, previewIframeRef.current);
    }
  }, [localCode, generateAndRunTests]);

  const handleVerify = useCallback(() => {
    setShowVerifyProgress(true);
    setIsVerifying(true);
  }, []);

  const handleVerifyComplete = useCallback((success: boolean) => {
    setIsVerifying(false);
    if (projectId) {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    }
    toast({
      title: success ? "Verification Passed" : "Verification Failed",
      description: success
        ? "All checks passed successfully."
        : "Some issues could not be auto-fixed.",
      variant: success ? "default" : "destructive",
    });
  }, [projectId, toast]);

  const {
    isRunning: isE2ERunning,
    isGenerating: isE2EGenerating,
    lastResult: e2eLastResult,
    allIterations: e2eIterations,
    error: e2eError,
    runTests: runE2ETests,
    runWithAutofix: runE2EWithAutofix,
    clearResults: clearE2EResults,
  } = useE2ETesting({ projectId });

  const { result: envResult, detect: detectEnv, dismiss: dismissEnv, hasEnvVars } = useEnvDetection(projectId ?? "");

  useEffect(() => {
    setShowFeedback(true);
  }, [lastPrompt, projectId]);
  
  useEffect(() => {
    if (!hasUnsavedChanges) {
      setLocalCode(code);
      if (code && code.length > 100) {
        detectEnv(code);
      }
    }
  }, [code, hasUnsavedChanges, detectEnv]);


  const handleRefresh = useCallback(() => {
    setIframeKey((k) => k + 1);
    if (hasFullStackProject && bundlerEnabled) {
      rebundle();
    }
  }, [hasFullStackProject, bundlerEnabled, rebundle]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'r' && activeTab === 'preview' && (code || hasFullStackProject)) {
        e.preventDefault();
        handleRefresh();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, code, hasFullStackProject, handleRefresh]);

  const handleOpenRegenerate = () => {
    setEditedPrompt(lastPrompt || projectName);
    setShowRegenerateDialog(true);
  };

  const handleRegenerate = () => {
    if (onRegenerate && editedPrompt.trim()) {
      onRegenerate(editedPrompt.trim(), dataModel);
      setShowRegenerateDialog(false);
    }
  };

  const handleSearchChange = useCallback((query: string) => {
    setCodeSearchQuery(query);
    if (query.length >= 2) {
      const results: SearchResult[] = [];
      generatedFiles.forEach(file => {
        const lines = file.content.split('\n');
        lines.forEach((line, index) => {
          if (line.toLowerCase().includes(query.toLowerCase())) {
            results.push({
              file: file.path,
              line: index + 1,
              content: line.trim(),
              match: query,
            });
          }
        });
      });
      setCodeSearchResults(results);
    } else {
      setCodeSearchResults([]);
    }
  }, [generatedFiles]);

  const handleSearchResultClick = useCallback((result: SearchResult) => {
    const file = generatedFiles.find(f => f.path === result.file);
    if (file) {
      handleSelectFile(file);
      setActiveTab("files");
    }
  }, [generatedFiles, handleSelectFile]);

  const isEmpty = !localCode && !isGenerating && !hasFullStackProject;

  return (
    <div className={`flex flex-col h-full bg-card border-l ${isFullscreen ? "fixed inset-0 z-50 bg-background" : ""}`}>
      {isFullscreen && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setIsFullscreen(false)}
          className="absolute top-4 right-4 z-50 gap-2 shadow-lg"
          data-testid="button-exit-fullscreen"
        >
          <Minimize2 className="h-4 w-4" />
          Exit Fullscreen
        </Button>
      )}
      <PreviewToolbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        hasFullStackProject={hasFullStackProject}
        generatedFiles={generatedFiles}
        devToolsExpanded={devToolsExpanded}
        setDevToolsExpanded={setDevToolsExpanded}
        consoleLogs={consoleLogs}
        isGenerating={isGenerating}
        isCompiling={isCompiling}
        bundleErrors={bundleErrors}
        bundledPreviewHtml={bundledPreviewHtml}
        safeGeneratedFiles={safeGeneratedFiles}
        code={code}
        copied={copied}
        isFullscreen={isFullscreen}
        setIsFullscreen={setIsFullscreen}
        visualEditorEnabled={visualEditorEnabled}
        setVisualEditorEnabled={setVisualEditorEnabled}
        handleRefresh={handleRefresh}
        setShowTestPreview={setShowTestPreview}
        localBuildStatus={localBuildStatus}
        localBuildPort={localBuildPort}
        handleLocalBuild={handleLocalBuild}
        handleStopLocalBuild={handleStopLocalBuild}
        showLocalBuildLogs={showLocalBuildLogs}
        setShowLocalBuildLogs={setShowLocalBuildLogs}
        projectId={projectId}
        handleCopy={handleCopy}
        canRegenerate={!!canRegenerate}
        handleOpenRegenerate={handleOpenRegenerate}
        onDownload={onDownload}
        autoHealEnabled={autoHealEnabled}
        setAutoHealEnabled={setAutoHealEnabled}
        isHealing={isHealing}
        healCount={healCount}
        onRunTests={handleRunTests}
        isTestRunning={isTestRunning}
        testProgress={testProgress}
        lastTestResult={lastTestResult}
        onVerify={projectId ? handleVerify : undefined}
        isVerifying={isVerifying}
        previewMode={previewMode}
        setPreviewMode={setPreviewMode}
        devServerUrl={devServerUrl}
      />

      {showVerifyProgress && projectId && (
        <div className="px-4 pt-2">
          <VerifyProgressIndicator
            projectId={projectId}
            isActive={isVerifying}
            onComplete={handleVerifyComplete}
          />
        </div>
      )}

      <div className="flex-1 overflow-hidden flex flex-col">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-8">
            <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <Eye className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="font-medium mb-2">No Preview Yet</h3>
            <p className="text-sm text-muted-foreground max-w-xs">
              Describe what you want to build in the chat, and your app will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-hidden">
            {activeTab === "preview" ? (
              <PreviewErrorBoundary
                onRequestAIFix={(err) => {
                  reportAutoHealError({
                    message: err.message,
                    stack: err.stack,
                    type: "render",
                  });
                }}
                onReset={resetHealCount}
              >
              <PreviewContent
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
                lastBundleTime={lastBundleTime ?? 0}
                rebundle={rebundle}
                safeGeneratedFiles={safeGeneratedFiles}
                validation={validation}
                toast={toast}
                isHealing={isHealing}
                healStatus={healStatus}
                healCount={healCount}
                healQualityScore={healQualityScore}
                cancelHeal={cancelHeal}
                resetHealCount={resetHealCount}
                hasEnvVars={hasEnvVars}
                envResult={envResult}
                dismissEnv={dismissEnv}
                devServerUrl={devServerUrl}
                previewMode={previewMode}
              />
              </PreviewErrorBoundary>
            ) : activeTab === "files" ? (
              <CodeEditorPane
                generatedFiles={generatedFiles}
                selectedFile={selectedFile}
                handleSelectFile={handleSelectFile}
                handleCreateFile={handleCreateFile}
                handleDeleteFile={handleDeleteFile}
                handleUpsertFile={handleUpsertFile}
                isGenerating={isGenerating}
                hasFileChanges={hasFileChanges}
                isFileSaving={isFileSaving}
                handleSaveFile={handleSaveFile}
                editingFileContent={editingFileContent}
                handleFileContentChange={handleFileContentChange}
                fileEditorRef={fileEditorRef}
                projectId={projectId}
              />
            ) : activeTab === "search" ? (
              <SearchTabContent
                codeSearchQuery={codeSearchQuery}
                codeSearchResults={codeSearchResults}
                generatedFiles={generatedFiles}
                onSearchChange={handleSearchChange}
                onResultClick={handleSearchResultClick}
              />
            ) : activeTab === "console" ? (
              <ConsoleTabContent
                consoleLogs={consoleLogs}
                onClear={() => setConsoleLogs([])}
              />
            ) : activeTab === "publish" ? (
              <PublishingPanel
                projectId={projectId ? parseInt(projectId) : 0}
                projectName={projectName}
                generatedFiles={generatedFiles}
                isFullStack={hasFullStackProject}
              />
            ) : activeTab === "e2e" ? (
              <E2ETestResultsPanel
                isRunning={isE2ERunning}
                isGenerating={isE2EGenerating}
                lastResult={e2eLastResult}
                allIterations={e2eIterations}
                error={e2eError}
                onRunTests={() => runE2ETests()}
                onRunWithAutofix={() => runE2EWithAutofix()}
                onClear={clearE2EResults}
                hasDevServer={localBuildStatus === "running"}
              />
            ) : null}
            </div>
            {activeTab === "preview" && hasFullStackProject && localBuildStatus !== "idle" && (
              <BuildStatusBar
                status={localBuildStatus}
                port={localBuildPort}
                logs={localBuildLogs}
                onStop={handleStopLocalBuild}
              />
            )}
          </>
        )}
      </div>

      <RegenerateDialog
        open={showRegenerateDialog}
        onOpenChange={setShowRegenerateDialog}
        editedPrompt={editedPrompt}
        setEditedPrompt={setEditedPrompt}
        dataModel={dataModel}
        onRegenerate={handleRegenerate}
      />

      <TestPreview
        code={code || generatedFiles.map(f => f.content).join('\n')}
        isVisible={showTestPreview}
        onClose={() => setShowTestPreview(false)}
        projectName={projectName}
      />

      <LocalBuildDialog
        open={showLocalBuildLogs}
        onOpenChange={setShowLocalBuildLogs}
        localBuildStatus={localBuildStatus}
        localBuildPort={localBuildPort}
        localBuildLogs={localBuildLogs}
        localBuildPath={localBuildPath}
        onStartBuild={handleLocalBuild}
        onStopBuild={handleStopLocalBuild}
      />
    </div>
  );
}
