import { useState, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Loader2,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Trash2,
  Play,
  CheckCircle2,
  Circle,
  AlertCircle,
  X,
  FileText,
  ArrowRight,
  GripVertical,
  Save,
  Pencil,
  Search,
  MoreVertical,
  Clock,
  Link2,
  LayoutGrid,
  List,
  ExternalLink,
  Ban,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface TaskPlanStep {
  order: number;
  title: string;
  description: string;
  fileTargets: string[];
  codeHints?: string;
}

interface TaskPlanInstructions {
  summary: string;
  approach: string;
  steps: TaskPlanStep[];
  dependencies: string[];
  estimatedComplexity: string;
  risks: string[];
  acceptanceCriteria: string[];
}

interface ProjectTaskItem {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: "draft" | "planning" | "planned" | "building" | "done" | "failed";
  aiInstructions: TaskPlanInstructions | null;
  position: number;
  dependsOn?: string[] | null;
  createdAt: number;
  updatedAt: number;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bgColor: string; accentColor: string }> = {
  draft: { label: "Draft", color: "text-zinc-400", bgColor: "bg-zinc-500/10 border-zinc-500/20", accentColor: "border-l-zinc-400" },
  planning: { label: "Planning", color: "text-blue-400", bgColor: "bg-blue-500/10 border-blue-500/20", accentColor: "border-l-blue-400" },
  planned: { label: "Planned", color: "text-purple-400", bgColor: "bg-purple-500/10 border-purple-500/20", accentColor: "border-l-purple-400" },
  building: { label: "Building", color: "text-orange-400", bgColor: "bg-orange-500/10 border-orange-500/20", accentColor: "border-l-orange-400" },
  done: { label: "Done", color: "text-emerald-400", bgColor: "bg-emerald-500/10 border-emerald-500/20", accentColor: "border-l-emerald-400" },
  failed: { label: "Failed", color: "text-red-400", bgColor: "bg-red-500/10 border-red-500/20", accentColor: "border-l-red-400" },
};

type ColumnDef = { key: string; label: string };

const KANBAN_COLUMNS: ColumnDef[] = [
  { key: "drafts", label: "Drafts" },
  { key: "active", label: "Active" },
  { key: "ready", label: "Ready" },
  { key: "done", label: "Done" },
];

function getRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function getTaskNumber(task: ProjectTaskItem, allTasks: ProjectTaskItem[]): number {
  const sorted = [...allTasks].sort((a, b) => a.createdAt - b.createdAt);
  return sorted.findIndex(t => t.id === task.id) + 1;
}

function isTaskArchived(task: ProjectTaskItem): boolean {
  if (!task.aiInstructions) return false;
  const instructions = task.aiInstructions as unknown as Record<string, unknown>;
  return instructions.archived === true;
}

function isTaskBlocked(task: ProjectTaskItem, allTasks: ProjectTaskItem[]): { blocked: boolean; blockers: ProjectTaskItem[] } {
  const deps = task.dependsOn || [];
  if (deps.length === 0) return { blocked: false, blockers: [] };
  const blockers = deps
    .map(depId => allTasks.find(t => t.id === depId))
    .filter((t): t is ProjectTaskItem => !!t && t.status !== "done");
  return { blocked: blockers.length > 0, blockers };
}

type ViewMode = "board" | "list";
const VIEW_MODE_KEY = "task-board-view-mode";

function getStoredViewMode(): ViewMode {
  try {
    const stored = localStorage.getItem(VIEW_MODE_KEY);
    if (stored === "board" || stored === "list") return stored;
  } catch (err) {
    console.warn("[task-board] Failed to read view mode from localStorage", err);
  }
  return "board";
}

interface TaskBoardPanelProps {
  projectId: string;
}

export function TaskBoardPanel({ projectId }: TaskBoardPanelProps) {
  const { toast } = useToast();
  const [viewMode, setViewMode] = useState<ViewMode>(getStoredViewMode);
  const [searchQuery, setSearchQuery] = useState("");
  const [inlineTitle, setInlineTitle] = useState("");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    try { localStorage.setItem(VIEW_MODE_KEY, mode); } catch { /* localStorage write is non-critical */ }
  }, []);

  const { data: tasks = [], isLoading } = useQuery<ProjectTaskItem[]>({
    queryKey: ["/api/projects", projectId, "tasks"],
    enabled: !!projectId,
    refetchInterval: 5000,
  });

  useEffect(() => {
    if (!projectId) return;

    const url = `/api/projects/${projectId}/tasks/stream`;
    const es = new EventSource(url);

    const refresh = () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
    };

    es.addEventListener("planning_started", refresh);
    es.addEventListener("planning_progress", refresh);
    es.addEventListener("planning_complete", refresh);
    es.addEventListener("planning_failed", refresh);

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [projectId]);

  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return tasks;
    const q = searchQuery.toLowerCase();
    return tasks.filter(t => t.title.toLowerCase().includes(q));
  }, [tasks, searchQuery]);

  const columnTasks = useMemo(() => {
    return {
      drafts: filteredTasks.filter(t => ["draft", "planning", "failed"].includes(t.status)),
      active: filteredTasks.filter(t => ["planned", "building"].includes(t.status)),
      ready: filteredTasks.filter(t => t.status === "done" && !isTaskArchived(t)),
      done: filteredTasks.filter(t => t.status === "done" && isTaskArchived(t)),
    };
  }, [filteredTasks]);

  const createMutation = useMutation({
    mutationFn: async (data: { title: string; description?: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/tasks`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
      setInlineTitle("");
      toast({ title: "Task created" });
    },
    onError: () => {
      toast({ title: "Failed to create task", variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ taskId, updates }: { taskId: string; updates: Record<string, unknown> }) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/tasks/${taskId}`, updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const res = await apiRequest("DELETE", `/api/projects/${projectId}/tasks/${taskId}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
      toast({ title: "Task deleted" });
    },
  });

  const planMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/tasks/${taskId}/plan`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
      toast({ title: "AI is drafting build instructions..." });
    },
    onError: () => {
      toast({ title: "Failed to start planning", variant: "destructive" });
    },
  });

  const startBuildMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/tasks/${taskId}/start-build`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
      toast({ title: "Build started" });
    },
    onError: (err: Error) => {
      toast({ title: "Cannot start build", description: err.message, variant: "destructive" });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: async (taskIds: string[]) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/tasks/reorder`, { taskIds });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
    },
  });

  const handleInlineCreate = useCallback(() => {
    if (!inlineTitle.trim()) return;
    createMutation.mutate({ title: inlineTitle.trim() });
  }, [inlineTitle, createMutation]);

  const handleDragStart = useCallback((taskId: string) => {
    setDraggedTaskId(taskId);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, taskId: string) => {
    e.preventDefault();
    setDragOverTaskId(taskId);
  }, []);

  const handleDragEnd = useCallback(() => {
    if (draggedTaskId && dragOverTaskId && draggedTaskId !== dragOverTaskId) {
      const taskIds = tasks
        .sort((a, b) => a.position - b.position)
        .map(t => t.id);

      const fromIdx = taskIds.indexOf(draggedTaskId);
      const toIdx = taskIds.indexOf(dragOverTaskId);

      if (fromIdx !== -1 && toIdx !== -1) {
        const newOrder = [...taskIds];
        newOrder.splice(fromIdx, 1);
        newOrder.splice(toIdx, 0, draggedTaskId);
        reorderMutation.mutate(newOrder);
      }
    }
    setDraggedTaskId(null);
    setDragOverTaskId(null);
  }, [draggedTaskId, dragOverTaskId, tasks, reorderMutation]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12" data-testid="task-board-loading">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full" data-testid="task-board-panel">
      <div className="flex items-center gap-2 mb-4 px-1">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs"
            data-testid="input-search-tasks"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              data-testid="button-clear-search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {tasks.length > 0 && (
          <div className="flex items-center rounded-md border border-border/60 bg-muted/30 p-0.5 shrink-0" data-testid="view-mode-toggle">
            <button
              onClick={() => handleViewModeChange("board")}
              className={cn(
                "flex items-center justify-center h-6 w-6 rounded-sm transition-colors",
                viewMode === "board" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
              title="Board view"
              data-testid="button-view-board"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => handleViewModeChange("list")}
              className={cn(
                "flex items-center justify-center h-6 w-6 rounded-sm transition-colors",
                viewMode === "list" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
              title="List view"
              data-testid="button-view-list"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {tasks.length} task{tasks.length !== 1 ? "s" : ""}
        </span>
      </div>

      {tasks.length === 0 && (
        <div className="flex flex-col items-center justify-center py-10 text-center" data-testid="task-board-empty">
          <FileText className="h-8 w-8 text-muted-foreground/40 mb-3" />
          <p className="text-sm font-medium text-muted-foreground">No tasks queued</p>
          <p className="text-xs text-muted-foreground/70 mt-1 max-w-[200px]">
            Add tasks to plan and track your build queue
          </p>
        </div>
      )}

      {tasks.length > 0 && viewMode === "board" && (
        <div className="flex gap-3 overflow-x-auto pb-4 flex-1 min-h-0">
          {KANBAN_COLUMNS.map(col => {
            const colTasks = columnTasks[col.key as keyof typeof columnTasks] || [];

            return (
              <div
                key={col.key}
                className="flex flex-col min-w-[220px] w-[220px] shrink-0 bg-muted/20 rounded-lg border border-border/30"
                data-testid={`column-${col.key}`}
              >
                <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border/30">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {col.label}
                  </span>
                  <Badge variant="secondary" className="text-[10px] h-4 min-w-[16px] justify-center px-1 ml-auto">
                    {colTasks.length}
                  </Badge>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                  {colTasks.map(task => (
                    <KanbanCard
                      key={task.id}
                      task={task}
                      allTasks={tasks}
                      projectId={projectId}
                      expanded={expandedTaskId === task.id}
                      onToggleExpand={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)}
                      onPlan={() => planMutation.mutate(task.id)}
                      onStartBuild={() => startBuildMutation.mutate(task.id)}
                      onUpdateStatus={(status) => updateMutation.mutate({ taskId: task.id, updates: { status } })}
                      onUpdate={(updates) => updateMutation.mutate({ taskId: task.id, updates })}
                      onDelete={() => deleteMutation.mutate(task.id)}
                      isPlanPending={planMutation.isPending}
                      isDragging={draggedTaskId === task.id}
                      isDragOver={dragOverTaskId === task.id}
                      onDragStart={() => handleDragStart(task.id)}
                      onDragOver={(e) => handleDragOver(e, task.id)}
                      onDragEnd={handleDragEnd}
                    />
                  ))}
                </div>

                {col.key === "drafts" && (
                  <div className="p-2 border-t border-border/30">
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="Plan a new task…"
                        value={inlineTitle}
                        onChange={(e) => setInlineTitle(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleInlineCreate()}
                        className="h-7 text-xs flex-1"
                        data-testid="input-inline-add-task"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={handleInlineCreate}
                        disabled={!inlineTitle.trim() || createMutation.isPending}
                        data-testid="button-inline-add-task"
                      >
                        {createMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tasks.length > 0 && viewMode === "list" && (
        <TaskListView
          tasks={filteredTasks}
          allTasks={tasks}
          projectId={projectId}
          expandedTaskId={expandedTaskId}
          onToggleExpand={(id) => setExpandedTaskId(expandedTaskId === id ? null : id)}
          onPlan={(id) => planMutation.mutate(id)}
          onStartBuild={(id) => startBuildMutation.mutate(id)}
          onUpdateStatus={(id, status) => updateMutation.mutate({ taskId: id, updates: { status } })}
          onDelete={(id) => deleteMutation.mutate(id)}
          isPlanPending={planMutation.isPending}
          inlineTitle={inlineTitle}
          onInlineTitleChange={setInlineTitle}
          onInlineCreate={handleInlineCreate}
          isCreatePending={createMutation.isPending}
        />
      )}
    </div>
  );
}

const LIST_STATUS_ORDER: Array<ProjectTaskItem["status"]> = ["building", "planned", "planning", "draft", "failed", "done"];

interface TaskListViewProps {
  tasks: ProjectTaskItem[];
  allTasks: ProjectTaskItem[];
  projectId: string;
  expandedTaskId: string | null;
  onToggleExpand: (id: string) => void;
  onPlan: (id: string) => void;
  onStartBuild: (id: string) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onDelete: (id: string) => void;
  isPlanPending: boolean;
  inlineTitle: string;
  onInlineTitleChange: (v: string) => void;
  onInlineCreate: () => void;
  isCreatePending: boolean;
}

function TaskListView({
  tasks,
  allTasks,
  projectId,
  expandedTaskId,
  onToggleExpand,
  onPlan,
  onStartBuild,
  onUpdateStatus,
  onDelete,
  isPlanPending,
  inlineTitle,
  onInlineTitleChange,
  onInlineCreate,
  isCreatePending,
}: TaskListViewProps) {
  const sortedTasks = [...tasks].sort((a, b) => {
    const aIdx = LIST_STATUS_ORDER.indexOf(a.status);
    const bIdx = LIST_STATUS_ORDER.indexOf(b.status);
    if (aIdx !== bIdx) return aIdx - bIdx;
    return a.position - b.position;
  });

  const parentMap = new Map<string, string>();
  sortedTasks.forEach(task => {
    const deps = task.dependsOn || [];
    if (deps.length > 0) {
      for (const depId of deps) {
        const parent = sortedTasks.find(t => t.id === depId);
        if (parent) {
          parentMap.set(task.id, parent.id);
          break;
        }
      }
    }
  });

  if (parentMap.size === 0) {
    const titleToId = new Map<string, string>();
    sortedTasks.forEach(t => titleToId.set(t.title.toLowerCase(), t.id));
    sortedTasks.forEach(task => {
      const deps = task.aiInstructions?.dependencies || [];
      if (deps.length > 0 && !parentMap.has(task.id)) {
        for (const dep of deps) {
          const pid = titleToId.get(dep.toLowerCase());
          if (pid && pid !== task.id) {
            parentMap.set(task.id, pid);
            break;
          }
        }
      }
    });
  }

  const childrenMap = new Map<string, string[]>();
  parentMap.forEach((parentId, childId) => {
    const existing = childrenMap.get(parentId) || [];
    existing.push(childId);
    childrenMap.set(parentId, existing);
  });

  const rootTasks = sortedTasks.filter(t => !parentMap.has(t.id));
  const rendered = new Set<string>();

  const renderTask = (task: ProjectTaskItem, depth: number, isLastChild: boolean, parentDepths: number[]) => {
    if (rendered.has(task.id)) return null;
    rendered.add(task.id);
    const config = STATUS_CONFIG[task.status] || STATUS_CONFIG.draft;
    const hasInstructions = task.aiInstructions && (task.aiInstructions as TaskPlanInstructions).steps?.length > 0;
    const isExpanded = expandedTaskId === task.id;
    const children = childrenMap.get(task.id) || [];
    const { blocked } = isTaskBlocked(task, allTasks);

    return (
      <div key={task.id} data-testid={`list-task-${task.id}`}>
        <div
          className={cn(
            "group flex items-center gap-0 py-2.5 transition-colors",
            isExpanded ? "bg-muted/20" : "hover:bg-muted/10"
          )}
        >
          {depth > 0 && (
            <div className="flex items-center shrink-0" style={{ width: `${depth * 24}px` }}>
              {parentDepths.map((_, i) => (
                <div key={i} className="w-6 flex justify-center shrink-0">
                  {i < parentDepths.length - 1 ? (
                    <div className="w-px h-full bg-border/40" />
                  ) : null}
                </div>
              ))}
              <div className="w-6 flex items-center justify-center shrink-0 relative">
                <div className="absolute left-1/2 top-0 w-px h-1/2 bg-border/50" />
                <div className="absolute left-1/2 top-1/2 w-3 h-px bg-border/50" />
                {!isLastChild && (
                  <div className="absolute left-1/2 top-1/2 w-px h-1/2 bg-border/50" />
                )}
              </div>
            </div>
          )}

          <div className="flex items-center flex-1 min-w-0 gap-2 px-2">
            <StatusIcon status={task.status} />
            <span className="text-sm font-medium truncate flex-1">{task.title}</span>

            {blocked && (
              <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-amber-500/20 bg-amber-500/10 text-amber-400 shrink-0">
                Queued
              </Badge>
            )}

            <div className="flex items-center gap-1.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
              {task.status === "draft" && (
                <button
                  onClick={() => onPlan(task.id)}
                  disabled={isPlanPending}
                  className="text-purple-400 hover:text-purple-300 transition-colors"
                  title="Generate AI plan"
                  data-testid={`list-button-plan-${task.id}`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </button>
              )}
              {task.status === "planned" && (
                <button
                  onClick={() => onStartBuild(task.id)}
                  disabled={blocked}
                  className={cn("transition-colors", blocked ? "text-muted-foreground" : "text-orange-400 hover:text-orange-300")}
                  title={blocked ? "Blocked by dependencies" : "Start building"}
                  data-testid={`list-button-build-${task.id}`}
                >
                  <Play className="h-3.5 w-3.5" />
                </button>
              )}
              {task.status === "building" && (
                <button
                  onClick={() => onUpdateStatus(task.id, "done")}
                  className="text-emerald-400 hover:text-emerald-300 transition-colors"
                  title="Mark done"
                  data-testid={`list-button-done-${task.id}`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => onDelete(task.id)}
                className="text-muted-foreground hover:text-red-400 transition-colors"
                title="Delete"
                data-testid={`list-button-delete-${task.id}`}
              >
                <Ban className="h-3.5 w-3.5" />
              </button>
            </div>

            {hasInstructions && (
              <button
                onClick={() => onToggleExpand(task.id)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0"
                data-testid={`list-button-view-plan-${task.id}`}
              >
                <ExternalLink className="h-3 w-3" />
                <span>View plan</span>
              </button>
            )}

            <Badge
              variant="outline"
              className={cn("text-[10px] px-1.5 py-0 border shrink-0", config.bgColor, config.color)}
            >
              {config.label}
            </Badge>
          </div>
        </div>

        {isExpanded && hasInstructions && (
          <div className="border-t border-border/30 bg-muted/10" style={{ paddingLeft: `${(depth * 24) + 16}px` }}>
            <div className="p-3">
              <InstructionsView
                instructions={task.aiInstructions as TaskPlanInstructions}
                taskId={task.id}
                projectId={projectId}
                editable={task.status === "planned" || task.status === "draft"}
              />
            </div>
          </div>
        )}

        {children.length > 0 && children.map((childId, childIdx) => {
          const childTask = sortedTasks.find(t => t.id === childId);
          if (!childTask) return null;
          return renderTask(
            childTask,
            depth + 1,
            childIdx === children.length - 1,
            [...parentDepths, depth]
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      <div className="rounded-lg border border-border/60 overflow-hidden divide-y divide-border/30 flex-1 overflow-y-auto" data-testid="task-list-view">
        {rootTasks.map((task, idx) => renderTask(task, 0, idx === rootTasks.length - 1, []))}
      </div>
      <div className="flex items-center gap-1.5 px-1">
        <Input
          placeholder="Plan a new task…"
          value={inlineTitle}
          onChange={(e) => onInlineTitleChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onInlineCreate()}
          className="h-7 text-xs flex-1"
          data-testid="list-input-add-task"
        />
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          onClick={onInlineCreate}
          disabled={!inlineTitle.trim() || isCreatePending}
          data-testid="list-button-add-task"
        >
          {isCreatePending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
    </div>
  );
}

interface KanbanCardProps {
  task: ProjectTaskItem;
  allTasks: ProjectTaskItem[];
  projectId: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onPlan: () => void;
  onStartBuild: () => void;
  onUpdateStatus: (status: string) => void;
  onUpdate: (updates: Record<string, unknown>) => void;
  onDelete: () => void;
  isPlanPending: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

function KanbanCard({
  task,
  allTasks,
  projectId,
  expanded,
  onToggleExpand,
  onPlan,
  onStartBuild,
  onUpdateStatus,
  onUpdate,
  onDelete,
  isPlanPending,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragEnd,
}: KanbanCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || "");
  const [editDependsOn, setEditDependsOn] = useState<string[]>(task.dependsOn || []);
  const config = STATUS_CONFIG[task.status] || STATUS_CONFIG.draft;
  const hasInstructions = task.aiInstructions && (task.aiInstructions as TaskPlanInstructions).steps?.length > 0;
  const taskNum = getTaskNumber(task, allTasks);
  const { blocked, blockers } = isTaskBlocked(task, allTasks);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      className={cn(
        "rounded-lg border border-l-[3px] transition-all duration-200 bg-card cursor-pointer",
        config.accentColor,
        expanded ? "border-border shadow-sm" : "border-border/40 hover:border-border/80",
        isDragging && "opacity-50",
        isDragOver && "border-purple-500/50 bg-purple-500/5",
        blocked && "opacity-75"
      )}
      onClick={onToggleExpand}
      data-testid={`task-card-${task.id}`}
    >
      <div className="p-2.5">
        <div className="flex items-start justify-between gap-1.5">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-[10px] font-mono text-muted-foreground/60">#{taskNum}</span>
              <span className="text-xs font-medium truncate leading-tight">{task.title}</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Badge variant="outline" className={cn("text-[9px] px-1 py-0 h-4 border", config.bgColor, config.color)}>
                <StatusIcon status={task.status} size="tiny" />
                <span className="ml-0.5">{config.label}</span>
              </Badge>
              {blocked && (
                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-amber-500/20 bg-amber-500/10 text-amber-400" data-testid={`badge-queued-${task.id}`}>
                  Queued
                </Badge>
              )}
              {hasInstructions && (
                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-purple-500/20 bg-purple-500/10 text-purple-400">
                  AI
                </Badge>
              )}
              <span className="text-[10px] text-muted-foreground/50 flex items-center gap-0.5 ml-auto">
                <Clock className="h-2.5 w-2.5" />
                {getRelativeTime(task.updatedAt)}
              </span>
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted/60 shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                onClick={(e) => e.stopPropagation()}
                data-testid={`button-task-menu-${task.id}`}
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40" onClick={(e) => e.stopPropagation()}>
              {task.status === "draft" && (
                <DropdownMenuItem onClick={onPlan} disabled={isPlanPending} data-testid={`menu-plan-${task.id}`}>
                  <Sparkles className="h-3.5 w-3.5 mr-2 text-purple-400" />
                  Plan with AI
                </DropdownMenuItem>
              )}
              {task.status === "planned" && (
                <DropdownMenuItem onClick={onStartBuild} disabled={blocked} data-testid={`menu-build-${task.id}`}>
                  <Play className="h-3.5 w-3.5 mr-2 text-orange-400" />
                  {blocked ? "Blocked" : "Start Build"}
                </DropdownMenuItem>
              )}
              {task.status === "building" && (
                <DropdownMenuItem onClick={() => onUpdateStatus("done")} data-testid={`menu-done-${task.id}`}>
                  <CheckCircle2 className="h-3.5 w-3.5 mr-2 text-emerald-400" />
                  Mark Done
                </DropdownMenuItem>
              )}
              {task.status === "done" && !isTaskArchived(task) && (
                <DropdownMenuItem
                  onClick={() => onUpdate({ aiInstructions: { ...(task.aiInstructions || {}), archived: true } })}
                  data-testid={`menu-archive-${task.id}`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 mr-2 text-emerald-400" />
                  Move to Done
                </DropdownMenuItem>
              )}
              {task.status === "failed" && (
                <DropdownMenuItem onClick={() => onUpdateStatus("draft")} data-testid={`menu-retry-${task.id}`}>
                  <ArrowRight className="h-3.5 w-3.5 mr-2" />
                  Reset to Draft
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => { setIsEditing(true); setEditTitle(task.title); setEditDescription(task.description || ""); setEditDependsOn(task.dependsOn || []); }} data-testid={`menu-edit-${task.id}`}>
                <Pencil className="h-3.5 w-3.5 mr-2" />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onDelete} className="text-red-400 focus:text-red-400" data-testid={`menu-delete-${task.id}`}>
                <Trash2 className="h-3.5 w-3.5 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {blocked && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {blockers.map(blocker => (
              <div
                key={blocker.id}
                className="flex items-center gap-1 text-[9px] text-amber-500 bg-amber-500/10 border border-amber-500/20 rounded px-1.5 py-0.5"
                data-testid={`blocked-by-${blocker.id}`}
              >
                <Link2 className="h-2.5 w-2.5" />
                Blocked by #{getTaskNumber(blocker, allTasks)} {blocker.title.slice(0, 20)}{blocker.title.length > 20 ? "…" : ""}
              </div>
            ))}
          </div>
        )}
      </div>

      {(expanded || isEditing) && (
        <div className="px-2.5 pb-2.5 pt-1 border-t border-border/30 space-y-2" onClick={(e) => e.stopPropagation()}>
          {isEditing ? (
            <div className="space-y-2" data-testid={`edit-form-${task.id}`}>
              <Input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-7 text-xs"
                placeholder="Task title"
                autoFocus
                data-testid={`input-edit-title-${task.id}`}
              />
              <Textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="text-xs min-h-[40px] resize-none"
                placeholder="Description (optional)"
                rows={2}
                data-testid={`input-edit-description-${task.id}`}
              />
              {allTasks.filter(t => t.id !== task.id).length > 0 && (
                <div className="space-y-1" data-testid={`edit-dependencies-${task.id}`}>
                  <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                    <Link2 className="h-2.5 w-2.5" />
                    Depends on
                  </span>
                  <div className="max-h-[80px] overflow-y-auto space-y-0.5">
                    {allTasks.filter(t => t.id !== task.id).map(otherTask => {
                      const otherNum = getTaskNumber(otherTask, allTasks);
                      const isSelected = editDependsOn.includes(otherTask.id);
                      return (
                        <label
                          key={otherTask.id}
                          className={cn(
                            "flex items-center gap-1.5 text-[10px] px-1.5 py-0.5 rounded cursor-pointer hover:bg-muted/40",
                            isSelected && "bg-muted/30"
                          )}
                          data-testid={`dep-checkbox-${otherTask.id}`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              setEditDependsOn(prev =>
                                isSelected ? prev.filter(id => id !== otherTask.id) : [...prev, otherTask.id]
                              );
                            }}
                            className="h-3 w-3 rounded"
                          />
                          <span className="font-mono text-muted-foreground/60">#{otherNum}</span>
                          <span className="truncate">{otherTask.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  className="h-6 text-xs flex-1"
                  onClick={() => {
                    const updates: Record<string, unknown> = {
                      title: editTitle.trim(),
                      dependsOn: editDependsOn,
                      description: editDescription.trim() || null,
                    };
                    onUpdate(updates);
                    setIsEditing(false);
                  }}
                  disabled={!editTitle.trim()}
                  data-testid={`button-save-edit-${task.id}`}
                >
                  <Save className="h-3 w-3 mr-1" />
                  Save
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs"
                  onClick={() => setIsEditing(false)}
                  data-testid={`button-cancel-edit-${task.id}`}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              {task.description && (
                <p className="text-xs text-muted-foreground">{task.description}</p>
              )}

              {task.status === "planning" && (
                <div className="flex items-center gap-2 py-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
                  <span className="text-xs text-blue-400">AI is drafting build instructions...</span>
                </div>
              )}

              {hasInstructions && (
                <InstructionsView
                  instructions={task.aiInstructions as TaskPlanInstructions}
                  taskId={task.id}
                  projectId={projectId}
                  editable={task.status === "planned" || task.status === "draft"}
                />
              )}

              {task.status === "failed" && (
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-3.5 w-3.5 text-red-400" />
                  <span className="text-xs text-red-400">Planning failed.</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs h-6"
                    onClick={() => onUpdateStatus("draft")}
                    data-testid={`button-retry-task-${task.id}`}
                  >
                    Reset
                  </Button>
                </div>
              )}

              {task.status === "draft" && !hasInstructions && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 text-xs"
                  onClick={onPlan}
                  disabled={isPlanPending}
                  data-testid={`button-plan-full-${task.id}`}
                >
                  <Sparkles className="h-3 w-3" />
                  Generate Build Instructions
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StatusIcon({ status, size = "normal" }: { status: string; size?: "normal" | "tiny" }) {
  const s = size === "tiny" ? "h-2.5 w-2.5" : "h-3.5 w-3.5";
  switch (status) {
    case "done":
      return <CheckCircle2 className={cn(s, "text-emerald-500 shrink-0")} />;
    case "building":
      return <div className={cn(s, "rounded-full border-2 border-orange-500 border-t-transparent animate-spin shrink-0")} />;
    case "planning":
      return <Loader2 className={cn(s, "animate-spin text-blue-400 shrink-0")} />;
    case "planned":
      return <Sparkles className={cn(s, "text-purple-400 shrink-0")} />;
    case "failed":
      return <AlertCircle className={cn(s, "text-red-400 shrink-0")} />;
    default:
      return <Circle className={cn(s, "text-zinc-400 shrink-0")} />;
  }
}

interface InstructionsViewProps {
  instructions: TaskPlanInstructions;
  taskId: string;
  projectId: string;
  editable: boolean;
}

function InstructionsView({ instructions, taskId, projectId, editable }: InstructionsViewProps) {
  const { toast } = useToast();
  const [showSteps, setShowSteps] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editSummary, setEditSummary] = useState(instructions.summary);
  const [editApproach, setEditApproach] = useState(instructions.approach);

  const saveMutation = useMutation({
    mutationFn: async (updatedInstructions: TaskPlanInstructions) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/tasks/${taskId}`, {
        aiInstructions: updatedInstructions,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tasks"] });
      setIsEditing(false);
      toast({ title: "Instructions updated" });
    },
    onError: () => {
      toast({ title: "Failed to save instructions", variant: "destructive" });
    },
  });

  const handleSave = () => {
    saveMutation.mutate({
      ...instructions,
      summary: editSummary,
      approach: editApproach,
    });
  };

  const handleCancel = () => {
    setEditSummary(instructions.summary);
    setEditApproach(instructions.approach);
    setIsEditing(false);
  };

  return (
    <div className="space-y-2" data-testid="instructions-view">
      <div className="rounded-lg bg-muted/30 p-2.5 space-y-1.5">
        {editable && (
          <div className="flex justify-end">
            {isEditing ? (
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs gap-1"
                  onClick={handleSave}
                  disabled={saveMutation.isPending}
                  data-testid="button-save-instructions"
                >
                  {saveMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                  Save
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs"
                  onClick={handleCancel}
                  data-testid="button-cancel-edit"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs gap-1"
                onClick={() => setIsEditing(true)}
                data-testid="button-edit-instructions"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </Button>
            )}
          </div>
        )}

        {isEditing ? (
          <>
            <Textarea
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="text-xs min-h-[40px] resize-none"
              placeholder="Summary"
              data-testid="input-edit-summary"
            />
            <Textarea
              value={editApproach}
              onChange={(e) => setEditApproach(e.target.value)}
              className="text-xs min-h-[40px] resize-none"
              placeholder="Approach"
              data-testid="input-edit-approach"
            />
          </>
        ) : (
          <>
            <p className="text-xs font-medium">{instructions.summary}</p>
            <p className="text-xs text-muted-foreground">{instructions.approach}</p>
          </>
        )}

        {instructions.estimatedComplexity && (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
            {instructions.estimatedComplexity} complexity
          </Badge>
        )}
      </div>

      {instructions.steps.length > 0 && (
        <div>
          <button
            onClick={() => setShowSteps(!showSteps)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors mb-1.5"
            data-testid="button-toggle-steps"
          >
            {showSteps ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            {instructions.steps.length} step{instructions.steps.length !== 1 ? "s" : ""}
          </button>

          {showSteps && (
            <div className="space-y-1.5 ml-1">
              {instructions.steps.map((step, i) => (
                <div key={i} className="flex gap-2 text-xs" data-testid={`step-${i}`}>
                  <span className="text-muted-foreground shrink-0 w-4 text-right">{step.order}.</span>
                  <div className="flex-1 min-w-0">
                    <span className="font-medium">{step.title}</span>
                    <p className="text-muted-foreground mt-0.5">{step.description}</p>
                    {step.fileTargets.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {step.fileTargets.map((f, j) => (
                          <code key={j} className="text-[10px] bg-muted px-1 py-0.5 rounded">{f}</code>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {instructions.acceptanceCriteria.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Acceptance Criteria</span>
          <ul className="space-y-0.5">
            {instructions.acceptanceCriteria.map((c, i) => (
              <li key={i} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <ArrowRight className="h-3 w-3 shrink-0 mt-0.5" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
