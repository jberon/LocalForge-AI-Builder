import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { 
  FileCode, 
  Layers, 
  CheckCircle, 
  AlertCircle, 
  Loader2,
  ChevronRight,
  Lightbulb,
  AlertTriangle,
  Play,
  Edit2,
  X,
  Sparkles,
  Box,
  Code2,
  Database,
  Palette,
  TestTube
} from "lucide-react";
import type { Plan, PlanStep, ProductBrief } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ScopedBuildPanel } from "./scoped-build-panel";

interface PlanReviewPanelProps {
  plan: Plan | null;
  projectId?: string | null;
  onApprove: (plan?: Plan) => void;
  onReject: () => void;
  onBuild: (plan?: Plan) => void;
  isApproving?: boolean;
  isBuilding?: boolean;
}

const stepTypeIcons: Record<string, typeof Box> = {
  architecture: Layers,
  component: Code2,
  api: Box,
  database: Database,
  styling: Palette,
  testing: TestTube,
};

const stepTypeColors: Record<string, string> = {
  architecture: "text-blue-500",
  component: "text-purple-500",
  api: "text-green-500",
  database: "text-orange-500",
  styling: "text-pink-500",
  testing: "text-yellow-500",
};

const statusColors: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  approved: "bg-green-500/20 text-green-700 dark:text-green-300",
  building: "bg-blue-500/20 text-blue-700 dark:text-blue-300",
  completed: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
  failed: "bg-destructive/20 text-destructive",
};

