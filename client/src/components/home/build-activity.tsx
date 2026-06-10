import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ChevronDown, ChevronRight, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { AIThinkingPanel } from "@/components/ai-thinking-panel";
import { DreamTeamThinkingTab } from "@/components/dream-team-thinking-tab";
import { TaskProgressPanel, type TaskItem } from "@/components/task-progress-panel";
import { ParallelDAGView } from "@/components/parallel/parallel-dag-view";
import type { ParallelDAGState } from "@/components/parallel/types";

interface BuildActivityProps {
  isGenerating: boolean;
  isPlanning: boolean;
  isBuilding: boolean;
  isFeatureVisible: (feature: string) => boolean;
  settings: { useDualModels: boolean };
  orchestratorThinking: { model: string; content: string } | null;
  orchestratorPhase: string | null;
  generationPhase: string | null;
  streamingCode: string;
  orchestratorTasks: { tasks: TaskItem[]; completedCount: number; totalCount: number };
  parallelDAGState?: ParallelDAGState | null;
  planningJobCount: number;
}

/**
 * BuildActivity consolidates the "AI is working" surfaces (thinking feed, task
 * progress, parallel DAG, background planning) into a single calm, collapsed
 * card. By default it shows one focal line — phase, current step and a thin
 * progress bar — and reveals the full detail panels on demand. The thinking
 * panels stay mounted while collapsed (toggled with `hidden`) so their
 * accumulated history survives expand/collapse during a generation.
 */
export function BuildActivity({
  isGenerating,
  isPlanning,
  isBuilding,
  isFeatureVisible,
  settings,
  orchestratorThinking,
  orchestratorPhase,
  generationPhase,
  streamingCode,
  orchestratorTasks,
  parallelDAGState,
  planningJobCount,
}: BuildActivityProps) {
  const [expanded, setExpanded] = useState(false);

  const dreamTeamMode = isFeatureVisible("dream-team") && settings.useDualModels;
  const isActive = isGenerating || isPlanning || isBuilding;
  const hasTasks = orchestratorTasks.tasks.length > 0;
  const hasDag = !!parallelDAGState && parallelDAGState.nodes.length > 0;
  const hasPlanningJobs = planningJobCount > 0;

  const shouldShow = isActive || hasTasks || hasDag || hasPlanningJobs;
  if (!shouldShow) return null;

  const phaseLabel = isPlanning
    ? "Planning"
    : isBuilding
      ? "Building"
      : isGenerating
        ? "Generating"
        : hasTasks
          ? "Build progress"
          : "Working";

  const inProgressTask = orchestratorTasks.tasks.find((t) => t.status === "in_progress");
  const currentStep =
    generationPhase || inProgressTask?.title || orchestratorPhase || "Working through your request…";

  const { completedCount, totalCount } = orchestratorTasks;
  const showProgress = totalCount > 0;
  const pct = showProgress ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="px-2 py-2 shrink-0">
      <Card className="border-border/50 bg-card/80 overflow-hidden" data-testid="build-activity">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40 transition-colors duration-200"
          data-testid="button-build-activity-toggle"
          aria-expanded={expanded}
        >
          <div className="flex-shrink-0">
            {isActive ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-green-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground truncate">{phaseLabel}</span>
              {showProgress && (
                <span
                  className="text-xs text-muted-foreground tabular-nums flex-shrink-0"
                  data-testid="text-build-progress"
                >
                  {completedCount}/{totalCount}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate" data-testid="text-build-step">
              {currentStep}
            </p>
            {hasPlanningJobs && (
              <p
                className="text-xs text-muted-foreground/70 truncate mt-0.5"
                data-testid="indicator-background-planning"
              >
                Planning {planningJobCount} background {planningJobCount === 1 ? "task" : "tasks"}
              </p>
            )}
          </div>
          {showProgress && (
            <div className="w-16 flex-shrink-0 hidden sm:block">
              <Progress value={pct} className="h-1" />
            </div>
          )}
          <div className="flex-shrink-0 text-muted-foreground">
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </div>
        </button>

        {/* Detail panels stay mounted (hidden when collapsed) so the thinking
            feed keeps its accumulated history through expand/collapse. */}
        <div className={cn("border-t border-border/40", !expanded && "hidden")}>
          <div className="p-2 space-y-2">
            {dreamTeamMode ? (
              <DreamTeamThinkingTab
                thinking={orchestratorThinking}
                phase={orchestratorPhase}
                isActive={isGenerating || isPlanning}
                isExpanded={true}
                compact
              />
            ) : (
              <AIThinkingPanel
                phase={orchestratorPhase}
                thinking={orchestratorThinking}
                generationPhase={generationPhase}
                isActive={isGenerating || isPlanning}
                streamingCode={streamingCode}
              />
            )}
            {hasTasks && (
              <TaskProgressPanel
                tasks={orchestratorTasks.tasks}
                completedCount={orchestratorTasks.completedCount}
                totalCount={orchestratorTasks.totalCount}
                isVisible={true}
              />
            )}
            {hasDag && parallelDAGState && (
              <div data-testid="parallel-dag-container">
                <ParallelDAGView dagState={parallelDAGState} />
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
