export interface ErrorSuggestion {
  title: string;
  description: string;
  action?: () => void;
  actionLabel?: string;
}

export interface ErrorClassification {
  type: string;
  icon: "wifi-off" | "refresh" | "bug" | "alert" | "cpu" | "key" | "shield";
  severity: "critical" | "warning" | "info";
  transient: boolean;
  recoveryHint: "reconnect" | "retry" | "simplify" | "switch-model" | "reload" | "check-auth" | "free-memory" | "check-settings";
  suggestions: ErrorSuggestion[];
  settingsPath?: string;
}

export function classifyError(error: string): ErrorClassification {
  const lowerErr = error.toLowerCase();

  if (lowerErr.includes("econnrefused") || lowerErr.includes("network") || lowerErr.includes("fetch") || lowerErr.includes("connection")) {
    return {
      type: "Connection Error",
      icon: "wifi-off",
      severity: "critical",
      transient: true,
      recoveryHint: "reconnect",
      settingsPath: "/settings",
      suggestions: [
        { title: "Check LM Studio", description: "Make sure LM Studio is running and a model is loaded." },
        { title: "Verify endpoint", description: "Go to Settings and confirm your API endpoint URL is correct." },
        { title: "Restart server", description: "Try restarting LM Studio or the cloud provider service." },
      ],
    };
  }

  if (lowerErr.includes("401") || lowerErr.includes("unauthorized") || lowerErr.includes("invalid api key") || lowerErr.includes("authentication")) {
    return {
      type: "Authentication Error",
      icon: "key",
      severity: "critical",
      transient: false,
      recoveryHint: "check-auth",
      settingsPath: "/settings",
      suggestions: [
        { title: "Check API key", description: "Your API key may be invalid or expired. Update it in Settings." },
        { title: "Verify provider", description: "Make sure the correct cloud provider is selected and configured." },
      ],
    };
  }

  if (lowerErr.includes("403") || lowerErr.includes("forbidden") || lowerErr.includes("permission") || lowerErr.includes("access denied")) {
    return {
      type: "Access Denied",
      icon: "shield",
      severity: "critical",
      transient: false,
      recoveryHint: "check-auth",
      settingsPath: "/settings",
      suggestions: [
        { title: "Check permissions", description: "Your account may not have access to this model or resource." },
        { title: "Upgrade plan", description: "Some models require a paid plan. Check your provider's pricing." },
      ],
    };
  }

  if (lowerErr.includes("429") || lowerErr.includes("rate limit") || lowerErr.includes("too many requests") || lowerErr.includes("quota")) {
    return {
      type: "Rate Limited",
      icon: "refresh",
      severity: "warning",
      transient: true,
      recoveryHint: "retry",
      suggestions: [
        { title: "Wait a moment", description: "You've sent too many requests. Wait 30-60 seconds and try again." },
        { title: "Use a local model", description: "Switch to LM Studio for unlimited local generation with no rate limits." },
      ],
    };
  }

  if (lowerErr.includes("timeout") || lowerErr.includes("timed out") || lowerErr.includes("deadline") || lowerErr.includes("aborted")) {
    return {
      type: "Timeout Error",
      icon: "refresh",
      severity: "warning",
      transient: true,
      recoveryHint: "switch-model",
      settingsPath: "/settings",
      suggestions: [
        { title: "Try a faster model", description: "Switch to a smaller model that responds more quickly." },
        { title: "Simplify your prompt", description: "Try a shorter, more focused description to reduce generation time." },
        { title: "Check system resources", description: "Close other applications to free up memory and CPU." },
      ],
    };
  }

  if (lowerErr.includes("out of memory") || lowerErr.includes("oom") || lowerErr.includes("memory") || lowerErr.includes("heap")) {
    return {
      type: "Memory Error",
      icon: "cpu",
      severity: "critical",
      transient: false,
      recoveryHint: "free-memory",
      settingsPath: "/settings",
      suggestions: [
        { title: "Use a smaller model", description: "Switch to a model that uses less RAM (7B instead of 14B or 32B)." },
        { title: "Close other apps", description: "Free up system memory by closing resource-intensive applications." },
        { title: "Switch to Efficiency profile", description: "Go to Settings and select the Efficiency performance profile." },
      ],
    };
  }

  if (lowerErr.includes("context length") || lowerErr.includes("too long") || lowerErr.includes("maximum context") || lowerErr.includes("token limit")) {
    return {
      type: "Context Too Long",
      icon: "alert",
      severity: "warning",
      transient: false,
      recoveryHint: "simplify",
      suggestions: [
        { title: "Simplify the request", description: "Break your request into smaller, focused parts. Build one feature at a time." },
        { title: "Start a new project", description: "If the codebase has grown large, start fresh for the new feature." },
        { title: "Use a higher-context model", description: "Switch to a model with more context capacity (e.g., 32k or 128k)." },
      ],
    };
  }

  if (lowerErr.includes("syntax") || lowerErr.includes("parse") || lowerErr.includes("invalid") || lowerErr.includes("validation") || lowerErr.includes("unexpected token")) {
    return {
      type: "Validation Error",
      icon: "bug",
      severity: "warning",
      transient: true,
      recoveryHint: "retry",
      suggestions: [
        { title: "Retry generation", description: "The AI sometimes produces imperfect output. Retrying often fixes it." },
        { title: "Simplify your request", description: "Start with a simpler version and iterate from there." },
        { title: "Rephrase your prompt", description: "Try describing your app differently with clearer structure." },
      ],
    };
  }

  if (lowerErr.includes("model not found") || lowerErr.includes("no model") || lowerErr.includes("model not loaded") || lowerErr.includes("404")) {
    return {
      type: "Model Not Found",
      icon: "alert",
      severity: "critical",
      transient: false,
      recoveryHint: "check-settings",
      settingsPath: "/settings",
      suggestions: [
        { title: "Load a model", description: "Open LM Studio and load a model before generating code." },
        { title: "Check model name", description: "The configured model name may not match what's loaded. Check Settings." },
      ],
    };
  }

  if (lowerErr.includes("500") || lowerErr.includes("internal server") || lowerErr.includes("server error")) {
    return {
      type: "Server Error",
      icon: "alert",
      severity: "warning",
      transient: true,
      recoveryHint: "retry",
      suggestions: [
        { title: "Try again", description: "The server encountered an internal error. Retrying usually resolves it." },
        { title: "Restart LM Studio", description: "If the issue persists, restart your LM Studio server." },
      ],
    };
  }

  return {
    type: "Error",
    icon: "alert",
    severity: "info",
    transient: false,
    recoveryHint: "reload",
    suggestions: [
      { title: "Try again", description: "Temporary issues often resolve on retry." },
      { title: "Simplify", description: "Try a simpler prompt to isolate the issue." },
      { title: "Check settings", description: "Verify your model and API configuration in Settings." },
    ],
  };
}
