import { useState, useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicDemo } from "@/hooks/use-public-demo";

interface UseLLMConnectionOptions {
  endpoint: string;
  model?: string;
  pollInterval?: number;
}

interface QueueStatus {
  pending: number;
  active: number;
  maxQueueSize?: number;
  utilizationPercent?: number;
  isOverloaded?: boolean;
  isFull?: boolean;
}

interface ConnectionHealth {
  isHealthy: boolean;
  consecutiveFailures: number;
  lastError?: string;
}

interface Telemetry {
  avgTokensPerSecond: number;
  lastTokensPerSecond: number;
  warnings: string[];
}

interface TestModeData {
  available: boolean;
  active: boolean;
  connected: boolean;
  model?: string;
}

interface PublicCloudSettings {
  provider?: string;
  model?: string;
  hasApiKey?: boolean;
}

/** A visitor's own cloud provider is usable when it is enabled and has a key. */
export function isOwnCloudProviderReady(settings: PublicCloudSettings | undefined): boolean {
  if (!settings?.provider || settings.provider === "none" || settings.provider === "replit") return false;
  return !!settings.hasApiKey;
}

export type ConnectionState = "connected" | "disconnected" | "reconnecting" | "checking";
export type ActiveProvider = "local" | "cloud" | "unknown";

interface UseLLMConnectionReturn {
  isConnected: boolean | null;
  connectionState: ConnectionState;
  activeProvider: ActiveProvider;
  loadedModel: string | null;
  availableModels: string[];
  queueStatus: QueueStatus | null;
  health: ConnectionHealth | null;
  telemetry: Telemetry | null;
  isChecking: boolean;
  testModeActive: boolean;
  testModeConnected: boolean;
  wasReconnected: boolean;
  dismissReconnected: () => void;
  checkConnection: () => Promise<void>;
}

const FAST_POLL_MS = 5000;
const NORMAL_POLL_MS = 30000;

