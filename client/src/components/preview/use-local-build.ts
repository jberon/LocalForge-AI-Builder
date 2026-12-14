import { useState, useCallback, useEffect, useRef } from "react";
import { apiRequest } from "@/lib/queryClient";
import { getErrorMessage } from "@/lib/errors";
import { usePublicDemo } from "@/hooks/use-public-demo";

type BuildPhase = "idle" | "writing" | "installing" | "building" | "running" | "error" | "stopped";

interface UseLocalBuildOptions {
  projectId?: string;
  toast: (opts: { title: string; description?: string; variant?: "default" | "destructive" }) => void;
  autoStart?: boolean;
  generatedFiles?: { path: string; content: string }[];
  isGenerating?: boolean;
  onServerError?: (error: { message: string; line?: number; type?: string }) => void;
}

interface UseLocalBuildReturn {
  localBuildStatus: BuildPhase;
  localBuildPort: number | null;
  localBuildLogs: string[];
  localBuildPath: string | null;
  showLocalBuildLogs: boolean;
  setShowLocalBuildLogs: (show: boolean) => void;
  handleLocalBuild: () => Promise<void>;
  handleStopLocalBuild: () => Promise<void>;
  devServerUrl: string | null;
  previewMode: "live-server" | "quick-preview";
  setPreviewMode: (mode: "live-server" | "quick-preview") => void;
}

function parseServerError(logLine: string): { message: string; line?: number; type?: string } | null {
  if (/^\[.*\]\s*(INFO|DEBUG|WARN(?:ING)?)\b/i.test(logLine)) return null;
  if (/npm warn|deprecated|peer dep/i.test(logLine)) return null;

  const errorPatterns = [
    /(?:Uncaught\s+)?TypeError:\s*(.+)/,
    /(?:Uncaught\s+)?ReferenceError:\s*(.+)/,
    /(?:Uncaught\s+)?SyntaxError:\s*(.+)/,
    /Cannot find module\s+'([^']+)'/,
    /Module not found:\s*(.+)/,
    /Failed to compile:\s*(.+)/,
    /ENOENT.*no such file or directory.*'([^']+)'/,
    /(?:Uncaught|Unhandled)\s+(?:\w+)?Error:\s*(.+)/,
  ];

  for (const pattern of errorPatterns) {
    const match = logLine.match(pattern);
    if (match) {
      const lineMatch = logLine.match(/:(\d+)(?::\d+)?/);
      const typeMatch = logLine.match(/(TypeError|ReferenceError|SyntaxError|Error)/);
      return {
        message: match[1] || match[0],
        line: lineMatch ? parseInt(lineMatch[1], 10) : undefined,
        type: typeMatch ? typeMatch[1] : "RuntimeError",
      };
    }
  }
  return null;
}

