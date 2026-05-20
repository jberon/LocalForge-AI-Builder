import { useState } from "react";
import { useLocation } from "wouter";
import {
  Settings,
  ArrowRight,
  Paperclip,
  Plus,
  FileCode,
  Clock,
  MessageSquare,
  BookOpen,
  Briefcase,
  Sparkles,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { ConnectionPill } from "@/components/connection-pill";
import { useWorkspace } from "@/contexts/workspace-context";
import { playClick } from "@/lib/sound";
import { AgentControlCenter } from "@/components/agent-control-center";
import { ProjectCompare } from "@/components/project-compare";
import type { Project } from "@shared/schema";

type ProjectListItem = Pick<Project, "id" | "name" | "updatedAt"> & { messageCount?: number } & Record<string, any>;

interface MobileHomeScreenProps {
  projects: ProjectListItem[];
  onCreateProject: () => void;
  onSelectProject: (id: string) => void;
  onGenerate: (prompt: string, mode: "app" | "design") => void;
  isGenerating: boolean;
  isConnected: boolean;
  testModeActive: boolean;
  testModeConnected: boolean;
}

export function MobileHomeScreen({
  projects,
  onCreateProject,
  onSelectProject,
  onGenerate,
  isGenerating,
  isConnected,
  testModeActive,
  testModeConnected,
}: MobileHomeScreenProps) {
  const [, navigate] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [mobileShowAllProjects, setMobileShowAllProjects] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const composerRevealed = composerFocused || prompt.trim().length > 0;
  const [compareProjects, setCompareProjects] = useState<{ idA: string; idB: string } | null>(null);

  const handleSubmit = () => {
    if (prompt.trim() && !isGenerating && isConnected) {
      playClick();
      onGenerate(prompt.trim(), "app");
      setPrompt("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const recentProjects = projects
    .filter(p => p.messages && p.messages.length > 0 || p.generatedCode || (p.generatedFiles && p.generatedFiles.length > 0))
    .slice(0, 6);

  const formatTimeAgo = (timestamp: number) => {
    const diff = Date.now() - timestamp;
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  if (compareProjects) {
    return (
      <div className="flex flex-col h-[100dvh] w-full bg-background" data-testid="mobile-compare-view">
        <div className="flex items-center justify-between px-4 h-12 border-b border-border/40 bg-muted/30 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setCompareProjects(null)} data-testid="button-back-from-compare">
            <ArrowRight className="h-4 w-4 rotate-180 mr-1" />
            Back
          </Button>
          <ThemeToggle />
        </div>
        <div className="flex-1 overflow-y-auto">
          <ProjectCompare
            projectIdA={compareProjects.idA}
            projectIdB={compareProjects.idB}
            onClose={() => setCompareProjects(null)}
            allProjects={projects.map(p => ({ id: p.id, name: p.name }))}
          />
        </div>
      </div>
    );
  }

  if (mobileShowAllProjects) {
    return (
      <div className="flex flex-col h-[100dvh] w-full bg-background" data-testid="mobile-projects-overview">
        <div className="flex items-center justify-between px-4 h-12 border-b border-border/40 bg-muted/30 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => setMobileShowAllProjects(false)} data-testid="button-back-from-projects">
            <ArrowRight className="h-4 w-4 rotate-180 mr-1" />
            Back
          </Button>
          <ThemeToggle />
        </div>
        <div className="flex-1 overflow-y-auto">
          <AgentControlCenter
            onSelectProject={onSelectProject}
            onCreateProject={onCreateProject}
            onCompareProjects={(idA, idB) => setCompareProjects({ idA, idB })}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-background" data-testid="mobile-home-screen">
      <div className="flex items-center justify-between px-4 h-12 border-b border-border/40 bg-muted/30 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center" data-testid="img-logo-mobile">
            <span className="text-white font-bold text-xs">L</span>
          </div>
          <span className="font-semibold text-sm text-foreground">LocalForge</span>
        </div>
        <div className="flex items-center gap-1.5">
          <MobileConnectionPill />
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/settings")}
            data-testid="button-mobile-settings"
            tabIndex={composerRevealed ? 0 : -1}
            aria-hidden={composerRevealed ? undefined : true}
            className={`transition-opacity duration-300 ease-out ${composerRevealed ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          >
            <Settings className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="flex flex-col items-center px-4 pt-10 pb-6">
          <h1 className="text-hero text-foreground text-center mb-2" data-testid="text-greeting-mobile">
            {projects.length === 0 ? "Welcome to LocalForge" : "What do you want to make?"}
          </h1>
          {projects.length === 0 && (
            <p className="text-subline text-center mb-4" data-testid="text-welcome-subtitle-mobile">
              Describe an app. We'll build it locally.
            </p>
          )}
          {projects.length > 0 && <div className="mb-4" />}

          <div className="w-full space-y-3">
            <div className="relative bg-background border rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                placeholder="Describe your idea..."
                className="w-full min-h-[100px] max-h-[160px] p-4 pb-14 bg-transparent border-0 resize-none focus:outline-none text-sm placeholder:text-muted-foreground/60"
                disabled={isGenerating || !isConnected}
                data-testid="textarea-home-prompt"
              />

              <div
                className={`absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 transition-opacity duration-300 ease-out ${
                  composerRevealed ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
                aria-hidden={composerRevealed ? undefined : true}
              >
                <div className="flex items-center gap-1 flex-wrap">
                  <Button variant="ghost" size="icon" data-testid="button-attach-mobile" tabIndex={composerRevealed ? 0 : -1}>
                    <Paperclip className="h-4 w-4" />
                  </Button>
                </div>

                <Button
                  onClick={handleSubmit}
                  disabled={!prompt.trim() || isGenerating || !isConnected}
                  size="icon"
                  className="rounded-full"
                  data-testid="button-start-generation"
                  tabIndex={composerRevealed ? 0 : -1}
                >
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {recentProjects.length > 0 && (
          <div className="px-4 pb-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-foreground" data-testid="text-recent-apps-mobile">Recent Apps</h2>
              <Button 
                variant="ghost" 
                size="sm" 
                className="gap-1 text-xs text-muted-foreground"
                onClick={() => setMobileShowAllProjects(true)}
                data-testid="button-view-all-mobile"
              >
                View All
                <ArrowRight className="h-3 w-3" />
              </Button>
            </div>
            <div className="space-y-2">
              {recentProjects.map((project) => (
                <Card
                  key={project.id}
                  className="overflow-visible cursor-pointer active-elevate-2 transition-all"
                  onClick={() => onSelectProject(project.id)}
                  data-testid={`card-project-${project.id}`}
                >
                  <div className="flex items-center gap-3 p-3">
                    <div className="w-10 h-10 rounded-md bg-gradient-to-br from-muted/80 to-muted flex items-center justify-center shrink-0">
                      <FileCode className="h-5 w-5 text-muted-foreground/40" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-medium text-foreground truncate" data-testid={`text-project-name-${project.id}`}>
                        {project.name}
                      </h3>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                        {(project.messageCount ?? 0) > 0 && (
                          <span className="flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" />
                            {project.messageCount}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatTimeAgo(project.updatedAt)}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {recentProjects.length > 0 && (
          <div className="px-4 pb-6">
            <h2 className="text-base font-semibold text-foreground mb-3" data-testid="text-quick-access-mobile">Quick Access</h2>
            <div className="grid grid-cols-2 gap-3">
              <Card
                className="overflow-visible cursor-pointer active-elevate-2 transition-all"
                onClick={() => {
                  const firstProject = recentProjects[0];
                  if (firstProject) navigate(`/knowledge-base/${firstProject.id}`);
                }}
                data-testid="card-quick-knowledge-base"
              >
                <div className="flex flex-col items-center gap-2 p-4 text-center">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <BookOpen className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">Research</h3>
                    <p className="text-xs text-muted-foreground">Knowledge Base</p>
                  </div>
                </div>
              </Card>
              <Card
                className="overflow-visible cursor-pointer active-elevate-2 transition-all"
                onClick={() => {
                  const firstProject = recentProjects[0];
                  if (firstProject) navigate(`/business-hub/${firstProject.id}`);
                }}
                data-testid="card-quick-business-hub"
              >
                <div className="flex flex-col items-center gap-2 p-4 text-center">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Briefcase className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">Strategy</h3>
                    <p className="text-xs text-muted-foreground">Business Hub</p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        )}

        {recentProjects.length === 0 && projects.length === 0 && (
          <div className="px-4 pb-6">
            <EmptyState
              icon={Sparkles}
              title="A fresh canvas."
              description="Type an idea above. Your projects will appear here."
              size="sm"
              testId="text-no-projects-mobile"
            />
          </div>
        )}

        <div className="px-4 pb-8">
          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={onCreateProject}
            data-testid="button-new-project-mobile"
          >
            <Plus className="h-4 w-4" />
            New Blank Project
          </Button>
        </div>
      </div>
    </div>
  );
}

function MobileConnectionPill() {
  const w = useWorkspace();
  return (
    <ConnectionPill
      state={w.connectionState}
      provider={w.activeProvider}
      testModeActive={w.testModeActive}
      testModeConnected={w.testModeConnected}
      loadedModel={w.loadedModel}
      endpoint={w.settings?.endpoint ?? null}
      tokensPerSecond={w.telemetry?.lastTokensPerSecond ?? null}
      size="sm"
    />
  );
}
