import { PREVIEW_CSP_META } from "../components/preview/preview-csp";
import { useState, useMemo } from "react";
import { useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Loader2, AlertCircle, ExternalLink, Copy, Check, FileCode, Download, CheckCircle2, Shield, FileDown, Package, Container } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { CodeReviewPanel } from "@/components/code-review-panel";
import type { Project, GeneratedFile } from "@shared/schema";

function ExportDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectName: string;
}) {
  const [exporting, setExporting] = useState<string | null>(null);

  const handleExport = async (format: "static" | "vite" | "docker") => {
    setExporting(format);
    try {
      const response = await fetch(`/api/projects/${projectId}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format }),
      });

      if (!response.ok) throw new Error("Export failed");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const ext = format === "static" ? ".html" : ".zip";
      const safeName = projectName.toLowerCase().replace(/[^a-z0-9]/g, "_");
      a.download = `${safeName}${ext}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      onOpenChange(false);
    } catch (error) {
      console.error("Export error:", error);
    } finally {
      setExporting(null);
    }
  };

  const formats = [
    {
      id: "static" as const,
      title: "Static HTML",
      description: "Single index.html file with all dependencies bundled via CDN. Ready to open in any browser.",
      icon: FileDown,
    },
    {
      id: "vite" as const,
      title: "Vite Project",
      description: "Full Vite project structure with package.json, config, and source files. Ready for npm install && npm run dev.",
      icon: Package,
    },
    {
      id: "docker" as const,
      title: "Docker Ready",
      description: "Vite project plus Dockerfile and docker-compose.yml. Ready for docker-compose up.",
      icon: Container,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="dialog-export">
        <DialogHeader>
          <DialogTitle>Export Project</DialogTitle>
          <DialogDescription>
            Choose an export format for your project.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 mt-2">
          {formats.map((fmt) => (
            <Card
              key={fmt.id}
              className="hover-elevate cursor-pointer"
              onClick={() => handleExport(fmt.id)}
              data-testid={`card-export-${fmt.id}`}
            >
              <CardContent className="flex items-start gap-3 p-4">
                <fmt.icon className="h-5 w-5 mt-0.5 shrink-0 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{fmt.title}</p>
                   <p className="text-xs text-muted-foreground mt-0.5 [overflow-wrap:anywhere]">{fmt.description}</p>
                </div>
                {exporting === fmt.id && (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0 mt-0.5" data-testid={`loader-export-${fmt.id}`} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Preview() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const [copied, setCopied] = useState(false);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [showReview, setShowReview] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);

  const { data: project, isLoading, error } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: !!projectId,
  });

  const files = (project?.generatedFiles as GeneratedFile[] | undefined) ?? [];
  const isMultiFile = files.length > 0;
  const hasSingleFile = !!project?.generatedCode;
  const hasCode = isMultiFile || hasSingleFile;

  const previewSrcdoc = useMemo(() => {
    if (!project?.generatedCode) return "";

    const code = project.generatedCode;

    const wrappedCode = `
try {
  ${code}
} catch (error) {
  var overlay = document.createElement('div');
  overlay.className = 'error-overlay';
  overlay.innerHTML = '<h3>Runtime Error</h3><pre>' + (error.message || String(error)) + '</pre><pre class="stack">' + (error.stack || '') + '</pre>';
  document.body.appendChild(overlay);
  console.error('Runtime error:', error);
}`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${PREVIEW_CSP_META}
  <title>${project?.name || "LocalForge Preview"}</title>
  <script src="https://cdn.tailwindcss.com"><\/script>
  <script src="https://unpkg.com/react@18/umd/react.development.js"><\/script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"><\/script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/recharts@2.10.3/umd/Recharts.min.js"><\/script>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; background: white; }
    * { box-sizing: border-box; }
    .error-overlay { position: fixed; bottom: 0; left: 0; right: 0; max-height: 50vh; overflow: auto; padding: 16px 20px; background: #fef2f2; border-top: 2px solid #fca5a5; color: #991b1b; font-family: system-ui, sans-serif; z-index: 99999; }
    .error-overlay h3 { margin: 0 0 8px 0; font-size: 14px; font-weight: 600; }
    .error-overlay pre { margin: 0; white-space: pre-wrap; font-size: 13px; line-height: 1.5; }
    .error-overlay pre.stack { margin-top: 8px; font-size: 11px; color: #b91c1c; opacity: 0.7; }
    .error-display { padding: 20px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #991b1b; }
    .error-display h3 { margin: 0 0 8px 0; }
    .error-display pre { margin: 0; white-space: pre-wrap; font-size: 14px; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    window.onerror = function(message, source, lineno, colno, error) {
      var overlay = document.createElement('div');
      overlay.className = 'error-overlay';
      overlay.innerHTML = '<h3>' + (message && message.toString().includes('Babel') ? 'Syntax Error' : 'Runtime Error') + '</h3><pre>' + message + '</pre>' + (source ? '<pre class="stack">at ' + source + ':' + lineno + ':' + colno + '</pre>' : '');
      document.body.appendChild(overlay);
    };
    window.addEventListener('unhandledrejection', function(e) {
      var overlay = document.createElement('div');
      overlay.className = 'error-overlay';
      var reason = e.reason;
      overlay.innerHTML = '<h3>Unhandled Promise Rejection</h3><pre>' + (reason && reason.message ? reason.message : String(reason)) + '</pre>' + (reason && reason.stack ? '<pre class="stack">' + reason.stack + '</pre>' : '');
      document.body.appendChild(overlay);
    });
  <\/script>
  <script type="text/babel" data-type="module">
    ${wrappedCode}
  <\/script>
</body>
</html>`;
  }, [project?.generatedCode, project?.name]);

  const handleCopyLink = () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenFullscreen = () => {
    if (previewSrcdoc) {
      const blob = new Blob([previewSrcdoc], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
    }
  };

  const handleDownload = async () => {
    try {
      const response = await fetch(`/api/projects/${projectId}/package`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      
      if (!response.ok) throw new Error('Download failed');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project?.name || 'project'}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Download error:', error);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background" data-testid="preview-loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
        <p className="text-muted-foreground">Loading project...</p>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background" data-testid="preview-error">
        <AlertCircle className="h-12 w-12 text-destructive mb-4" />
        <h1 className="text-xl font-semibold mb-2">Project Not Found</h1>
        <p className="text-muted-foreground mb-4">
          This project doesn't exist or you don't have access to it.
        </p>
        <Button variant="outline" onClick={() => window.location.href = "/"} data-testid="button-back-home">
          Back to Home
        </Button>
      </div>
    );
  }

  if (!hasCode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background" data-testid="preview-empty">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
        <h1 className="text-xl font-semibold mb-2">No Preview Available</h1>
        <p className="text-muted-foreground mb-4">
          This project doesn't have any generated code yet.
        </p>
        <Button variant="outline" onClick={() => window.location.href = "/"} data-testid="button-back-home">
          Back to Home
        </Button>
      </div>
    );
  }

  if (isMultiFile) {
    const selectedFile = files[selectedFileIndex] || files[0];
    const sourceFiles = files.filter(f => !f.path.includes('.test.') && !f.path.includes('README'));
    const testFiles = files.filter(f => f.path.includes('.test.'));
    const docFiles = files.filter(f => f.path.includes('README'));

    return (
      <div className="flex flex-col h-dvh bg-background" data-testid="preview-page-multifile">
        <header className="flex flex-wrap items-center gap-2 px-4 py-2 border-b bg-background shrink-0">
          <div className="flex min-w-0 w-full items-center gap-2 sm:flex-[1_1_20rem]">
            <h1 className="min-w-0 font-semibold text-lg leading-snug [overflow-wrap:anywhere]" data-testid="text-project-name">{project.name}</h1>
            <span className="hidden sm:inline-flex shrink-0 text-xs text-muted-foreground bg-primary/10 px-2 py-0.5 rounded">
              Full-Stack Project
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={showReview ? "default" : "outline"}
              size="sm"
              onClick={() => setShowReview(!showReview)}
              data-testid="button-toggle-review-multi"
            >
              <Shield className="h-4 w-4 mr-2" />
              AI Review
            </Button>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleCopyLink}
              data-testid="button-copy-link"
            >
              {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
              {copied ? "Copied!" : "Copy Link"}
            </Button>
            <Button 
              size="sm" 
              onClick={handleDownload}
              data-testid="button-download"
            >
              <Download className="h-4 w-4 mr-2" />
              Download ZIP
            </Button>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => window.location.href = "/"}
              data-testid="button-back-to-editor"
            >
              Back to Editor
            </Button>
          </div>
        </header>

        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden sm:flex-row">
          <aside className="w-full h-36 shrink-0 border-b sm:border-b-0 sm:border-r sm:h-auto sm:w-48 lg:w-64 bg-card overflow-hidden flex flex-col">
            <div className="p-3 border-b">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-green-500" />
                <span>{files.length} Files Generated</span>
              </div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2">
                {sourceFiles.length > 0 && (
                  <div className="mb-4">
                    <p className="text-xs font-medium text-muted-foreground px-2 mb-1">Source Files</p>
                    {sourceFiles.map((file, idx) => {
                      const globalIdx = files.indexOf(file);
                      return (
                        <button
                          key={file.path}
                          onClick={() => setSelectedFileIndex(globalIdx)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded-md text-left hover-elevate ${
                            globalIdx === selectedFileIndex ? 'bg-primary/10 text-primary' : ''
                          }`}
                          data-testid={`button-file-${idx}`}
                        >
                          <FileCode className="h-4 w-4 shrink-0" />
                           <span className="min-w-0 truncate" title={file.path}>{file.path.split('/').pop()}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {testFiles.length > 0 && (
                  <div className="mb-4">
                    <p className="text-xs font-medium text-muted-foreground px-2 mb-1">Tests</p>
                    {testFiles.map((file, idx) => {
                      const globalIdx = files.indexOf(file);
                      return (
                        <button
                          key={file.path}
                          onClick={() => setSelectedFileIndex(globalIdx)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded-md text-left hover-elevate ${
                            globalIdx === selectedFileIndex ? 'bg-primary/10 text-primary' : ''
                          }`}
                          data-testid={`button-test-file-${idx}`}
                        >
                          <FileCode className="h-4 w-4 shrink-0 text-yellow-500" />
                           <span className="min-w-0 truncate" title={file.path}>{file.path.split('/').pop()}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {docFiles.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground px-2 mb-1">Documentation</p>
                    {docFiles.map((file, idx) => {
                      const globalIdx = files.indexOf(file);
                      return (
                        <button
                          key={file.path}
                          onClick={() => setSelectedFileIndex(globalIdx)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded-md text-left hover-elevate ${
                            globalIdx === selectedFileIndex ? 'bg-primary/10 text-primary' : ''
                          }`}
                          data-testid={`button-doc-file-${idx}`}
                        >
                          <FileCode className="h-4 w-4 shrink-0 text-blue-500" />
                           <span className="min-w-0 truncate" title={file.path}>{file.path.split('/').pop()}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </ScrollArea>
          </aside>

          <main className="min-w-0 min-h-0 flex-1 overflow-hidden flex flex-col">
            <div className="flex items-center gap-2 px-4 py-2 border-b bg-muted/30">
              <span className="min-w-0 text-sm text-muted-foreground break-all" title={selectedFile?.path}>{selectedFile?.path}</span>
            </div>
            <ScrollArea className="flex-1">
              <pre className="p-4 text-sm font-mono overflow-x-auto">
                <code>{selectedFile?.content || ''}</code>
              </pre>
            </ScrollArea>
          </main>

          {showReview && projectId && (
            <aside className="w-full h-1/2 border-t sm:border-t-0 sm:border-l sm:h-auto sm:w-60 lg:w-80 overflow-auto bg-background p-4 shrink-0" data-testid="aside-review-panel-multi">
              <CodeReviewPanel projectId={projectId} hasCode={hasCode} />
            </aside>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-dvh" data-testid="preview-page">
      <header className="flex flex-wrap items-center gap-2 px-4 py-2 border-b bg-background shrink-0">
        <div className="flex min-w-0 w-full items-center gap-2 sm:flex-[1_1_20rem]">
          <h1 className="min-w-0 font-semibold text-lg leading-snug [overflow-wrap:anywhere]" data-testid="text-project-name">{project.name}</h1>
          <span className="hidden sm:inline text-xs shrink-0 text-muted-foreground">LocalForge Preview</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={showReview ? "default" : "outline"}
            size="sm"
            onClick={() => setShowReview(!showReview)}
            data-testid="button-toggle-review"
          >
            <Shield className="h-4 w-4 mr-2" />
            AI Review
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleCopyLink}
            data-testid="button-copy-link"
          >
            {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
            {copied ? "Copied!" : "Copy Link"}
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleOpenFullscreen}
            data-testid="button-open-new-tab"
          >
            <ExternalLink className="h-4 w-4 mr-2" />
            Open in New Tab
          </Button>
          <Button
            size="sm"
            onClick={() => setShowExportDialog(true)}
            data-testid="button-export"
          >
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={() => window.location.href = "/"}
            data-testid="button-back-to-editor"
          >
            Back to Editor
          </Button>
        </div>
      </header>
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col sm:flex-row">
        <main className={`${showReview ? 'sm:w-1/2' : 'sm:w-full'} min-h-0 min-w-0 flex-1 overflow-hidden bg-white transition-all`}>
          <iframe
            srcDoc={previewSrcdoc}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-forms"
            title={`Preview: ${project.name}`}
            data-testid="iframe-standalone-preview"
          />
        </main>
        {showReview && projectId && (
          <aside className="h-1/2 sm:h-auto sm:w-1/2 border-t sm:border-t-0 sm:border-l overflow-auto bg-background p-4" data-testid="aside-review-panel">
            <CodeReviewPanel projectId={projectId} hasCode={hasCode} />
          </aside>
        )}
      </div>

      {projectId && (
        <ExportDialog
          open={showExportDialog}
          onOpenChange={setShowExportDialog}
          projectId={projectId}
          projectName={project.name}
        />
      )}
    </div>
  );
}