export function useLocalBuild({ projectId, toast, autoStart: autoStartRequested = false, generatedFiles, isGenerating, onServerError }: UseLocalBuildOptions): UseLocalBuildReturn {
  // The public demo cannot run dev servers on the host; the in-browser quick
  // preview keeps working.
  const publicDemo = usePublicDemo();
  const localBuildBlocked = publicDemo.isBlocked("local-build");
  const autoStart = autoStartRequested && publicDemo.ready && !localBuildBlocked;
  const [localBuildStatus, setLocalBuildStatus] = useState<BuildPhase>("idle");
  const [localBuildPort, setLocalBuildPort] = useState<number | null>(null);
  const [localBuildLogs, setLocalBuildLogs] = useState<string[]>([]);
  const [showLocalBuildLogs, setShowLocalBuildLogs] = useState(false);
  const [localBuildPath, setLocalBuildPath] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"live-server" | "quick-preview">("quick-preview");
  const hasAutoStartedRef = useRef(false);
  const userStoppedRef = useRef(false);
  const prevGeneratingRef = useRef(isGenerating);
  const activeEventSourceRef = useRef<EventSource | null>(null);
  const runtimeLogSourceRef = useRef<EventSource | null>(null);
  const onServerErrorRef = useRef(onServerError);
  const [isCheckingRunning, setIsCheckingRunning] = useState(false);
  const isCheckingRunningRef = useRef(false);

  useEffect(() => {
    onServerErrorRef.current = onServerError;
  }, [onServerError]);

  const devServerUrl = localBuildStatus === "running" && localBuildPort
    ? `http://localhost:${localBuildPort}`
    : null;

  const startRuntimeLogStream = useCallback((pid: string) => {
    if (runtimeLogSourceRef.current) {
      runtimeLogSourceRef.current.close();
    }

    const logSource = new EventSource(`/api/local-build/${pid}/runtime-logs`);
    runtimeLogSourceRef.current = logSource;

    logSource.addEventListener("log", (e) => {
      const data = JSON.parse(e.data);
      setLocalBuildLogs((prev) => {
        const next = [...prev, data.message];
        return next.length > 200 ? next.slice(-200) : next;
      });

      const error = parseServerError(data.message);
      if (error && onServerErrorRef.current) {
        onServerErrorRef.current(error);
      }
    });

    logSource.addEventListener("status", (e) => {
      const data = JSON.parse(e.data) as { status: string; port?: number; error?: string };
      const phase = data.status as BuildPhase;
      if (["writing", "installing", "building", "running", "error", "stopped"].includes(phase)) {
        setLocalBuildStatus(phase);
        if (phase === "running" && data.port) {
          setLocalBuildPort(data.port);
          setPreviewMode("quick-preview");
        }
        if (phase === "error" && data.error) {
          if (onServerErrorRef.current) {
            onServerErrorRef.current({ message: data.error, type: "ServerCrash" });
          }
        }
      }
    });

    logSource.onerror = () => {};
  }, []);

  const handleLocalBuild = useCallback(async () => {
    if (localBuildBlocked) {
      toast({ title: "Not available in the public demo", description: publicDemo.message });
      return;
    }
    if (!projectId) {
      toast({ title: "Error", description: "No project selected", variant: "destructive" });
      return;
    }

    try {
      const runCheck = await apiRequest("GET", `/api/local-build/${projectId}/is-running`);
      const runData = await runCheck.json();
      if (runData.isRunning && runData.port) {
        setLocalBuildStatus("running");
        setLocalBuildPort(runData.port);
        setLocalBuildLogs(["Reconnected to already-running dev server"]);
        setPreviewMode("quick-preview");
        hasAutoStartedRef.current = true;
        startRuntimeLogStream(projectId);
        toast({ title: "Dev Server Active", description: `Already running at localhost:${runData.port}` });
        return;
      }
    } catch (err) {
      console.warn("[local-build] Failed to check running dev server status", err);
    }

    setLocalBuildStatus("writing");
    setLocalBuildLogs(["Starting local build..."]);

    if (activeEventSourceRef.current) {
      activeEventSourceRef.current.close();
      activeEventSourceRef.current = null;
    }
    if (runtimeLogSourceRef.current) {
      runtimeLogSourceRef.current.close();
      runtimeLogSourceRef.current = null;
    }

    try {
      const eventSource = new EventSource(`/api/local-build/${projectId}/build-stream`);
      activeEventSourceRef.current = eventSource;

      eventSource.addEventListener("log", (e) => {
        const data = JSON.parse(e.data);
        setLocalBuildLogs((prev) => {
          const next = [...prev, data.message];
          return next.length > 200 ? next.slice(-200) : next;
        });
      });

      eventSource.addEventListener("status", (e) => {
        const data = JSON.parse(e.data);
        const phase = data.status as BuildPhase;
        if (["writing", "installing", "building", "running", "error", "stopped"].includes(phase)) {
          setLocalBuildStatus(phase);
        }
      });

      eventSource.addEventListener("ready", (e) => {
        const data = JSON.parse(e.data);
        setLocalBuildPort(data.port);
        setLocalBuildStatus("running");
        setPreviewMode("quick-preview");
        toast({
          title: "Dev Server Ready",
          description: `App running at localhost:${data.port}`
        });
      });

      let buildCompleted = false;
      eventSource.addEventListener("complete", (e) => {
        buildCompleted = true;
        const data = JSON.parse(e.data);
        setLocalBuildPort(data.port);
        setLocalBuildPath(data.projectPath);
        setLocalBuildStatus("running");
        setPreviewMode("quick-preview");
        eventSource.close();
        activeEventSourceRef.current = null;

        startRuntimeLogStream(projectId);
      });

      let errorHandled = false;
      const handleBuildError = (errorMsg: string) => {
        if (errorHandled || buildCompleted) return;
        errorHandled = true;
        setLocalBuildLogs((prev) => [...prev, `Error: ${errorMsg}`]);
        setLocalBuildStatus("error");
        setPreviewMode("quick-preview");
        toast({
          title: "Live Server Failed",
          description: `${errorMsg}. Falling back to Quick Preview mode.`,
          variant: "destructive",
        });
        eventSource.close();
        activeEventSourceRef.current = null;
      };

      eventSource.addEventListener("error", (e) => {
        let errorMsg = "Build failed";
        try {
          const data = JSON.parse((e as MessageEvent).data);
          errorMsg = data.message || errorMsg;
        } catch {
          // JSON.parse of SSE error data may fail for non-JSON payloads; errorMsg default is used
        }
        handleBuildError(errorMsg);
      });

      eventSource.onerror = () => {
        handleBuildError("Could not connect to build server");
      };
    } catch (error: unknown) {
      setLocalBuildStatus("error");
      setPreviewMode("quick-preview");
      const msg = getErrorMessage(error);
      setLocalBuildLogs((prev) => [...prev, `Error: ${msg}`]);
      toast({
        title: "Live Server Failed",
        description: `${msg}. Using Quick Preview instead.`,
        variant: "destructive",
      });
    }
  }, [projectId, toast, startRuntimeLogStream, localBuildBlocked, publicDemo.message]);

  const handleHotUpdate = useCallback(async () => {
    if (!projectId) return;

    try {
      setLocalBuildLogs((prev) => [...prev, "Hot-updating files..."]);
      const response = await apiRequest("POST", `/api/local-build/${projectId}/hot-update`);
      const data = await response.json();
      const changedCount = (data.updatedFiles?.length || 0) + (data.deletedFiles?.length || 0);
      if (changedCount > 0) {
        setLocalBuildLogs((prev) => [...prev, `Updated ${data.updatedFiles?.length || 0} file(s), deleted ${data.deletedFiles?.length || 0} file(s)`]);
      } else {
        setLocalBuildLogs((prev) => [...prev, "No changes detected"]);
      }
      if (data.needsRestart && data.port) {
        setLocalBuildPort(data.port);
        toast({ title: "Dev server restarted", description: `New port: ${data.port}` });
        startRuntimeLogStream(projectId);
      }
    } catch (error: unknown) {
      setLocalBuildLogs((prev) => [...prev, `Hot-update failed: ${getErrorMessage(error)}`]);
    }
  }, [projectId, toast, startRuntimeLogStream]);

  const handleStopLocalBuild = useCallback(async () => {
    if (!projectId) return;

    if (activeEventSourceRef.current) {
      activeEventSourceRef.current.close();
      activeEventSourceRef.current = null;
    }
    if (runtimeLogSourceRef.current) {
      runtimeLogSourceRef.current.close();
      runtimeLogSourceRef.current = null;
    }

    userStoppedRef.current = true;
    try {
      await apiRequest("POST", `/api/local-build/${projectId}/stop-build`);
      setLocalBuildStatus("idle");
      setLocalBuildPort(null);
      setLocalBuildLogs((prev) => [...prev, "Build stopped"]);
      toast({ title: "Build Stopped" });
    } catch (error: unknown) {
      toast({ title: "Error", description: getErrorMessage(error), variant: "destructive" });
    }
  }, [projectId, toast]);

  const prevProjectIdRef = useRef<string | undefined>(undefined);
  const hasCheckedInitialRef = useRef(false);

  const checkIfRunning = useCallback((pid: string) => {
    if (localBuildBlocked) return;
    isCheckingRunningRef.current = true;
    setIsCheckingRunning(true);
    apiRequest("GET", `/api/local-build/${pid}/is-running`)
      .then(r => r.json())
      .then((data: { isRunning: boolean; port: number | null; status: string }) => {
        if (data.isRunning && data.port) {
          setLocalBuildStatus("running");
          setLocalBuildPort(data.port);
          setLocalBuildLogs(["Reconnected to running dev server"]);
          hasAutoStartedRef.current = true;
          startRuntimeLogStream(pid);
        }
      })
      .catch((err) => {
        console.warn("[local-build] Failed to check if dev server is running (non-blocking)", err);
      })
      .finally(() => {
        isCheckingRunningRef.current = false;
        setIsCheckingRunning(false);
      });
  }, [startRuntimeLogStream, localBuildBlocked]);

  useEffect(() => {
    // Wait until we know whether local builds exist here at all.
    if (!publicDemo.ready || localBuildBlocked) return;
    if (!hasCheckedInitialRef.current && projectId) {
      hasCheckedInitialRef.current = true;
      prevProjectIdRef.current = projectId;
      checkIfRunning(projectId);
      return;
    }

    if (prevProjectIdRef.current !== projectId) {
      prevProjectIdRef.current = projectId;
      hasAutoStartedRef.current = false;
      userStoppedRef.current = false;
      prevGeneratingRef.current = isGenerating;
      if (activeEventSourceRef.current) {
        activeEventSourceRef.current.close();
        activeEventSourceRef.current = null;
      }
      if (runtimeLogSourceRef.current) {
        runtimeLogSourceRef.current.close();
        runtimeLogSourceRef.current = null;
      }
      setLocalBuildStatus("idle");
      setLocalBuildPort(null);
      setLocalBuildLogs([]);
      setLocalBuildPath(null);

      if (projectId) {
        checkIfRunning(projectId);
      }
    }
  }, [projectId, isGenerating, checkIfRunning, publicDemo.ready, localBuildBlocked]);

  useEffect(() => {
    if (!autoStart || !projectId || !generatedFiles || generatedFiles.length === 0) return;

    const wasGenerating = prevGeneratingRef.current;
    prevGeneratingRef.current = isGenerating;

    if (wasGenerating && !isGenerating) {
      userStoppedRef.current = false;
      hasAutoStartedRef.current = true;
      if (localBuildStatus === "running") {
        handleHotUpdate();
      } else if (localBuildStatus === "idle" || localBuildStatus === "error") {
        handleLocalBuild();
      }
      return;
    }

    if (!hasAutoStartedRef.current && !userStoppedRef.current && !isGenerating && !isCheckingRunning && !isCheckingRunningRef.current && localBuildStatus === "idle") {
      hasAutoStartedRef.current = true;
      handleLocalBuild();
    }
  }, [autoStart, projectId, generatedFiles, isGenerating, isCheckingRunning, localBuildStatus, handleLocalBuild, handleHotUpdate]);

  useEffect(() => {
    return () => {
      if (activeEventSourceRef.current) {
        activeEventSourceRef.current.close();
        activeEventSourceRef.current = null;
      }
      if (runtimeLogSourceRef.current) {
        runtimeLogSourceRef.current.close();
        runtimeLogSourceRef.current = null;
      }
    };
  }, []);

  return {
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
  };
}