export function useLLMConnection(options?: Partial<UseLLMConnectionOptions>): UseLLMConnectionReturn {
  const { endpoint, model, pollInterval = NORMAL_POLL_MS } = options ?? {};
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [loadedModel, setLoadedModel] = useState<string | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [health, setHealth] = useState<ConnectionHealth | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [isCheckingLlm, setIsCheckingLlm] = useState(false);
  const [wasReconnected, setWasReconnected] = useState(false);
  const prevTestModeRef = useRef<boolean | undefined>(undefined);
  const prevConnectedRef = useRef<boolean | null>(null);

  const effectiveInterval = isConnected === false ? FAST_POLL_MS : pollInterval;
  const safeInterval = effectiveInterval > 0 ? effectiveInterval : false;

  // Public demo only: the visitor's own cloud key counts as a connection.
  // Their saved settings are private to them on the server.
  const { publicDemo, ready: demoStatusReady } = usePublicDemo();
  const { data: ownCloud, isPending: ownCloudPending } = useQuery<PublicCloudSettings>({
    queryKey: ["/api/llm/cloud-settings"],
    enabled: publicDemo,
    staleTime: 5000,
  });
  const ownCloudReady = publicDemo && isOwnCloudProviderReady(ownCloud);
  // Don't probe an endpoint until we know which kind of connection applies.
  const waitingForDemoInfo = !demoStatusReady || (publicDemo && ownCloudPending);

  const { data: testModeData, isFetching: isFetchingTestMode, refetch: refetchTestMode } = useQuery<TestModeData>({
    queryKey: ["/api/llm/test-mode/status"],
    refetchInterval: safeInterval,
    staleTime: 5000,
  });

  const testModeActive = testModeData?.active ?? false;
  const testModeConnected = testModeData?.connected ?? false;
  const isTestModeHandling = testModeActive && testModeConnected;

  const activeProvider: ActiveProvider = testModeActive || ownCloudReady ? "cloud" : endpoint ? "local" : "unknown";

  useEffect(() => {
    if (!ownCloudReady) return;
    prevConnectedRef.current = true;
    setIsConnected(true);
    const cloudModel = ownCloud?.model || null;
    setLoadedModel(cloudModel);
    setAvailableModels(cloudModel ? [cloudModel] : []);
    setQueueStatus(null);
    setHealth({ isHealthy: true, consecutiveFailures: 0 });
    setTelemetry(null);
  }, [ownCloudReady, ownCloud?.model]);

  useEffect(() => {
    if (testModeActive && testModeConnected) {
      const wasDisconnected = prevConnectedRef.current === false;
      if (wasDisconnected) {
        setWasReconnected(true);
      }
      prevConnectedRef.current = true;
      setIsConnected(true);
      setLoadedModel(testModeData?.model || "gpt-4o-mini");
      setAvailableModels([testModeData?.model || "gpt-4o-mini"]);
      setQueueStatus(null);
      setHealth({ isHealthy: true, consecutiveFailures: 0 });
      setTelemetry(null);
    } else if (testModeActive && !testModeConnected) {
      prevConnectedRef.current = false;
      setIsConnected(false);
      setAvailableModels([]);
      setLoadedModel(null);
      setHealth(null);
    }
  }, [testModeData, testModeActive, testModeConnected]);

  const fetchLlmStatus = useCallback(async () => {
    setIsCheckingLlm(true);
    try {
      const response = await fetch("/api/llm/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const data = await response.json();

      const wasDisconnected = prevConnectedRef.current === false;
      const nowConnected = !!data.connected;

      if (wasDisconnected && nowConnected) {
        setWasReconnected(true);
      }
      prevConnectedRef.current = nowConnected;

      setIsConnected(nowConnected);

      if (data.connected && data.models?.length > 0) {
        setAvailableModels(data.models);
        const activeModel = model || data.models[0];
        setLoadedModel(activeModel);
      } else {
        setAvailableModels([]);
        setLoadedModel(null);
      }

      if (data.queueStatus) {
        setQueueStatus(data.queueStatus);
      }
      if (data.health) {
        setHealth(data.health);
      }
      if (data.telemetry) {
        setTelemetry({
          avgTokensPerSecond: data.telemetry.avgTokensPerSecond,
          lastTokensPerSecond: data.telemetry.lastTokensPerSecond,
          warnings: data.telemetry.warnings || [],
        });
      }
    } catch {
      if (prevConnectedRef.current !== false) {
        prevConnectedRef.current = false;
      }
      setIsConnected(false);
      setAvailableModels([]);
      setLoadedModel(null);
      setQueueStatus(null);
      setHealth(null);
      setTelemetry(null);
    } finally {
      setIsCheckingLlm(false);
    }
  }, [endpoint, model]);

  const prevOwnCloudReadyRef = useRef(false);
  const initialCheckDoneRef = useRef(false);

  useEffect(() => {
    const wasOwnCloudReady = prevOwnCloudReadyRef.current;
    prevOwnCloudReadyRef.current = ownCloudReady;
    if (testModeActive || ownCloudReady || waitingForDemoInfo) return;
    // The visitor just removed their cloud key: re-check immediately.
    if (wasOwnCloudReady) fetchLlmStatus();

    const wasTestMode = prevTestModeRef.current;
    prevTestModeRef.current = isTestModeHandling;

    if (wasTestMode === true) {
      fetchLlmStatus();
    }

    if (wasTestMode === undefined || !initialCheckDoneRef.current) {
      initialCheckDoneRef.current = true;
      fetchLlmStatus();
    }

    if (!safeInterval) return;
    const interval = setInterval(fetchLlmStatus, safeInterval as number);
    return () => clearInterval(interval);
  }, [fetchLlmStatus, safeInterval, isTestModeHandling, testModeActive, ownCloudReady, waitingForDemoInfo]);

  useEffect(() => {
    prevTestModeRef.current = isTestModeHandling;
  }, [isTestModeHandling]);

  const checkConnection = useCallback(async () => {
    if (ownCloudReady) return;
    const { data } = await refetchTestMode();
    if (data?.active && data?.connected) return;
    if (data?.active && !data?.connected) return;
    await fetchLlmStatus();
  }, [refetchTestMode, fetchLlmStatus, ownCloudReady]);

  const dismissReconnected = useCallback(() => {
    setWasReconnected(false);
  }, []);

  const connectionState: ConnectionState = (() => {
    if (ownCloudReady) return "connected";
    if (testModeActive && testModeConnected) return "connected";
    if (testModeActive && !testModeConnected && isFetchingTestMode) return "reconnecting";
    if (testModeActive && !testModeConnected) return "disconnected";
    if (prevConnectedRef.current === false && isCheckingLlm) return "reconnecting";
    if (isConnected === null || isCheckingLlm) return "checking";
    if (isConnected) return "connected";
    return "disconnected";
  })();

  return {
    isConnected,
    connectionState,
    activeProvider,
    loadedModel,
    availableModels,
    queueStatus,
    health,
    telemetry,
    isChecking: isFetchingTestMode || isCheckingLlm,
    testModeActive,
    testModeConnected,
    wasReconnected,
    dismissReconnected,
    checkConnection,
  };
}
