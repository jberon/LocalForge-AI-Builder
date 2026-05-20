import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ListTodo, Calculator, CloudSun, Utensils, Brain,
  ShoppingCart, Users, LayoutDashboard, Newspaper, Briefcase,
  Rocket, MessageCircle, BarChart3, Store, Activity,
  Sparkles, ArrowRight, Search, Bookmark, MoreVertical, Pencil, Trash2, User,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { PromptTemplate, ProjectTemplate, Project } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { SaveAsTemplateDialog } from "@/components/save-as-template-dialog";
import { EmptyState } from "@/components/empty-state";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  "list-todo": ListTodo,
  "calculator": Calculator,
  "cloud-sun": CloudSun,
  "utensils": Utensils,
  "brain": Brain,
  "shopping-cart": ShoppingCart,
  "users": Users,
  "layout-dashboard": LayoutDashboard,
  "newspaper": Newspaper,
  "briefcase": Briefcase,
  "rocket": Rocket,
  "message-circle": MessageCircle,
  "bar-chart-3": BarChart3,
  "store": Store,
  "activity": Activity,
};

const DIFFICULTY_COLORS: Record<string, string> = {
  beginner: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  intermediate: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  advanced: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
};

const CATEGORY_LABELS: Record<string, string> = {
  all: "All",
  dashboard: "Dashboards",
  ecommerce: "E-Commerce",
  social: "Social",
  productivity: "Productivity",
  landing: "Landing Pages",
  portfolio: "Portfolio",
  utility: "Utilities",
  game: "Games",
  other: "Other",
};

interface TemplateGalleryProps {
  onSelectTemplate: (prompt: string) => void;
  onSelectProject?: (projectId: string) => void;
}

type SortMode = "newest" | "most-used" | "alphabetical";

type UnifiedTemplate =
  | { kind: "builtin"; data: PromptTemplate }
  | { kind: "user"; data: ProjectTemplate };

