import { Component, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, RefreshCw, ArrowRight, Sparkles, FileCode, ChevronDown } from "lucide-react";
import { classifyError, type ErrorClassification } from "@/lib/error-classifier";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, classification: ErrorClassification) => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  classification: ErrorClassification | null;
  retryCount: number;
}

export class ErrorBoundary extends Component<Props, State> {
  private maxRetries = 2;

  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, classification: null, retryCount: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      error,
      classification: classifyError(error.message),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const classification = classifyError(error.message);
    console.error(`[ErrorBoundary] ${classification.type}:`, error, errorInfo);
    this.props.onError?.(error, classification);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, classification: null, retryCount: 0 });
  };

  handleRetry = () => {
    if (this.state.retryCount >= this.maxRetries) return;
    this.setState((prev) => ({
      hasError: false,
      error: null,
      classification: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const { error, classification, retryCount } = this.state;
      const canRetry = retryCount < this.maxRetries;

      return (
        <div className="flex items-center justify-center h-full p-4" data-testid="error-boundary-fallback">
          <Card className="max-w-md w-full rounded-2xl shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                {classification?.type || "Something went wrong"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                An error occurred while rendering this component. This might be due to invalid generated code or a temporary issue.
              </p>
              {classification && classification.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">What you can try</p>
                  {classification.suggestions.slice(0, 2).map((s, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-muted-foreground" data-testid={`suggestion-${idx}`}>
                      <ArrowRight className="h-3 w-3 mt-0.5 flex-shrink-0" />
                      <span><span className="font-medium text-foreground">{s.title}:</span> {s.description}</span>
                    </div>
                  ))}
                </div>
              )}
              {error && (
                <pre className="text-xs bg-muted p-3 rounded-lg overflow-x-auto max-h-32">
                  {error.message}
                </pre>
              )}
              {retryCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Retry {retryCount} of {this.maxRetries}
                </p>
              )}
            </CardContent>
            <CardFooter className="gap-2">
              {canRetry && (
                <Button onClick={this.handleRetry} className="gap-2 rounded-lg" data-testid="button-try-again">
                  <RefreshCw className="h-4 w-4" />
                  Try Again
                </Button>
              )}
              <Button variant="outline" onClick={() => window.location.reload()} className="rounded-lg" data-testid="button-reload-page">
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

interface PreviewErrorBoundaryProps {
  children: ReactNode;
  onRequestAIFix?: (error: Error) => void;
  onReset?: () => void;
}

interface PreviewErrorState {
  hasError: boolean;
  error: Error | null;
  detailsOpen: boolean;
}

export class PreviewErrorBoundary extends Component<PreviewErrorBoundaryProps, PreviewErrorState> {
  constructor(props: PreviewErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, detailsOpen: false };
  }

  static getDerivedStateFromError(error: Error): Partial<PreviewErrorState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[PreviewErrorBoundary]", error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, detailsOpen: false });
    this.props.onReset?.();
  };

  handleRequestAIFix = () => {
    if (this.state.error) {
      this.props.onRequestAIFix?.(this.state.error);
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const { error, detailsOpen } = this.state;
    const classification = error ? classifyError(error.message) : null;
    const firstLine = error?.stack?.split("\n").find((l) => /\.tsx?:|\.jsx?:/.test(l))?.trim();

    return (
      <div
        className="flex flex-col items-center justify-center h-full p-6 text-center"
        data-testid="preview-error-fallback"
      >
        <Card className="max-w-md w-full rounded-2xl shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-500">
              <AlertTriangle className="h-5 w-5" />
              Preview Couldn't Render
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-left">
            <p className="text-sm text-muted-foreground">
              The generated code threw an error while rendering. You can request an AI fix or inspect the
              error details below.
            </p>

            {error && (
              <div className="rounded-xl bg-muted/60 p-3 space-y-2">
                <p className="text-xs font-mono break-words text-foreground" data-testid="text-preview-error-message">
                  {error.message}
                </p>
                {firstLine && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <FileCode className="h-3 w-3 flex-shrink-0" />
                    <span className="font-mono truncate" data-testid="text-preview-error-location">{firstLine}</span>
                  </div>
                )}
              </div>
            )}

            {classification && classification.suggestions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Suggestions</p>
                {classification.suggestions.slice(0, 2).map((s, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 text-xs text-muted-foreground"
                    data-testid={`preview-suggestion-${idx}`}
                  >
                    <ArrowRight className="h-3 w-3 mt-0.5 flex-shrink-0" />
                    <span>
                      <span className="font-medium text-foreground">{s.title}:</span> {s.description}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {error?.stack && (
              <button
                type="button"
                onClick={() => this.setState({ detailsOpen: !detailsOpen })}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors duration-200"
                data-testid="button-toggle-preview-details"
              >
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-200 ${detailsOpen ? "rotate-180" : ""}`}
                />
                {detailsOpen ? "Hide" : "Show"} full stack trace
              </button>
            )}

            {detailsOpen && error?.stack && (
              <pre
                className="mt-2 text-xs bg-muted p-3 rounded-lg overflow-auto max-h-48 font-mono"
                data-testid="pre-preview-stack"
              >
                {error.stack}
              </pre>
            )}
          </CardContent>
          <CardFooter className="gap-2 flex-wrap">
            {this.props.onRequestAIFix && (
              <Button
                onClick={this.handleRequestAIFix}
                className="gap-2 rounded-lg"
                data-testid="button-request-ai-fix"
              >
                <Sparkles className="h-4 w-4" />
                Request AI Fix
              </Button>
            )}
            <Button
              variant="outline"
              onClick={this.handleReset}
              className="gap-2 rounded-lg"
              data-testid="button-preview-retry"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }
}
