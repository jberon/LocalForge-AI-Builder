import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Shield, ShieldAlert, ShieldCheck, ScanLine, Eye, EyeOff, ChevronDown, ChevronRight, FileCode, Lightbulb } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { SecurityFinding } from "@shared/schema";
import { EmptyState } from "@/components/empty-state";

interface FindingsResponse {
  findings: SecurityFinding[];
  securityScore: number;
}

const SEVERITY_CONFIG = {
  critical: { label: "Critical", className: "bg-red-500/15 text-red-500 border-red-500/20" },
  high: { label: "High", className: "bg-orange-500/15 text-orange-500 border-orange-500/20" },
  medium: { label: "Medium", className: "bg-amber-500/15 text-amber-500 border-amber-500/20" },
  low: { label: "Low", className: "bg-blue-500/15 text-blue-500 border-blue-500/20" },
  info: { label: "Info", className: "bg-muted text-muted-foreground border-border/40" },
} as const;

const CATEGORY_LABELS: Record<string, string> = {
  xss: "Cross-Site Scripting",
  injection: "Injection",
  secrets: "Hardcoded Secrets",
  eval: "Code Execution",
  "insecure-http": "Insecure Transport",
  "data-exposure": "Data Exposure",
  "prototype-pollution": "Prototype Pollution",
  misc: "Miscellaneous",
};

interface SecurityPanelProps {
  projectId: string;
}

