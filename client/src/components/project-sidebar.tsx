import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarGroup,
  SidebarGroupContent,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { Plus, Hammer, Activity } from "lucide-react";
import { ProjectList } from "@/components/sidebar/project-list";
import { SidebarFooterActions } from "@/components/sidebar/sidebar-footer-actions";
import type { Project, LLMSettings } from "@shared/schema";

type ProjectListItem = Pick<Project, "id" | "name"> & Record<string, any>;

interface ProjectSidebarProps {
  projects: ProjectListItem[];
  activeProjectId: string | null;
  settings: LLMSettings;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onDeleteProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onUpdateSettings: (settings: LLMSettings) => void;
  onOpenDatabase?: () => void;
  onOpenAnalytics?: () => void;
}

export function ProjectSidebar({
  projects,
  activeProjectId,
  settings,
  onSelectProject,
  onNewProject,
  onDeleteProject,
  onRenameProject,
  onUpdateSettings,
  onOpenDatabase,
  onOpenAnalytics,
}: ProjectSidebarProps) {
  const { data: generationStatuses } = useQuery<{
    activeCount: number;
    statuses: Array<{ projectId: string; status: string; phase: string | null }>;
  }>({
    queryKey: ["/api/projects/status/generations"],
    refetchInterval: 3000,
  });

  const activeGenerationSet = new Set(
    generationStatuses?.statuses
      .filter(s => s.status === "generating")
      .map(s => s.projectId) ?? []
  );

  return (
    <Sidebar className="border-r">
      <SidebarHeader className="p-4 pt-12 electron-drag-region">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center flex-shrink-0">
            <Hammer className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-base">LocalForge</span>
          {(generationStatuses?.activeCount ?? 0) > 0 && (
            <Badge variant="secondary" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20 border text-xs gap-0.5 ml-auto" data-testid="badge-sidebar-active-count">
              <Activity className="h-2.5 w-2.5 animate-pulse" />
              {generationStatuses?.activeCount}
            </Badge>
          )}
        </div>
        <Button
          variant="ghost"
          onClick={onNewProject}
          data-testid="button-new-project"
          className="w-full justify-center h-9 border border-dashed border-muted-foreground/30 hover:border-muted-foreground/50 electron-no-drag"
        >
          <Plus className="h-4 w-4 mr-2" />
          <span className="text-sm">New Project</span>
        </Button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <ProjectList
              projects={projects}
              activeProjectId={activeProjectId}
              activeGenerationSet={activeGenerationSet}
              onSelectProject={onSelectProject}
              onDeleteProject={onDeleteProject}
              onRenameProject={onRenameProject}
            />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3 border-t space-y-2">
        <SidebarFooterActions
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onOpenDatabase={onOpenDatabase}
          onOpenAnalytics={onOpenAnalytics}
        />
      </SidebarFooter>
    </Sidebar>
  );
}