export function TemplateGallery({ onSelectTemplate, onSelectProject }: TemplateGalleryProps) {
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("most-used");
  const [editingTemplate, setEditingTemplate] = useState<ProjectTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<ProjectTemplate | null>(null);
  const { toast } = useToast();

  const builtInQ = useQuery<PromptTemplate[]>({ queryKey: ["/api/templates"] });
  const userQ = useQuery<ProjectTemplate[]>({ queryKey: ["/api/project-templates"] });

  const useBuiltInMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest("POST", `/api/templates/${id}/use`, { createProject: true });
      return res.json() as Promise<{ template: PromptTemplate; project: Project }>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/templates"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Project created", description: `"${data.project.name}" was created from the template.` });
      if (onSelectProject) onSelectProject(data.project.id);
      else onSelectTemplate(data.template.prompt);
    },
    onError: () => {
      toast({ title: "Failed to use template", variant: "destructive" });
    },
  });

  const useUserMut = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await apiRequest("POST", `/api/project-templates/${id}/use`, { name });
      return res.json() as Promise<Project>;
    },
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ["/api/project-templates"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Project created", description: `"${project.name}" was created from the template.` });
      if (onSelectProject) onSelectProject(project.id);
    },
    onError: () => {
      toast({ title: "Failed to use template", variant: "destructive" });
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest("DELETE", `/api/project-templates/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/project-templates"] });
      toast({ title: "Template deleted" });
      setDeletingTemplate(null);
    },
  });

  const unified: UnifiedTemplate[] = useMemo(() => {
    const built: UnifiedTemplate[] = (builtInQ.data ?? []).map(t => ({ kind: "builtin" as const, data: t }));
    const user: UnifiedTemplate[] = (userQ.data ?? []).map(t => ({ kind: "user" as const, data: t }));
    return [...user, ...built];
  }, [builtInQ.data, userQ.data]);

  const categories = useMemo(() => {
    return ["all", ...Array.from(new Set(unified.map(u => u.data.category)))];
  }, [unified]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = unified.filter(u => {
      if (activeCategory !== "all" && u.data.category !== activeCategory) return false;
      if (!q) return true;
      return u.data.name.toLowerCase().includes(q) || u.data.description.toLowerCase().includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sortMode === "alphabetical") return a.data.name.localeCompare(b.data.name);
      if (sortMode === "most-used") return (b.data.usageCount ?? 0) - (a.data.usageCount ?? 0);
      // newest
      const aTime = a.kind === "user" ? a.data.createdAt : 0;
      const bTime = b.kind === "user" ? b.data.createdAt : 0;
      return bTime - aTime;
    });
    return list;
  }, [unified, activeCategory, search, sortMode]);

  const isLoading = builtInQ.isLoading || userQ.isLoading;

  const handleSelectBuiltIn = (t: PromptTemplate) => {
    useBuiltInMut.mutate(t.id);
  };

  const handleUseUser = (t: ProjectTemplate) => {
    useUserMut.mutate({ id: t.id, name: t.name });
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-[1100px] mt-8">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-section text-foreground" data-testid="text-templates-heading">Templates</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Skeleton key={i} className="h-40 rounded-md" />
          ))}
        </div>
      </div>
    );
  }

  if (unified.length === 0) return null;

  return (
    <div className="w-full max-w-[1100px] mt-8" data-testid="template-gallery">
      <div className="flex items-center justify-between gap-2 mb-4 px-1 flex-wrap">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-section text-foreground" data-testid="text-templates-heading">Templates</h2>
          <Badge variant="secondary" className="text-xs" data-testid="badge-template-count">
            {unified.length}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates"
              className="h-9 w-52 pl-8 rounded-lg text-sm"
              data-testid="input-search-templates"
            />
          </div>
          <Select value={sortMode} onValueChange={(v) => setSortMode(v as SortMode)}>
            <SelectTrigger className="h-9 w-40 rounded-lg text-sm" data-testid="select-sort-templates">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="most-used" data-testid="option-sort-most-used">Most Used</SelectItem>
              <SelectItem value="newest" data-testid="option-sort-newest">Newest</SelectItem>
              <SelectItem value="alphabetical" data-testid="option-sort-alphabetical">A–Z</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4 px-1">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              activeCategory === cat
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted/40 text-muted-foreground border-transparent hover:bg-muted"
            }`}
            data-testid={`chip-category-${cat}`}
          >
            {CATEGORY_LABELS[cat] || cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No templates match"
          description="Try a different search or clear the filters to see everything."
          action={search.trim() || activeCategory !== "all" ? {
            label: "Clear filters",
            onClick: () => { setSearch(""); setActiveCategory("all"); },
            testId: "button-clear-template-filters",
          } : undefined}
          testId="text-no-results"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((entry) => {
            if (entry.kind === "builtin") {
              const t = entry.data;
              const IconComp = ICON_MAP[t.icon] || Sparkles;
              return (
                <Card
                  key={`builtin-${t.id}`}
                  className="overflow-hidden hover-elevate transition-all group flex flex-col"
                  data-testid={`card-template-${t.id}`}
                >
                  <div className="h-24 w-full bg-gradient-to-br from-primary/15 via-primary/5 to-transparent flex items-center justify-center">
                    <IconComp className="h-7 w-7 text-primary/70" />
                  </div>
                  <div className="p-3 space-y-2 flex-1 flex flex-col">
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-foreground truncate" data-testid={`text-template-name-${t.id}`}>
                        {t.name}
                      </h3>
                      <div className="text-xs text-muted-foreground mt-0.5">Built-in template</div>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 flex-1" data-testid={`text-template-desc-${t.id}`}>
                      {t.description}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge
                          variant="secondary"
                          className={`text-xs px-1.5 py-0 border ${DIFFICULTY_COLORS[t.difficulty]}`}
                          data-testid={`badge-difficulty-${t.id}`}
                        >
                          {t.difficulty}
                        </Badge>
                        {t.usageCount > 0 && (
                          <span className="text-xs text-muted-foreground" data-testid={`text-usage-${t.id}`}>
                            {t.usageCount} uses
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        className="h-7 text-xs rounded-lg"
                        onClick={() => handleSelectBuiltIn(t)}
                        data-testid={`button-use-builtin-${t.id}`}
                      >
                        Use Template
                        <ArrowRight className="h-3 w-3 ml-1" />
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            }

            const t = entry.data;
            return (
              <Card
                key={`user-${t.id}`}
                className="overflow-hidden hover-elevate transition-all group flex flex-col"
                data-testid={`card-user-template-${t.id}`}
              >
                {t.coverImage ? (
                  <div className="h-24 w-full overflow-hidden bg-muted">
                    <img src={t.coverImage} alt={t.name} className="w-full h-full object-cover" />
                  </div>
                ) : (
                  <div className="h-24 w-full bg-gradient-to-br from-primary/15 via-primary/5 to-transparent flex items-center justify-center">
                    <Bookmark className="h-6 w-6 text-primary/60" />
                  </div>
                )}
                <div className="p-3 space-y-2 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-medium text-foreground truncate" data-testid={`text-user-template-name-${t.id}`}>
                        {t.name}
                      </h3>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                        <User className="h-3 w-3" />
                        <span>Your template</span>
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 -mr-1"
                          onClick={(e) => e.stopPropagation()}
                          data-testid={`button-template-menu-${t.id}`}
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-xl">
                        <DropdownMenuItem onClick={() => setEditingTemplate(t)} data-testid={`menu-edit-template-${t.id}`}>
                          <Pencil className="h-3.5 w-3.5 mr-2" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setDeletingTemplate(t)}
                          className="text-destructive focus:text-destructive"
                          data-testid={`menu-delete-template-${t.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-2" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 flex-1" data-testid={`text-user-template-desc-${t.id}`}>
                    {t.description}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="secondary" className="text-xs px-1.5 py-0">
                        {CATEGORY_LABELS[t.category] || t.category}
                      </Badge>
                      {(t.usageCount ?? 0) > 0 && (
                        <span className="text-xs text-muted-foreground" data-testid={`text-user-usage-${t.id}`}>
                          {t.usageCount} uses
                        </span>
                      )}
                    </div>
                    <Button
                      size="sm"
                      className="h-7 text-xs rounded-lg"
                      onClick={() => handleUseUser(t)}
                      disabled={useUserMut.isPending}
                      data-testid={`button-use-template-${t.id}`}
                    >
                      Use Template
                      <ArrowRight className="h-3 w-3 ml-1" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {editingTemplate && (
        <SaveAsTemplateDialog
          open={!!editingTemplate}
          onOpenChange={(o) => !o && setEditingTemplate(null)}
          projectId={editingTemplate.sourceProjectId ?? ""}
          projectName={editingTemplate.name}
          existingTemplate={{
            id: editingTemplate.id,
            name: editingTemplate.name,
            description: editingTemplate.description,
            category: editingTemplate.category,
            coverImage: editingTemplate.coverImage,
          }}
        />
      )}

      <AlertDialog open={!!deletingTemplate} onOpenChange={(o) => !o && setDeletingTemplate(null)}>
        <AlertDialogContent className="rounded-xl" data-testid="dialog-delete-template">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this template?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deletingTemplate?.name}" will be permanently removed from your gallery. Projects already created from it are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-delete-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingTemplate && deleteMut.mutate(deletingTemplate.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-delete-confirm"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
