import { Component, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  RefreshCw,
  Wifi,
  WifiOff,
  Clock,
  FileWarning,
  HelpCircle,
  Settings,
  ArrowRight,
  Zap,
  Sparkles,
  Cpu,
  KeyRound,
  ShieldAlert,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { useLLMConnection, type ConnectionState } from "@/hooks/use-llm-connection";
import { classifyError as classifyErrorString, type ErrorClassification } from "@/lib/error-classifier";

type ErrorType = "network" | "llm_timeout" | "parse_error" | "render_error" | "unknown";

export interface RecoveryActions {
  onReconnect?: () => void;
  onSwitchModel?: () => void;
  onSimplifyPrompt?: () => void;
  onRequestAIFix?: () => void;
  onFreeMemory?: () => void;
  onCheckAuth?: () => void;
  onRetryStricterPrompt?: () => void;
  onRawTextFallback?: () => void;
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  context?: "preview" | "chat" | "settings" | "general";
  onError?: (error: Error, errorType: ErrorType) => void;
  onNavigate?: (path: string) => void;
  recoveryActions?: RecoveryActions;
  liveConnectionState?: ConnectionState;
  showLiveConnection?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorType: ErrorType;
  classification: ErrorClassification | null;
  retryCount: number;
  isRetrying: boolean;
  autoRetryScheduled: boolean;
}

function classifyError(error: Error): ErrorType {
  const message = error.message.toLowerCase();
  const name = error.name.toLowerCase();

  if (message.includes("network") || message.includes("fetch") || message.includes("connection") || name === "typeerror" && message.includes("failed to fetch")) {
    return "network";
  }
  if (message.includes("timeout") || message.includes("timed out") || message.includes("aborted")) {
    return "llm_timeout";
  }
  if (message.includes("json") || message.includes("parse") || message.includes("unexpected token")) {
    return "parse_error";
  }
  if (message.includes("render") || message.includes("component") || message.includes("react")) {
    return "render_error";
  }
  return "unknown";
}

const ICON_MAP: Record<string, typeof AlertTriangle> = {
  "wifi-off": WifiOff,
  refresh: RefreshCw,
  bug: FileWarning,
  alert: AlertTriangle,
  cpu: Cpu,
  key: KeyRound,
  shield: ShieldAlert,
};

function getErrorConfig(errorType: ErrorType): { icon: typeof AlertTriangle; title: string; description: string; retryable: boolean } {
  switch (errorType) {
    case "network":
      return { icon: Wifi, title: "Connection Issue", description: "Unable to connect to the server. Check your network connection and try again.", retryable: true };
    case "llm_timeout":
      return { icon: Clock, title: "Request Timed Out", description: "The AI model is taking too long to respond. This might happen with complex requests.", retryable: true };
    case "parse_error":
      return { icon: FileWarning, title: "Invalid Response", description: "Received an unexpected response format. The AI might be overloaded.", retryable: true };
    case "render_error":
      return { icon: AlertTriangle, title: "Display Error", description: "Something went wrong while displaying this content. The generated code might have issues.", retryable: true };
    default:
      return { icon: HelpCircle, title: "Unexpected Error", description: "An unexpected error occurred. Try refreshing the page.", retryable: true };
  }
}

function getContextAction(errorType: ErrorType, context?: string, classification?: ErrorClassification | null): { label: string; path: string } | null {
  if (context === "preview" && errorType === "render_error") return null;
  if (classification?.settingsPath) {
    const labels: Record<string, string> = {
      "Connection Error": "Check Connection",
      "Authentication Error": "Update API Key",
      "Access Denied": "Check Permissions",
      "Timeout Error": "Switch Model",
      "Memory Error": "Change Profile",
      "Model Not Found": "Configure Model",
    };
    return { label: labels[classification.type] || "Open Settings", path: classification.settingsPath };
  }
  if (errorType === "network") return { label: "Check Settings", path: "/settings" };
  if (errorType === "llm_timeout") return { label: "Switch Model", path: "/settings" };
  return null;
}

function ConnectionStatusInline({ state }: { state: ConnectionState }) {
  const config = {
    connected: { icon: CheckCircle2, label: "Reconnected", className: "text-emerald-600 dark:text-emerald-500", pulse: false },
    reconnecting: { icon: Loader2, label: "Reconnecting…", className: "text-amber-600 dark:text-amber-500", pulse: true },
    checking: { icon: Loader2, label: "Checking connection…", className: "text-muted-foreground", pulse: true },
    disconnected: { icon: WifiOff, label: "Disconnected", className: "text-destructive", pulse: false },
  }[state];
  const Icon = config.icon;
  return (
    <div
      className={`flex items-center gap-2 text-xs ${config.className} rounded-lg bg-muted/50 px-3 py-2 transition-colors duration-200`}
      data-testid="indicator-live-connection"
    >
      <Icon className={`h-3.5 w-3.5 ${config.pulse ? "animate-spin" : ""}`} />
      <span className="font-medium">{config.label}</span>
    </div>
  );
}

function RecoveryActionBar({
  hint,
  errorType,
  actions,
  onRetry,
  canRetry,
  isRetrying,
}: {
  hint: ErrorClassification["recoveryHint"] | null;
  errorType: ErrorType;
  actions?: RecoveryActions;
  onRetry: () => void;
  canRetry: boolean;
  isRetrying: boolean;
}) {
  const primaryButtons: Array<{ label: string; icon: typeof Wifi; onClick: () => void; testId: string }> = [];

  // Parse-error specific recovery comes first regardless of hint mapping
  if (errorType === "parse_error" && actions) {
    if (actions.onRetryStricterPrompt) {
      primaryButtons.push({ label: "Retry with Stricter Prompt", icon: Sparkles, onClick: actions.onRetryStricterPrompt, testId: "button-stricter-prompt" });
    }
    if (actions.onRawTextFallback) {
      primaryButtons.push({ label: "Fallback to Raw Text", icon: FileWarning, onClick: actions.onRawTextFallback, testId: "button-raw-text-fallback" });
    }
  }

  if (primaryButtons.length === 0 && hint && actions) {
    switch (hint) {
      case "reconnect":
        if (actions.onReconnect) primaryButtons.push({ label: "Reconnect Now", icon: Wifi, onClick: actions.onReconnect, testId: "button-reconnect" });
        break;
      case "switch-model":
        if (actions.onSwitchModel) primaryButtons.push({ label: "Switch to Faster Model", icon: Zap, onClick: actions.onSwitchModel, testId: "button-switch-model" });
        break;
      case "simplify":
        if (actions.onSimplifyPrompt) primaryButtons.push({ label: "Retry with Simpler Prompt", icon: Sparkles, onClick: actions.onSimplifyPrompt, testId: "button-simplify-prompt" });
        break;
      case "retry":
        if (actions.onRequestAIFix) primaryButtons.push({ label: "Request AI Fix", icon: Sparkles, onClick: actions.onRequestAIFix, testId: "button-request-ai-fix" });
        break;
      case "check-auth":
        if (actions.onCheckAuth) primaryButtons.push({ label: "Update Credentials", icon: KeyRound, onClick: actions.onCheckAuth, testId: "button-check-auth" });
        break;
      case "free-memory":
        if (actions.onFreeMemory) primaryButtons.push({ label: "Switch to Efficiency Profile", icon: Cpu, onClick: actions.onFreeMemory, testId: "button-free-memory" });
        break;
    }
  }

  if (primaryButtons.length === 0 && !canRetry) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {primaryButtons.map((b) => (
        <Button key={b.testId} onClick={b.onClick} className="gap-2 rounded-lg" data-testid={b.testId}>
          <b.icon className="h-4 w-4" />
          {b.label}
        </Button>
      ))}
      {canRetry && (
        <Button
          variant={primaryButtons.length > 0 ? "outline" : "default"}
          onClick={onRetry}
          disabled={isRetrying}
          className="gap-2 rounded-lg"
          data-testid="button-retry"
        >
          <RefreshCw className={`h-4 w-4 ${isRetrying ? "animate-spin" : ""}`} />
          {isRetrying ? "Retrying…" : "Retry"}
        </Button>
      )}
    </div>
  );
}

