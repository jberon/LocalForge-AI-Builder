import { useState, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EmptyState } from "@/components/empty-state";
import {
  AlertCircle,
  AlertTriangle,
  Bug,
  X,
  Wrench,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Trash2,
  Sparkles,
  FileCode,
  History,
  Zap,
  Brain,
  ShieldCheck,
  TrendingUp,
  Clock,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { useWorkspace } from "@/contexts/workspace-context";

export interface ErrorEntry {
  id: string;
  type: "generation" | "bundle" | "runtime" | "validation";
  message: string;
  timestamp: number;
  file?: string;
  line?: number;
  column?: number;
  stack?: string;
  suggestion?: string;
}

interface FixConfidence {
  confidence: "high" | "medium" | "low" | "unknown";
  fixRate: number;
  hasAutoFix: boolean;
  fixType: "local" | "llm" | "unknown";
  autoFix?: string;
}

interface FixHistoryEntry {
  sessionId: string;
  timestamp: string;
  filePath?: string;
  modelUsed?: string;
  errorsFound: number;
  errorsFixed: number;
  attempts: number;
  success: boolean;
  strategies: string[];
  errorCategories: string[];
  fixType: "local" | "llm";
}

export interface ErrorRecoveryPanelProps {
  errors: ErrorEntry[];
  onFixError: (error: ErrorEntry, suggestion: string) => void;
  onDismiss: (errorId: string) => void;
  onDismissAll: () => void;
  isFixing: boolean;
  lastPrompt?: string;
}

function generateSuggestion(error: ErrorEntry): string {
  if (error.suggestion) return error.suggestion;

  const { message } = error;

  if (message.includes("Cannot find module")) {
    const match = message.match(/Cannot find module ['"](.+?)['"]/);
    if (match) return `Add missing import for "${match[1]}"`;
    return "Add missing import";
  }

  if (message.includes("is not defined")) {
    const match = message.match(/(.+?)\s+is not defined/);
    if (match) return `Define ${match[1]} or add its import`;
    return "Define variable or add its import";
  }

  if (message.includes("Unexpected token")) {
    const match = message.match(/near (.+?)(?:\s|$)/);
    const context = match ? match[1].slice(0, 20) : "token";
    return `Fix syntax error near "${context}"`;
  }

  if (message.includes("Type error") || message.includes("is not assignable")) {
    return "Fix type mismatch";
  }

  if (message.includes("Cannot read properties of undefined")) {
    const match = message.match(/Cannot read properties of undefined \(reading '(.+?)'\)/);
    if (match) return `Add null check for "${match[1]}"`;
    return "Add null check for undefined property";
  }

  return `Fix the error: ${message.slice(0, 50)}${message.length > 50 ? "..." : ""}`;
}

function getErrorTypeColor(
  type: ErrorEntry["type"]
): { badge: string; icon: string; bg: string } {
  switch (type) {
    case "runtime":
      return {
        badge: "bg-red-500/10 text-red-500 border-red-500/20",
        icon: "text-red-500",
        bg: "bg-red-500/5",
      };
    case "bundle":
      return {
        badge: "bg-orange-500/10 text-orange-500 border-orange-500/20",
        icon: "text-orange-500",
        bg: "bg-orange-500/5",
      };
    case "validation":
      return {
        badge: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
        icon: "text-yellow-500",
        bg: "bg-yellow-500/5",
      };
    case "generation":
      return {
        badge: "bg-blue-500/10 text-blue-500 border-blue-500/20",
        icon: "text-blue-500",
        bg: "bg-blue-500/5",
      };
  }
}

function getErrorIcon(type: ErrorEntry["type"]) {
  switch (type) {
    case "runtime":
      return Bug;
    case "bundle":
      return AlertTriangle;
    case "validation":
      return AlertCircle;
    case "generation":
      return Sparkles;
  }
}

function ConfidenceBadge({ confidence, fixRate }: { confidence: string; fixRate: number }) {
  if (confidence === "unknown") return null;

  const config = {
    high: { label: "High confidence", className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" },
    medium: { label: "Medium confidence", className: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
    low: { label: "Low confidence", className: "bg-red-500/10 text-red-500 border-red-500/20" },
  }[confidence] || { label: "Unknown", className: "" };

  return (
    <Badge variant="outline" className={`text-xs ${config.className}`} data-testid="badge-fix-confidence">
      <ShieldCheck className="h-3 w-3 mr-1" />
      {config.label} {fixRate > 0 && `(${fixRate}%)`}
    </Badge>
  );
}

function FixTypeBadge({ fixType }: { fixType: "local" | "llm" | "unknown" }) {
  if (fixType === "unknown") return null;

  if (fixType === "local") {
    return (
      <Badge variant="outline" className="text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/20" data-testid="badge-fix-type-local">
        <Zap className="h-3 w-3 mr-1" />
        Quick fix
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className="text-xs bg-purple-500/10 text-purple-600 border-purple-500/20" data-testid="badge-fix-type-llm">
      <Brain className="h-3 w-3 mr-1" />
      AI fix
    </Badge>
  );
}

interface GroupedError {
  key: string;
  errors: ErrorEntry[];
  representative: ErrorEntry;
  count: number;
}

function groupDuplicateErrors(errors: ErrorEntry[]): GroupedError[] {
  const groups = new Map<string, ErrorEntry[]>();
  for (const error of errors) {
    const key = `${error.type}:${error.message}`;
    const existing = groups.get(key) || [];
    existing.push(error);
    groups.set(key, existing);
  }
  return Array.from(groups.entries()).map(([key, errs]) => ({
    key,
    errors: errs,
    representative: errs[0],
    count: errs.length,
  }));
}

function ErrorCard({
  group,
  onFix,
  onDismiss,
  isFixing,
}: {
  group: GroupedError;
  onFix: (error: ErrorEntry) => void;
  onDismiss: (errorId: string) => void;
  isFixing: boolean;
}) {
  const [stackExpanded, setStackExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const error = group.representative;

  const suggestion = generateSuggestion(error);
  const colorClasses = getErrorTypeColor(error.type);
  const IconComponent = getErrorIcon(error.type);

  const confidenceUrl = `/api/error-learning/fix-confidence?message=${encodeURIComponent(error.message)}`;
  const { data: fixInfo } = useQuery<FixConfidence>({
    queryKey: [confidenceUrl],
    enabled: !!error.message,
  });

  const handleCopy = async () => {
    await navigator.clipboard.writeText(error.message);
    setCopiedId(error.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDismissAll = () => {
    for (const e of group.errors) {
      onDismiss(e.id);
    }
  };

  return (
    <Card className={`border ${colorClasses.bg}`} data-testid={`card-error-${error.id}`}>
      <CardContent className="p-4">
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <IconComponent className={`h-4 w-4 mt-1 shrink-0 ${colorClasses.icon}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <Badge
                  variant="outline"
                  className={`capitalize text-xs ${colorClasses.badge}`}
                  data-testid={`badge-error-type-${error.type}`}
                >
                  {error.type}
                </Badge>
                {group.count > 1 && (
                  <Badge variant="secondary" className="text-xs" data-testid={`badge-error-count-${error.id}`}>
                    {group.count}x
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {formatDistanceToNow(error.timestamp, { addSuffix: true })}
                </span>
              </div>
              <p className="text-sm font-mono break-words text-foreground">{error.message}</p>
            </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleDismissAll}
              className="h-8 w-8 shrink-0"
              data-testid={`button-dismiss-error-${error.id}`}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {(error.file || error.line !== undefined) && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <FileCode className="h-3.5 w-3.5" />
              <span>
                {error.file}
                {error.line !== undefined && `:${error.line}`}
                {error.column !== undefined && `:${error.column}`}
              </span>
            </div>
          )}

          {error.stack && (
            <div>
              <button
                onClick={() => setStackExpanded(!stackExpanded)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                data-testid={`button-toggle-stack-${error.id}`}
              >
                {stackExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Stack trace
              </button>
              {stackExpanded && (
                <pre
                  className="mt-2 font-mono text-xs bg-background/50 p-2 rounded-lg border max-h-32 overflow-auto text-muted-foreground"
                  data-testid={`pre-stack-trace-${error.id}`}
                >
                  {error.stack}
                </pre>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 bg-background/40 rounded-lg border border-border/50 p-3">
            <Wrench className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-muted-foreground mb-1">Suggested fix:</p>
              <p className="text-sm text-foreground break-words">{suggestion}</p>
              {fixInfo && (fixInfo.confidence !== "unknown" || fixInfo.fixType !== "unknown") && (
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <ConfidenceBadge confidence={fixInfo.confidence} fixRate={fixInfo.fixRate} />
                  <FixTypeBadge fixType={fixInfo.fixType} />
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              size="sm"
              variant="default"
              onClick={() => onFix(error)}
              disabled={isFixing}
              className="flex-1"
              data-testid={`button-fix-error-${error.id}`}
            >
              {isFixing ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 mr-1.5 animate-pulse" />
                  Fixing...
                </>
              ) : fixInfo?.fixType === "local" ? (
                <>
                  <Zap className="h-3.5 w-3.5 mr-1.5" />
                  Quick Fix
                </>
              ) : (
                <>
                  <Wrench className="h-3.5 w-3.5 mr-1.5" />
                  Fix This
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopy}
              data-testid={`button-copy-error-${error.id}`}
            >
              {copiedId === error.id ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ErrorTypeGroup({
  type,
  errors,
  onFix,
  onDismiss,
  isFixing,
}: {
  type: ErrorEntry["type"];
  errors: ErrorEntry[];
  onFix: (error: ErrorEntry) => void;
  onDismiss: (errorId: string) => void;
  isFixing: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const colorClasses = getErrorTypeColor(type);
  const IconComponent = getErrorIcon(type);
  const grouped = useMemo(() => groupDuplicateErrors(errors), [errors]);

  return (
    <div className="space-y-2">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-4 py-3 rounded-lg border bg-background/40 hover:bg-background/60 transition-colors"
        data-testid={`button-toggle-error-type-${type}`}
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <IconComponent className={`h-4 w-4 ${colorClasses.icon}`} />
        <span className="text-sm font-medium capitalize">{type} Errors</span>
        <Badge variant="outline" className="ml-auto text-xs">
          {errors.length}
        </Badge>
      </button>
      {expanded && (
        <div className="space-y-2 pl-2">
          {grouped.map((group) => (
            <ErrorCard
              key={group.key}
              group={group}
              onFix={onFix}
              onDismiss={onDismiss}
              isFixing={isFixing}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FixHistorySection() {
  const { activeProjectId } = useWorkspace();
  const historyUrl = activeProjectId
    ? `/api/autofix/history?projectId=${activeProjectId}`
    : "/api/autofix/history";
  const { data: history } = useQuery<FixHistoryEntry[]>({
    queryKey: [historyUrl],
  });

  if (!history || history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-muted/50 mb-3">
          <History className="h-4 w-4 text-muted-foreground/40" />
        </div>
        <p className="text-sm text-muted-foreground">No fix history yet</p>
        <p className="text-xs text-muted-foreground/60 mt-1">Past fixes will appear here as the system resolves errors</p>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="section-fix-history">
      {history.map((entry, idx) => (
        <div
          key={entry.sessionId || idx}
          className="flex items-start gap-3 p-3 rounded-lg border bg-background/40"
          data-testid={`fix-history-entry-${idx}`}
        >
          <div className={`flex items-center justify-center w-7 h-7 rounded-md shrink-0 ${
            entry.success ? "bg-emerald-500/10" : "bg-red-500/10"
          }`}>
            {entry.success ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <X className="h-3.5 w-3.5 text-red-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-sm font-medium">
                {entry.errorsFixed}/{entry.errorsFound} fixed
              </span>
              <Badge
                variant="outline"
                className={`text-xs ${
                  entry.fixType === "local"
                    ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                    : "bg-purple-500/10 text-purple-600 border-purple-500/20"
                }`}
                data-testid={`badge-fix-type-${entry.fixType}`}
              >
                {entry.fixType === "local" ? (
                  <><Zap className="h-2.5 w-2.5 mr-1" />Local fix</>
                ) : (
                  <><Brain className="h-2.5 w-2.5 mr-1" />AI fix</>
                )}
              </Badge>
              {entry.strategies.map((s, i) => {
                const strategyLabels: Record<string, string> = {
                  "syntax-targeted": "Syntax",
                  "error-pattern-match": "Pattern",
                  "import-resolution": "Import",
                  "style-enforcement": "Style",
                  "full-rewrite-section": "Rewrite",
                };
                return (
                  <Badge key={i} variant="secondary" className="text-xs">
                    {strategyLabels[s] || s}
                  </Badge>
                );
              })}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {entry.filePath && <span className="truncate max-w-[180px]">{entry.filePath}</span>}
              <span>{entry.attempts} attempt{entry.attempts !== 1 ? "s" : ""}</span>
              {entry.timestamp && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDistanceToNow(new Date(entry.timestamp), { addSuffix: true })}
                </span>
              )}
            </div>
            {entry.errorCategories.length > 0 && (
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                {entry.errorCategories.map((cat, i) => (
                  <Badge key={i} variant="secondary" className="text-xs capitalize">
                    {cat}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function LearningStatsSection() {
  const { data: stats } = useQuery<{
    totalPatterns: number;
    learnedPatterns: number;
    totalErrors: number;
    overallFixRate: number;
    topCategories: Array<{ category: string; count: number }>;
    patternFixRates: Array<{ pattern: string; attempts: number; successes: number; fixRate: number }>;
  }>({
    queryKey: ["/api/error-learning/stats"],
  });

  if (!stats || stats.totalErrors === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-muted/50 mb-3">
          <TrendingUp className="h-4 w-4 text-muted-foreground/40" />
        </div>
        <p className="text-sm text-muted-foreground">No learning data yet</p>
        <p className="text-xs text-muted-foreground/60 mt-1">Error patterns and fix rates will build up over time</p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="section-learning-stats">
      <div className="grid grid-cols-3 gap-3">
        <div className="text-center p-3 rounded-lg border bg-background/40">
          <p className="text-lg font-semibold">{stats.totalErrors}</p>
          <p className="text-xs text-muted-foreground">Total errors</p>
        </div>
        <div className="text-center p-3 rounded-lg border bg-background/40">
          <p className="text-lg font-semibold">{Math.round(stats.overallFixRate * 100)}%</p>
          <p className="text-xs text-muted-foreground">Fix rate</p>
        </div>
        <div className="text-center p-3 rounded-lg border bg-background/40">
          <p className="text-lg font-semibold">{stats.learnedPatterns}</p>
          <p className="text-xs text-muted-foreground">Learned</p>
        </div>
      </div>

      {stats.topCategories.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Top error categories</p>
          <div className="space-y-1.5">
            {stats.topCategories.slice(0, 5).map((cat) => (
              <div key={cat.category} className="flex items-center justify-between text-sm">
                <span className="capitalize">{cat.category}</span>
                <Badge variant="secondary" className="text-xs">{cat.count}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {stats.patternFixRates.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Pattern fix rates</p>
          <div className="space-y-1.5">
            {stats.patternFixRates.slice(0, 5).map((p, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate text-xs">{p.pattern}</span>
                <Badge
                  variant="outline"
                  className={`text-xs shrink-0 ${
                    p.fixRate >= 0.7 ? "text-emerald-600" : p.fixRate >= 0.4 ? "text-amber-600" : "text-red-500"
                  }`}
                >
                  {Math.round(p.fixRate * 100)}%
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ErrorRecoveryPanel({
  errors,
  onFixError,
  onDismiss,
  onDismissAll,
  isFixing,
  lastPrompt,
}: ErrorRecoveryPanelProps) {
  const [activeTab, setActiveTab] = useState<"errors" | "history" | "insights">("errors");

  const groupedErrors = useMemo(() => {
    const groups: Record<ErrorEntry["type"], ErrorEntry[]> = {
      runtime: [],
      bundle: [],
      validation: [],
      generation: [],
    };

    for (const error of errors) {
      groups[error.type].push(error);
    }

    return groups;
  }, [errors]);

  const errorTypes: ErrorEntry["type"][] = [
    "runtime",
    "bundle",
    "validation",
    "generation",
  ];
  const visibleGroups = errorTypes.filter((type) => groupedErrors[type].length > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/50" data-testid="tabs-error-recovery">
        <button
          onClick={() => setActiveTab("errors")}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === "errors" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
          data-testid="tab-errors"
        >
          <AlertCircle className="h-3.5 w-3.5" />
          Errors
          {errors.length > 0 && (
            <Badge variant="destructive" className="text-xs h-4 min-w-[16px] px-1">
              {errors.length}
            </Badge>
          )}
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === "history" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
          data-testid="tab-fix-history"
        >
          <History className="h-3.5 w-3.5" />
          History
        </button>
        <button
          onClick={() => setActiveTab("insights")}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === "insights" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
          data-testid="tab-learning-insights"
        >
          <TrendingUp className="h-3.5 w-3.5" />
          Insights
        </button>
      </div>

      {activeTab === "errors" && (
        <>
          {errors.length === 0 ? (
            <EmptyState
              icon={Check}
              title="All quiet"
              description="No errors right now. Keep building."
              testId="empty-errors"
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-red-500" />
                  <span className="text-sm font-semibold">{errors.length} error{errors.length !== 1 ? "s" : ""}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onDismissAll}
                  data-testid="button-dismiss-all-errors"
                  className="h-7 text-xs"
                >
                  <Trash2 className="h-3 w-3 mr-1.5" />
                  Dismiss All
                </Button>
              </div>
              {lastPrompt && (
                <p className="text-xs text-muted-foreground">
                  Last prompt: {lastPrompt.slice(0, 100)}
                  {lastPrompt.length > 100 ? "..." : ""}
                </p>
              )}
              <ScrollArea className="w-full rounded-lg">
                <div className="space-y-3">
                  {visibleGroups.map((type) => (
                    <ErrorTypeGroup
                      key={type}
                      type={type}
                      errors={groupedErrors[type]}
                      onFix={(error) => {
                        const suggestion = generateSuggestion(error);
                        onFixError(error, suggestion);
                      }}
                      onDismiss={onDismiss}
                      isFixing={isFixing}
                    />
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}
        </>
      )}

      {activeTab === "history" && <FixHistorySection />}
      {activeTab === "insights" && <LearningStatsSection />}
    </div>
  );
}
