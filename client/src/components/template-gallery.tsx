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
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

interface ProvenStarter {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  provenance: string;
  storage: string;
  compatibility: string;
  dependencies: Record<string, string>;
  evidence: string;
  screens: string[];
  fields: string[];
  statuses: string[];
  components: string[];
  releaseSha256: string;
}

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
  | { kind: "user"; data: ProjectTemplate }
  | { kind: "proven"; data: ProvenStarter };

export function TemplateGallery({ onSelectTemplate, onSelectProject }: TemplateGalleryProps) {
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("most-used");
  const [editingTemplate, setEditingTemplate] = useState<ProjectTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<ProjectTemplate | null>(null);
  const [previewStarter, setPreviewStarter] = useState<ProvenStarter | null>(null);
  const { toast } = useToast();

  const builtInQ = useQuery<PromptTemplate[]>({ queryKey: ["/api/templates"] });
  const userQ = useQuery<ProjectTemplate[]>({ queryKey: ["/api/project-templates"] });
  const provenQ = useQuery<ProvenStarter[]>({ queryKey: ["/api/proven-starters"] });
  const useProvenMut = useMutation({
    mutationFn: async (starter: ProvenStarter) => {
      const res = await apiRequest("POST", `/api/proven-starters/${starter.id}/use`, { name: starter.name });
      return res.json() as Promise<Project>;
    },
    onSuccess: project => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Starter ready", description: "Records are stored in this browser, not synced between devices." });
      setPreviewStarter(null);
      if (onSelectProject) onSelectProject(project.id);
    },
    onError: (error: Error) => toast({ title: "Could not create starter", description: error.message, variant: "destructive" }),
  });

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
      const copiedStarter = project.generatedFiles?.some(file => file.path === "localforge-starter.json");
      toast({ title: "Project created", description: copiedStarter
        ? `"${project.name}" starts with an empty independent browser-local store. The original records remain unchanged.`
        : `"${project.name}" was created from the template.` });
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
    const proven: UnifiedTemplate[] = (provenQ.data ?? []).map(t => ({ kind: "proven" as const, data: t }));
    return [...proven, ...user, ...built];
  }, [builtInQ.data, userQ.data, provenQ.data]);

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
      if (sortMode === "most-used") return (b.kind === "proven" ? 0 : b.data.usageCount ?? 0) - (a.kind === "proven" ? 0 : a.data.usageCount ?? 0);
      // newest
      const aTime = a.kind === "user" ? a.data.createdAt : 0;
      const bTime = b.kind === "user" ? b.data.createdAt : 0;
      return bTime - aTime;
    });
    return list;
  }, [unified, activeCategory, search, sortMode]);

  const isLoading = builtInQ.isLoading || userQ.isLoading || provenQ.isLoading;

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

  if (provenQ.isError) return <p role="alert" className="text-sm text-destructive">
    Could not load tested starters. {provenQ.error instanceof Error ? provenQ.error.message : "Try refreshing the gallery."}
  </p>;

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
            if (entry.kind === "proven") {
              const t = entry.data;
              return <Card key={`proven-${t.id}`} className="flex flex-col gap-3 p-4" data-testid={`card-starter-${t.id}`}>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary">First-party starter</Badge>
                  <span className="text-xs text-muted-foreground">v{t.version}</span>
                </div>
                <h3 className="font-medium text-sm">{t.name}</h3>
                <p className="text-xs text-muted-foreground flex-1">{t.description}</p>
                <p className="text-xs text-muted-foreground">Saved in this browser • No login or sharing</p>
                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="outline" onClick={() => setPreviewStarter(t)} data-testid={`button-preview-starter-${t.id}`}>Preview details</Button>
                  <Button size="sm" disabled={useProvenMut.isPending} onClick={() => useProvenMut.mutate(t)} data-testid={`button-use-starter-${t.id}`}>Use starter</Button>
                </div>
              </Card>;
            }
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

      <Dialog open={!!previewStarter} onOpenChange={open => !open && setPreviewStarter(null)}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{previewStarter?.name} — v{previewStarter?.version}</DialogTitle>
            <DialogDescription>Read-only starter preview. Create a project to use the working app.</DialogDescription>
          </DialogHeader>
          {previewStarter && <div className="space-y-3 text-sm">
            <div className="rounded-xl border p-4 space-y-3" aria-label="Starter layout preview">
              <nav className="flex flex-wrap gap-2" aria-label="Starter sections">
                {previewStarter.screens.map(screen => <Badge key={screen} variant="outline">{screen}</Badge>)}
              </nav>
              <div className="rounded-lg border p-3 space-y-2">
                <strong>{previewStarter.fields[0]}</strong>
                <div className="flex gap-2 text-muted-foreground">
                  <span className="rounded border px-2 py-1">Search</span>
                  <span className="rounded border px-2 py-1">Filter by status</span>
                </div>
                <div className="border-t pt-2 text-muted-foreground">Empty table • Add / Edit / Delete • Status feedback</div>
              </div>
            </div>
            <p><strong>Supported states:</strong> {previewStarter.statuses.join(", ")}, empty, loading, error and success.</p>
            <p><strong>Origin:</strong> {previewStarter.provenance}. These are first-party source packages; user templates are not automatically vetted.</p>
            <p><strong>Release fingerprint:</strong> <code className="break-all">{previewStarter.releaseSha256}</code></p>
            <p><strong>Storage:</strong> Browser localStorage on this site's origin. Clearing site data deletes records; exported copies and other preview origins do not sync.</p>
            <p><strong>Compatibility:</strong> {previewStarter.compatibility}</p>
            <p><strong>Verification:</strong> {previewStarter.evidence}</p>
            <p><strong>Pinned dependencies:</strong> {Object.entries(previewStarter.dependencies).map(([name, version]) => `${name} ${version}`).join(", ")}</p>
            <Button disabled={useProvenMut.isPending} onClick={() => useProvenMut.mutate(previewStarter)}>Use this starter</Button>
          </div>}
        </DialogContent>
      </Dialog>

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