export class EnhancedErrorBoundary extends Component<Props, State> {
  private maxRetries = 3;
  private retryDelays = [1000, 2000, 4000];
  private autoRetryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorType: "unknown",
      classification: null,
      retryCount: 0,
      isRetrying: false,
      autoRetryScheduled: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    const errorType = classifyError(error);
    const classification = classifyErrorString(error.message);
    return { hasError: true, error, errorType, classification };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const errorType = classifyError(error);
    console.error(`[ErrorBoundary] ${errorType}:`, error, errorInfo);
    this.props.onError?.(error, errorType);

    const classification = classifyErrorString(error.message);
    if (classification.transient && this.state.retryCount < 1) {
      this.autoRetryTimer = setTimeout(() => this.handleRetry(), this.retryDelays[0]);
      this.setState({ autoRetryScheduled: true });
    }
  }

  componentWillUnmount() {
    if (this.autoRetryTimer) clearTimeout(this.autoRetryTimer);
  }

  handleRetry = async () => {
    const { retryCount } = this.state;
    if (retryCount >= this.maxRetries) return;

    this.setState({ isRetrying: true, autoRetryScheduled: false });
    const delay = this.retryDelays[retryCount] || 4000;
    await new Promise((resolve) => setTimeout(resolve, delay));

    this.setState({
      hasError: false,
      error: null,
      errorType: "unknown",
      classification: null,
      retryCount: retryCount + 1,
      isRetrying: false,
    });
  };

  handleReset = () => {
    if (this.autoRetryTimer) clearTimeout(this.autoRetryTimer);
    this.setState({
      hasError: false,
      error: null,
      errorType: "unknown",
      classification: null,
      retryCount: 0,
      isRetrying: false,
      autoRetryScheduled: false,
    });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    const { hasError, error, errorType, classification, retryCount, isRetrying, autoRetryScheduled } = this.state;

    if (hasError) {
      if (this.props.fallback) return this.props.fallback;

      const config = getErrorConfig(errorType);
      const Icon = classification?.icon ? (ICON_MAP[classification.icon] || config.icon) : config.icon;
      const canRetry = config.retryable && retryCount < this.maxRetries;
      const contextAction = getContextAction(errorType, this.props.context, classification);

      const severityClass =
        classification?.severity === "critical"
          ? "text-destructive"
          : classification?.severity === "warning"
          ? "text-amber-600 dark:text-amber-500"
          : "text-foreground";

      const showLiveConnection =
        this.props.showLiveConnection && classification?.recoveryHint === "reconnect" && this.props.liveConnectionState;

      return (
        <div className="flex items-center justify-center h-full p-4" data-testid="error-boundary-fallback">
          <Card className="max-w-md w-full rounded-2xl shadow-sm transition-shadow duration-200">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className={`flex items-center gap-2 ${severityClass}`}>
                  <Icon className="h-5 w-5" />
                  {classification?.type || config.title}
                </CardTitle>
                {classification?.transient && (
                  <Badge variant="outline" className="text-xs rounded-md" data-testid="badge-transient">
                    Transient
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">{config.description}</p>

              {showLiveConnection && this.props.liveConnectionState && (
                <ConnectionStatusInline state={this.props.liveConnectionState} />
              )}

              {classification && classification.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Suggestions</p>
                  {classification.suggestions.slice(0, 2).map((s, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-muted-foreground" data-testid={`suggestion-${idx}`}>
                      <ArrowRight className="h-3 w-3 mt-0.5 flex-shrink-0" />
                      <span><span className="font-medium text-foreground">{s.title}:</span> {s.description}</span>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground transition-colors duration-200">
                    Technical details
                  </summary>
                  <pre className="mt-2 bg-muted p-3 rounded-lg overflow-x-auto max-h-32">
                    {error.message}
                    {error.stack && `\n\n${error.stack}`}
                  </pre>
                </details>
              )}

              {retryCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Retry attempt {retryCount} of {this.maxRetries}
                </p>
              )}
              {autoRetryScheduled && (
                <p className="text-xs text-muted-foreground animate-pulse">Auto-retrying shortly…</p>
              )}
            </CardContent>
            <CardFooter className="gap-2 flex-wrap">
              <RecoveryActionBar
                hint={classification?.recoveryHint ?? null}
                errorType={errorType}
                actions={this.props.recoveryActions}
                onRetry={this.handleRetry}
                canRetry={canRetry}
                isRetrying={isRetrying}
              />
              {contextAction && this.props.onNavigate && (
                <Button
                  variant="outline"
                  onClick={() => this.props.onNavigate?.(contextAction.path)}
                  className="gap-2 rounded-lg"
                  data-testid="button-context-action"
                >
                  <Settings className="h-4 w-4" />
                  {contextAction.label}
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={this.handleReset}
                className="rounded-lg"
                data-testid="button-dismiss"
              >
                Dismiss
              </Button>
              <Button
                variant="ghost"
                onClick={this.handleReload}
                className="rounded-lg"
                data-testid="button-reload"
              >
                Reload Page
              </Button>
            </CardFooter>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

interface NetworkErrorBoundaryProps {
  children: ReactNode;
  endpoint?: string;
  onRetry?: () => void;
  recoveryActions?: RecoveryActions;
  onNavigate?: (path: string) => void;
}

export function NetworkErrorBoundary({ children, endpoint, onRetry, recoveryActions, onNavigate }: NetworkErrorBoundaryProps) {
  const { connectionState, checkConnection } = useLLMConnection({ endpoint });

  const mergedActions: RecoveryActions = {
    ...recoveryActions,
    onReconnect: recoveryActions?.onReconnect ?? (async () => {
      await checkConnection();
      onRetry?.();
    }),
  };

  return (
    <EnhancedErrorBoundary
      context="general"
      recoveryActions={mergedActions}
      onNavigate={onNavigate}
      liveConnectionState={connectionState}
      showLiveConnection
      onError={(error, type) => {
        if (type === "network" && onRetry) setTimeout(onRetry, 2000);
      }}
    >
      {children}
    </EnhancedErrorBoundary>
  );
}
