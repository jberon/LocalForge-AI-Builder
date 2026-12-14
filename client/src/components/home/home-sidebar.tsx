import {
  Home,
  FolderOpen,
  BarChart3,
  Settings,
  Search,
  Plus,
  BookOpen,
  GitBranch,
  Bot,
  Layout,
  Sparkles,
  Zap,
  Briefcase,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { PanelLeftClose } from "lucide-react";
import { useExperienceLevel } from "@/contexts/experience-level-context";
import { usePublicDemo } from "@/hooks/use-public-demo";

interface HomeSidebarProps {
  activeNav: string;
  onNavClick: (label: string) => void;
  onCreateProject: () => void;
  onImportCode?: () => void;
  onTemplateSelect?: () => void;
  autopilotActive?: boolean;
}

export function HomeSidebar({
  activeNav,
  onNavClick,
  onCreateProject,
  onImportCode,
  onTemplateSelect,
  autopilotActive = false,
}: HomeSidebarProps) {
  const { isFeatureVisible } = useExperienceLevel();
  const { isBlocked } = usePublicDemo();
  return (
    <Sidebar collapsible="icon" data-testid="nav-sidebar">
      <SidebarHeader className="p-3">
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center flex-shrink-0" data-testid="img-logo">
              <span className="text-white font-bold text-xs">L</span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="group-data-[collapsible=icon]:hidden" data-testid="button-nav-search">
              <Search className="h-4 w-4" />
            </Button>
            <SidebarTrigger
              className="h-8 w-8"
              data-testid="button-sidebar-toggle"
              aria-label="Toggle sidebar"
            >
              <PanelLeftClose className="h-4 w-4 group-data-[collapsible=icon]:hidden" />
            </SidebarTrigger>
          </div>
        </div>
        <div className="mt-2 group-data-[collapsible=icon]:hidden">
          <Button
            variant="default"
            size="sm"
            className="w-full justify-start gap-2"
            onClick={onCreateProject}
            data-testid="button-create-app"
          >
            <Plus className="h-4 w-4" />
            Create App
          </Button>
          <div className="mt-2 space-y-0.5">
            <SidebarMenuButton
              className="text-xs text-muted-foreground"
              onClick={onImportCode}
              data-testid="button-import"
            >
              <Download className="h-4 w-4" />
              Import code or design
            </SidebarMenuButton>
            <SidebarMenuButton
              className="text-xs text-muted-foreground"
              onClick={onTemplateSelect}
              data-testid="button-template-select"
            >
              <Layout className="h-4 w-4" />
              Start from template
            </SidebarMenuButton>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "Home"}
                  onClick={() => onNavClick("Home")}
                  data-testid="nav-home"
                >
                  <Home className="h-4 w-4" />
                  <span>Home</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "Projects"}
                  onClick={() => onNavClick("Projects")}
                  data-testid="nav-projects"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Projects</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "Templates"}
                  onClick={() => onNavClick("Templates")}
                  data-testid="nav-templates"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Templates</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "Autopilot"}
                  onClick={() => onNavClick("Autopilot")}
                  data-testid="nav-autopilot"
                >
                  <Zap className="h-4 w-4" />
                  <span>Autopilot</span>
                  {autopilotActive && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-emerald-500 animate-pulse" data-testid="indicator-autopilot-active" />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "BusinessHub"}
                  onClick={() => onNavClick("BusinessHub")}
                  data-testid="nav-business-hub"
                >
                  <Briefcase className="h-4 w-4" />
                  <span>Business Hub</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "KnowledgeBase"}
                  onClick={() => onNavClick("KnowledgeBase")}
                  data-testid="nav-knowledge-base"
                >
                  <Search className="h-4 w-4" />
                  <span>Research</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {isFeatureVisible("nav-agents") && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    onClick={() => onNavClick("Agents")}
                    data-testid="nav-agents"
                  >
                    <Bot className="h-4 w-4" />
                    <span>Agents</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {isFeatureVisible("nav-analytics") && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={activeNav === "Analytics"}
                    onClick={() => onNavClick("Analytics")}
                    data-testid="nav-analytics"
                  >
                    <BarChart3 className="h-4 w-4" />
                    <span>Analytics</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Configuration</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeNav === "Settings"}
                  onClick={() => onNavClick("Settings")}
                  data-testid="nav-settings"
                >
                  <Settings className="h-4 w-4" />
                  <span>Settings</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {!isBlocked("git") && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={activeNav === "GitPublishing"}
                    onClick={() => onNavClick("GitPublishing")}
                    data-testid="nav-git-publishing"
                  >
                    <GitBranch className="h-4 w-4" />
                    <span>Git Publishing</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={activeNav === "Documentation"}
              onClick={() => onNavClick("Documentation")}
              data-testid="nav-learn"
            >
              <BookOpen className="h-4 w-4" />
              <span>Documentation</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
