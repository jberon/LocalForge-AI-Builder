import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeployButton } from "@/components/deploy-button";
import { DeployStatusBadge } from "@/components/publishing/deploy-status-badge";
import { ChevronDown, FlaskConical, Plus, GraduationCap, ShieldCheck, Cloud, ShieldOff, HelpCircle, Settings, Download, GitFork, History, Share2, MoreHorizontal, BookOpen, Shield, ShieldAlert, Bookmark } from "lucide-react";
import { ProjectForkDialog } from "@/components/project-fork-dialog";
import { SaveAsTemplateDialog } from "@/components/save-as-template-dialog";
import { ShareDialog } from "@/components/share-dialog";
import { Link, useLocation } from "wouter";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { BuildWithAgentButton } from "@/components/agents/build-with-agent-button";
import { useExperienceLevel, type ExperienceLevel } from "@/contexts/experience-level-context";
import { useToast } from "@/hooks/use-toast";
import { useWorkspace } from "@/contexts/workspace-context";
import { useQuery } from "@tanstack/react-query";
import type { SecurityFinding } from "@shared/schema";

const LEVEL_LABELS: Record<ExperienceLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export function HomeHeader() {
  const w = useWorkspace();
  const { activeProject, activeProjectId, projects, testModeActive, testModeConnected, llmConnected, isGenerating, isPlanning, isBuilding, isMobile } = w;
  const onCreateProject = () => w.createProject();
  const onSelectProject = (id: string) => w.setActiveProjectId(id);
  const onOpenShortcuts = () => w.shortcutsDialog.setOpen(true);

  const [, navigate] = useLocation();
  const { level, setLevel } = useExperienceLevel();
  const { toast } = useToast();
  const [showFork, setShowFork] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);

  const hasFiles = activeProject?.generatedFiles && activeProject.generatedFiles.length > 0;

  const securityQuery = useQuery<{ findings: SecurityFinding[]; securityScore: number }>({
    queryKey: ["/api/projects", activeProjectId, "security", "findings"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${activeProjectId}/security/findings`);
      if (!res.ok) return { findings: [], securityScore: 100 };
      return res.json();
    },
    enabled: !!activeProjectId,
    staleTime: 30000,
  });
  const activeSecurityIssues = (securityQuery.data?.findings || []).filter(f => !f.dismissed);
  const securityScore = securityQuery.data?.securityScore ?? null;
  const criticalHighCount = activeSecurityIssues.filter(f => f.severity === "critical" || f.severity === "high").length;

  const handleDownload = () => {
    if (!activeProject) return;
    toast({ title: "Downloading project...", description: `Preparing ${activeProject.name}.zip` });
    const link = document.createElement("a");
    link.href = `/api/projects/${activeProject.id}/download`;
    link.download = `${activeProject.name}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <header className={`flex items-center justify-between border-b border-border/40 bg-background/80 backdrop-blur-xl shrink-0 h-12 min-h-[48px] ${isMobile ? "gap-1 px-2" : "gap-3 px-4"}`} data-testid="header-bar">
      <div className="flex flex-1 items-center gap-1 sm:gap-3 min-w-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={`flex items-center gap-2 min-w-0 max-w-[40vw] sm:max-w-none hover-elevate rounded-lg ${isMobile ? 'px-2 py-2 min-h-[36px]' : 'px-2.5 py-1.5'} transition-colors duration-200`} title={activeProject?.name || "New Project"} data-testid="button-project-selector">
              <span className="text-page-title text-foreground truncate" data-testid="text-chat-project-name">
                {activeProject?.name || "New Project"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onClick={() => onCreateProject()} data-testid="menu-new-project">
              <Plus className="h-4 w-4 mr-2" />
              New Project
            </DropdownMenuItem>
            {projects.length > 0 && <DropdownMenuSeparator />}
            {projects.map((project) => (
              <DropdownMenuItem
                key={project.id}
                onClick={() => onSelectProject(project.id)}
                className={project.id === activeProjectId ? "bg-accent" : ""}
                data-testid={`menu-project-${project.id}`}
              >
                 <span className="truncate" title={project.name}>{project.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {activeProjectId && (
          <DeployStatusBadge projectId={activeProjectId} />
        )}
        {activeProjectId && securityScore !== null && !isMobile && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => w.panels.setPanel("showSecurityPanel", true)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-muted/50 transition-colors duration-200"
                data-testid="badge-security-score"
              >
                {securityScore >= 80 ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                ) : criticalHighCount > 0 ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-red-500" />
                ) : (
                  <Shield className="h-3.5 w-3.5 text-amber-500" />
                )}
                <span className={`text-xs font-medium ${securityScore >= 80 ? "text-emerald-500" : securityScore >= 50 ? "text-amber-500" : "text-red-500"}`} data-testid="text-security-score-header">
                  {securityScore}
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent>
              Security score: {securityScore}/100{activeSecurityIssues.length > 0 ? ` (${activeSecurityIssues.length} issue${activeSecurityIssues.length !== 1 ? "s" : ""})` : ""}
            </TooltipContent>
          </Tooltip>
        )}
      </div>

       <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {activeProject && (
          <BuildWithAgentButton
            projectId={activeProject.id}
            projectName={activeProject.name}
            variant="ghost"
             size={isMobile ? "icon" : "sm"}
             className={isMobile ? "h-8 w-8" : undefined}
          />
        )}

        {!isMobile && <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/settings">
              <Button
                variant="ghost"
                size="icon"
                data-testid="button-header-settings"
                className="h-8 w-8 transition-colors duration-200"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent data-testid="tooltip-header-settings">
            Settings
          </TooltipContent>
        </Tooltip>}

        {activeProject && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More project options" className="h-8 w-8 transition-colors duration-200" data-testid="button-header-more">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {isMobile && (
                <>
                  <DropdownMenuItem onClick={() => navigate("/settings")} data-testid="menu-mobile-settings">
                    <Settings className="h-4 w-4 mr-2" />
                    Settings
                  </DropdownMenuItem>
                  {securityScore !== null && (
                    <DropdownMenuItem onClick={() => w.panels.setPanel("showSecurityPanel", true)} data-testid="menu-mobile-security-score">
                      <ShieldCheck className="h-4 w-4 mr-2" />
                      Security score: {securityScore}/100
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Experience Level</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => setLevel("beginner")}
                className={level === "beginner" ? "bg-accent" : ""}
                data-testid="menu-level-beginner"
              >
                <GraduationCap className="h-4 w-4 mr-2" />
                Beginner
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setLevel("intermediate")}
                className={level === "intermediate" ? "bg-accent" : ""}
                data-testid="menu-level-intermediate"
              >
                <GraduationCap className="h-4 w-4 mr-2" />
                Intermediate
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setLevel("advanced")}
                className={level === "advanced" ? "bg-accent" : ""}
                data-testid="menu-level-advanced"
              >
                <GraduationCap className="h-4 w-4 mr-2" />
                Advanced
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {testModeActive && (
                <DropdownMenuItem disabled data-testid="menu-test-mode-status">
                  <FlaskConical className="h-4 w-4 mr-2" />
                  {testModeConnected ? "Test Mode Active" : "Test Mode (Disconnected)"}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem disabled data-testid="menu-connection-status">
                {testModeActive && testModeConnected ? (
                  <><Cloud className="h-4 w-4 mr-2" />Cloud Provider</>
                ) : llmConnected ? (
                  <><ShieldCheck className="h-4 w-4 mr-2" />Running Locally</>
                ) : (
                  <><ShieldOff className="h-4 w-4 mr-2" />Not Connected</>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenShortcuts} data-testid="menu-keyboard-shortcuts">
                <HelpCircle className="h-4 w-4 mr-2" />
                Keyboard Shortcuts
              </DropdownMenuItem>
              {activeProject && (
                <DropdownMenuItem
                  onClick={() => navigate(`/knowledge-base/${activeProject.id}`)}
                  data-testid="menu-knowledge-base"
                >
                  <BookOpen className="h-4 w-4 mr-2" />
                  Knowledge Base
                </DropdownMenuItem>
              )}
              {hasFiles && (
                <DropdownMenuItem onClick={handleDownload} data-testid="menu-download-project">
                  <Download className="h-4 w-4 mr-2" />
                  Download Project
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setShowShare(true)} data-testid="menu-share-project">
                <Share2 className="h-4 w-4 mr-2" />
                Share
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowFork(true)} data-testid="menu-fork-project">
                <GitFork className="h-4 w-4 mr-2" />
                Fork Project
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowSaveTemplate(true)} data-testid="menu-save-template">
                <Bookmark className="h-4 w-4 mr-2" />
                Save as Template
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => w.panels.setPanel('showVersionHistory', true)} data-testid="menu-version-history">
                <History className="h-4 w-4 mr-2" />
                Version History
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {activeProject && (
          <DeployButton
            projectId={parseInt(activeProject.id) || 0}
            projectName={activeProject.name}
            hasBackend={true}
            hasDatabase={false}
            disabled={isGenerating || isPlanning || isBuilding}
            prominent={isMobile}
          />
        )}
      </div>

      {activeProject && (
        <ProjectForkDialog
          open={showFork}
          onOpenChange={setShowFork}
          projectId={activeProject.id}
          projectName={activeProject.name}
          onForked={(id) => onSelectProject(id)}
        />
      )}
      {activeProject && (
        <SaveAsTemplateDialog
          open={showSaveTemplate}
          onOpenChange={setShowSaveTemplate}
          projectId={activeProject.id}
          projectName={activeProject.name}
        />
      )}
      {activeProject && (
        <ShareDialog
          open={showShare}
          onOpenChange={setShowShare}
          projectId={activeProject.id}
          projectName={activeProject.name}
        />
      )}
    </header>
  );
}