export function SecurityPanel({ projectId }: SecurityPanelProps) {
  const [showDismissed, setShowDismissed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(["critical", "high"]));

  const [hasScanned, setHasScanned] = useState(false);

  const findingsQuery = useQuery<FindingsResponse>({
    queryKey: ["/api/projects", projectId, "security", "findings"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/security/findings`);
      if (!res.ok) throw new Error("Failed to fetch findings");
      const data = await res.json();
      if (data.findings && data.findings.length > 0) setHasScanned(true);
      return data;
    },
    enabled: !!projectId,
  });

  const scanMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/security/scan`);
      return res.json();
    },
    onSuccess: () => {
      setHasScanned(true);
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "security", "findings"] });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (findingId: string) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/security/findings/${findingId}/dismiss`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "security", "findings"] });
    },
  });

  const findings = findingsQuery.data?.findings || [];
  const securityScore = findingsQuery.data?.securityScore ?? null;
  const activeFindings = findings.filter(f => !f.dismissed);
  const dismissedFindings = findings.filter(f => f.dismissed);
  const displayFindings = showDismissed ? findings : activeFindings;

  const groupedBySeverity = displayFindings.reduce<Record<string, SecurityFinding[]>>((acc, f) => {
    const key = f.severity;
    if (!acc[key]) acc[key] = [];
    acc[key].push(f);
    return acc;
  }, {});

  const severityOrder = ["critical", "high", "medium", "low", "info"] as const;
  const sortedGroups = severityOrder.filter(s => groupedBySeverity[s]?.length);

  const toggleGroup = (severity: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(severity)) next.delete(severity);
      else next.add(severity);
      return next;
    });
  };

  const criticalHighCount = activeFindings.filter(f => f.severity === "critical" || f.severity === "high").length;

  return (
    <div className="flex flex-col h-full" data-testid="panel-security">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          {activeFindings.length === 0 ? (
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
          ) : criticalHighCount > 0 ? (
            <ShieldAlert className="h-5 w-5 text-red-500" />
          ) : (
            <Shield className="h-5 w-5 text-amber-500" />
          )}
          <div>
            <p className="text-sm font-medium" data-testid="text-security-count">
              {activeFindings.length === 0
                ? "No issues found"
                : `${activeFindings.length} issue${activeFindings.length !== 1 ? "s" : ""} found`}
            </p>
            <div className="flex items-center gap-2">
              {securityScore !== null && (
                <p className="text-xs text-muted-foreground" data-testid="text-security-score">
                  Score: <span className={`font-medium ${securityScore >= 80 ? "text-emerald-500" : securityScore >= 50 ? "text-amber-500" : "text-red-500"}`}>{securityScore}/100</span>
                </p>
              )}
              {dismissedFindings.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {dismissedFindings.length} dismissed
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {dismissedFindings.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDismissed(!showDismissed)}
              className="h-7 px-2 text-xs"
              data-testid="button-toggle-dismissed"
            >
              {showDismissed ? <EyeOff className="h-3.5 w-3.5 mr-1" /> : <Eye className="h-3.5 w-3.5 mr-1" />}
              {showDismissed ? "Hide" : "Show"} dismissed
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => scanMutation.mutate()}
            disabled={scanMutation.isPending}
            className="h-7 px-3 text-xs"
            data-testid="button-run-scan"
          >
            <ScanLine className="h-3.5 w-3.5 mr-1.5" />
            {scanMutation.isPending ? "Scanning..." : "Scan"}
          </Button>
        </div>
      </div>

      {findingsQuery.isLoading && (
        <div className="flex flex-col items-center justify-center py-10">
          <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          <p className="text-xs text-muted-foreground mt-3">Loading findings...</p>
        </div>
      )}

      {!findingsQuery.isLoading && displayFindings.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title={hasScanned ? "All clear" : "Nothing to report yet"}
          description={hasScanned
            ? "No vulnerabilities found in your generated code."
            : "Run a scan to check your code for common security issues."}
          testId="empty-security"
        />
      )}

      {sortedGroups.length > 0 && (
        <div className="flex flex-col gap-2">
          {sortedGroups.map(severity => {
            const group = groupedBySeverity[severity];
            const config = SEVERITY_CONFIG[severity];
            const isExpanded = expandedGroups.has(severity);

            return (
              <div key={severity} className="rounded-xl border border-border/40 overflow-hidden" data-testid={`group-severity-${severity}`}>
                <button
                  onClick={() => toggleGroup(severity)}
                  className="flex items-center justify-between w-full px-3 py-2 hover:bg-muted/50 transition-colors duration-200"
                  data-testid={`button-toggle-group-${severity}`}
                >
                  <div className="flex items-center gap-2">
                    {isExpanded ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                    <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${config.className}`}>
                      {config.label}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{group.length} issue{group.length !== 1 ? "s" : ""}</span>
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-border/30">
                    {group.map(finding => (
                      <FindingCard
                        key={finding.id}
                        finding={finding}
                        onDismiss={() => dismissMutation.mutate(finding.id)}
                        isDismissing={dismissMutation.isPending}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FindingCard({
  finding,
  onDismiss,
  isDismissing,
}: {
  finding: SecurityFinding;
  onDismiss: () => void;
  isDismissing: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`px-3 py-2.5 border-b border-border/20 last:border-b-0 ${finding.dismissed ? "opacity-50" : ""}`}
      data-testid={`finding-${finding.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex-1 text-left"
          data-testid={`button-expand-finding-${finding.id}`}
        >
          <p className="text-sm font-medium leading-snug">{finding.title}</p>
          {finding.filePath && (
            <div className="flex items-center gap-1 mt-1">
              <FileCode className="h-3 w-3 text-muted-foreground/60" />
              <span className="text-xs text-muted-foreground/60">
                {finding.filePath}
                {finding.line ? `:${finding.line}` : ""}
              </span>
            </div>
          )}
          <Badge variant="outline" className="mt-1.5 text-[10px] px-1.5 py-0">
            {CATEGORY_LABELS[finding.category] || finding.category}
          </Badge>
        </button>
        {!finding.dismissed && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onDismiss}
            disabled={isDismissing}
            className="h-6 px-2 text-xs text-muted-foreground shrink-0"
            data-testid={`button-dismiss-${finding.id}`}
          >
            Dismiss
          </Button>
        )}
      </div>

      {expanded && (
        <div className="mt-2 space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
          <p className="text-xs text-muted-foreground leading-relaxed">{finding.description}</p>
          {finding.snippet && (
            <pre className="text-xs bg-muted/50 rounded-lg px-3 py-2 overflow-x-auto font-mono text-muted-foreground">
              {finding.snippet}
            </pre>
          )}
          {finding.suggestedFix && (
            <div className="flex items-start gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
              <Lightbulb className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>{finding.suggestedFix}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