export function PlanReviewPanel({
  plan,
  projectId,
  onApprove,
  onReject,
  onBuild,
  isApproving,
  isBuilding,
}: PlanReviewPanelProps) {
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [brief, setBrief] = useState<ProductBrief | null>(plan?.brief || null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  useEffect(() => {
    setBrief(plan?.brief || null);
    setEditing(false);
    setSaveError("");
  }, [plan?.id, plan?.brief?.version]);

  const saveBrief = async () => {
    if (!plan?.brief || !brief || !projectId) return;
    setSaving(true);
    setSaveError("");
    try {
      const { version, ...body } = brief;
      await apiRequest("PUT", `/api/projects/${projectId}/plan/brief`, {
        planId: plan.id, expectedVersion: plan.brief.version, brief: body,
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save brief");
    } finally {
      setSaving(false);
    }
  };
  const updateBrief = (change: Partial<ProductBrief>) => setBrief(prev => prev ? { ...prev, ...change } : prev);

  if (!plan) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <Sparkles className="w-12 h-12 text-muted-foreground mb-4" />
        <h3 className="text-lg font-semibold mb-2">No Plan Yet</h3>
        <p className="text-muted-foreground text-sm max-w-md">
          Use Plan & Build mode to have the AI create a detailed implementation plan before generating code.
        </p>
      </div>
    );
  }

  const toggleStep = (stepId: string) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      return next;
    });
  };

  const canApprove = plan.status === "draft" || (plan.status === "failed" && !!plan.brief);
  const canBuild = plan.status === "approved";
  const isInProgress = plan.status === "building";

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-3">
          <Layers className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-semibold">Implementation Plan</h2>
            <p className="text-sm text-muted-foreground">Review before building</p>
          </div>
        </div>
        <Badge className={statusColors[plan.status]} data-testid="badge-plan-status">
          {plan.status.charAt(0).toUpperCase() + plan.status.slice(1)}
        </Badge>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-4">
          {plan.brief && projectId && (plan.status === "approved" || !!plan.scopedBuild) && (
            <ScopedBuildPanel projectId={projectId} plan={plan} />
          )}
          {brief && (
            <Card className="p-4 space-y-4" data-testid="product-brief">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Product brief · revision {brief.version}</h3>
                  <p className="text-sm text-muted-foreground">
                    Review assumptions and answer only questions that change the product. Acceptance is pending until verified.
                  </p>
                </div>
                {!editing && plan.status !== "building" && (
                  <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Revise brief</Button>
                )}
              </div>
              {([
                ["goal", "Goal"], ["targetUsers", "Target users"], ["workflows", "Primary workflows"],
                ["screens", "Screens"], ["dataNeeds", "Data needs"], ["nonGoals", "Non-goals"],
                ["assumptions", "Assumptions (confirm or correct)"], ["questions", "Consequential open questions"],
              ] as const).map(([key, label]) => (
                <label key={key} className="block text-sm font-medium space-y-1">
                  <span>{label}</span>
                  {editing ? (
                    <textarea
                      className="w-full min-h-16 rounded-lg border bg-background p-2 text-sm"
                      aria-label={label}
                      value={key === "goal" ? brief.goal : brief[key].join("\n")}
                      onChange={event => updateBrief(key === "goal"
                        ? { goal: event.target.value }
                        : { [key]: event.target.value.split("\n").map(s => s.trim()).filter(Boolean) })}
                    />
                  ) : <p className="font-normal text-muted-foreground whitespace-pre-wrap">
                    {key === "goal" ? brief.goal : brief[key].join("\n") || "Not specified"}
                  </p>}
                </label>
              ))}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(["empty", "loading", "error", "success"] as const).map(key => (
                  <label key={key} className="block text-sm font-medium space-y-1">
                    <span>{key[0].toUpperCase() + key.slice(1)} state</span>
                    {editing ? <textarea className="w-full min-h-14 rounded-lg border bg-background p-2 text-sm"
                      aria-label={`${key} state`} value={brief.states[key]}
                      onChange={event => updateBrief({ states: { ...brief.states, [key]: event.target.value } })} />
                    : <p className="font-normal text-muted-foreground">{brief.states[key] || "Not specified"}</p>}
                  </label>
                ))}
              </div>
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">Acceptance criteria</h4>
                {brief.criteria.map((criterion, index) => (
                  <div key={criterion.id} className="rounded-lg border p-2 text-sm space-y-2">
                    <p className="text-xs text-muted-foreground">{criterion.id} · {criterion.progress}</p>
                    {editing ? <>
                      <textarea aria-label={`Outcome ${criterion.id}`} className="w-full min-h-14 rounded-lg border bg-background p-2"
                        value={criterion.outcome} onChange={event => updateBrief({ criteria: brief.criteria.map((c, i) =>
                          i === index ? { ...c, outcome: event.target.value } : c) })} />
                      <select aria-label={`Verification ${criterion.id}`} className="rounded-lg border bg-background p-2"
                        value={criterion.verification} onChange={event => updateBrief({ criteria: brief.criteria.map((c, i) =>
                          i === index ? { ...c, verification: event.target.value as "machine" | "manual" } : c) })}>
                        <option value="manual">Manual judgment</option><option value="machine">Machine-checkable</option>
                      </select>
                      <Button variant="ghost" size="sm" onClick={() => updateBrief({ criteria: brief.criteria.filter((_, i) => i !== index) })}>Remove</Button>
                    </> : <p>{criterion.outcome} <span className="text-muted-foreground">({criterion.verification})</span></p>}
                  </div>
                ))}
                {editing && <Button variant="outline" size="sm" onClick={() => updateBrief({
                  criteria: [...brief.criteria, { id: `new-${crypto.randomUUID()}`, outcome: "", verification: "manual", progress: "pending" }],
                })}>Add criterion</Button>}
              </div>
              {plan.buildRun && <p className="text-xs text-muted-foreground">
                Last build: {plan.buildRun.id} · brief revision {plan.buildRun.briefVersion}
              </p>}
              {!!plan.briefHistory?.length && (
                <details className="text-sm">
                  <summary className="cursor-pointer">Earlier approved revisions ({plan.briefHistory.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {plan.briefHistory.map(entry => (
                      <li key={entry.brief.version} className="rounded-lg border p-2">
                        Revision {entry.brief.version} · {entry.brief.goal}
                        {entry.buildRun && <p className="text-xs text-muted-foreground">
                          Build {entry.buildRun.id}
                        </p>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
              {editing && <div className="flex gap-2">
                <Button onClick={saveBrief} disabled={saving}>{saving ? "Saving…" : "Save revision"}</Button>
                <Button variant="outline" onClick={() => { setBrief(plan.brief || null); setEditing(false); setSaveError(""); }}>Cancel</Button>
              </div>}
            </Card>
          )}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                Summary
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm" data-testid="text-plan-summary">{plan.summary}</p>
            </CardContent>
          </Card>

          {plan.architecture && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-500" />
                  Architecture
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground" data-testid="text-plan-architecture">
                  {plan.architecture}
                </p>
              </CardContent>
            </Card>
          )}

          {plan.assumptions && plan.assumptions.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-muted-foreground" />
                  Assumptions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1" data-testid="list-assumptions">
                  {plan.assumptions.map((assumption, i) => (
                    <li key={i} className="text-sm flex items-start gap-2">
                      <span className="text-muted-foreground">•</span>
                      {assumption}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {plan.filePlan && plan.filePlan.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-emerald-500" />
                  Files to Create
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2" data-testid="list-file-plan">
                  {plan.filePlan.map((file, i) => (
                    <div key={i} className="flex items-start gap-3 p-2 rounded-md bg-muted/50">
                      <FileCode className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{file.path}</p>
                        <p className="text-xs text-muted-foreground">{file.purpose}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {plan.steps && plan.steps.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-primary" />
                  Implementation Steps
                </CardTitle>
                <CardDescription>
                  {plan.steps.length} step{plan.steps.length !== 1 ? "s" : ""} to complete
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2" data-testid="list-steps">
                  {plan.steps.map((step, i) => {
                    const Icon = stepTypeIcons[step.type] || Box;
                    const isExpanded = expandedSteps.has(step.id);
                    
                    return (
                      <div
                        key={step.id}
                        className="rounded-md border overflow-hidden"
                        data-testid={`card-step-${step.id}`}
                      >
                        <button
                          onClick={() => toggleStep(step.id)}
                          className="w-full flex items-center gap-3 p-3 text-left hover-elevate"
                          aria-label={`Toggle step ${i + 1}: ${step.title}`}
                        >
                          <div className="flex items-center justify-center w-6 h-6 rounded-full bg-muted text-xs font-medium">
                            {i + 1}
                          </div>
                          <Icon className={`w-4 h-4 ${stepTypeColors[step.type] || "text-muted-foreground"}`} />
                          <span className="flex-1 font-medium text-sm">{step.title}</span>
                          <Badge variant="outline" className="text-xs">
                            {step.type}
                          </Badge>
                          <ChevronRight className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                        </button>
                        {isExpanded && (
                          <div className="px-3 pb-3 pt-0">
                            <Separator className="mb-3" />
                            <p className="text-sm text-muted-foreground pl-9">
                              {step.description}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {plan.risks && plan.risks.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Potential Risks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1" data-testid="list-risks">
                  {plan.risks.map((risk, i) => (
                    <li key={i} className="text-sm flex items-start gap-2 text-muted-foreground">
                      <span>•</span>
                      {risk}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </ScrollArea>

      <div className="p-4 border-t bg-background">
        {canApprove && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={onReject}
              disabled={isApproving}
              data-testid="button-reject-plan"
            >
              <X className="w-4 h-4 mr-2" />
              Reject
            </Button>
            <Button
              className="flex-1"
              onClick={() => onApprove(plan)}
              disabled={isApproving || editing}
              data-testid="button-approve-plan"
            >
              {isApproving ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CheckCircle className="w-4 h-4 mr-2" />
              )}
              Approve Plan
            </Button>
          </div>
        )}

        {canBuild && (
          <Button
            className="w-full"
            onClick={() => onBuild(plan)}
            disabled={isBuilding || editing}
            data-testid="button-start-build"
          >
            {isBuilding ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Building...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 mr-2" />
                Start Building
              </>
            )}
          </Button>
        )}

        {isInProgress && (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Building in progress...
          </div>
        )}

        {plan.status === "completed" && (
          <div className="flex items-center justify-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
            <CheckCircle className="w-4 h-4" />
            Build completed successfully
          </div>
        )}

        {plan.status === "failed" && (
          <div className="text-center">
            <div className="flex items-center justify-center gap-2 text-sm text-destructive mb-2">
              <AlertCircle className="w-4 h-4" />
              Build failed
            </div>
            <Button variant="outline" size="sm" onClick={() => plan.brief ? onApprove(plan) : onBuild(plan)} data-testid="button-retry-build">
              <Edit2 className="w-3 h-3 mr-2" />
              {plan.brief ? "Reapprove to retry" : "Retry Build"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
