import { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import {
  ArrowRight,
  Paperclip,
  Zap,
  Sparkles,
  Layers,
  Globe,
  Settings,
  Palette,
  SlidersHorizontal,
  Box,
  Clock,
  ListPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AutonomySlider } from "@/components/autonomy-slider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { usePromptQueueSafe, type BuildModeOverride } from "@/contexts/prompt-queue-context";

type BuildMode = "quick-fix" | "build" | "deep-build";

function estimateComplexityLocal(text: string): BuildMode {
  if (!text.trim()) return "build";
  const words = text.trim().split(/\s+/).length;
  const lower = text.toLowerCase();
  const quickKeywords = ["fix", "bug", "typo", "change color", "rename", "tweak", "adjust", "update text", "padding", "margin", "font", "align"];
  const deepKeywords = ["full app", "entire", "complete", "multiple pages", "dashboard with", "build me a", "create a full", "e-commerce", "social media", "complex", "advanced", "multi-step", "authentication and", "with database"];
  const hasQuickMatch = quickKeywords.some(k => lower.includes(k));
  const hasDeepMatch = deepKeywords.some(k => lower.includes(k));
  if (hasQuickMatch && words <= 15 && !hasDeepMatch) return "quick-fix";
  if (hasDeepMatch || words > 60) return "deep-build";
  return "build";
}

function useServerSuggestedMode(prompt: string): BuildMode | null {
  const [serverMode, setServerMode] = useState<BuildMode | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!prompt.trim() || prompt.trim().split(/\s+/).length < 3) {
      setServerMode(null);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/optimization/build-mode/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: prompt.trim() }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.suggestedMode) setServerMode(data.suggestedMode);
        }
      } catch (err) {
        console.warn("[prompt-composer] Build mode detection failed (non-blocking)", err);
      }
    }, 500);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [prompt]);

  return serverMode;
}

const BUILD_MODES: Array<{
  value: BuildMode;
  label: string;
  shortLabel: string;
  description: string;
  estimatedTime: string;
  icon: typeof Zap;
}> = [
  {
    value: "quick-fix",
    label: "Quick Fix",
    shortLabel: "Quick",
    description: "Scoped changes, bug fixes, style tweaks",
    estimatedTime: "10-60s",
    icon: Zap,
  },
  {
    value: "build",
    label: "Build",
    shortLabel: "Build",
    description: "Full generation with smart routing and quality pipeline",
    estimatedTime: "1-10min",
    icon: Sparkles,
  },
  {
    value: "deep-build",
    label: "Deep Build",
    shortLabel: "Deep",
    description: "Multi-feature builds with decomposition and iterative refinement",
    estimatedTime: "10-30min",
    icon: Layers,
  },
];

interface PromptComposerProps {
  prompt: string;
  setPrompt: (prompt: string) => void;
  mode: "app" | "design";
  setMode: (mode: "app" | "design") => void;
  onSubmit: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  isGenerating: boolean;
  isConnected: boolean;
  selectedDesignPresetId: string | undefined;
  onOpenDesignPicker: () => void;
  onOpenImportUrl: () => void;
}

export function PromptComposer({
  prompt,
  setPrompt,
  mode,
  setMode,
  onSubmit,
  onKeyDown,
  isGenerating,
  isConnected,
  selectedDesignPresetId,
  onOpenDesignPicker,
  onOpenImportUrl,
}: PromptComposerProps) {
  const [, navigate] = useLocation();
  const promptQueue = usePromptQueueSafe();
  const [buildMode, setBuildMode] = useState<BuildMode>(() => {
    const stored = localStorage.getItem("localforge-build-mode");
    if (stored === "fast") return "quick-fix";
    if (stored === "full") return "build";
    if (stored === "quick-fix" || stored === "build" || stored === "deep-build") return stored;
    return "build";
  });

  useEffect(() => {
    localStorage.setItem("localforge-build-mode", buildMode);
  }, [buildMode]);

  const activeModeConfig = BUILD_MODES.find(m => m.value === buildMode)!;
  const ActiveIcon = activeModeConfig.icon;
  const localSuggestion = estimateComplexityLocal(prompt);
  const serverSuggestion = useServerSuggestedMode(prompt);
  const suggestedMode = serverSuggestion || localSuggestion;
  const [userOverrode, setUserOverrode] = useState(false);

  useEffect(() => {
    if (!userOverrode && prompt.trim()) {
      setBuildMode(suggestedMode);
    }
  }, [suggestedMode, userOverrode, prompt]);

  useEffect(() => {
    if (!prompt.trim()) {
      setUserOverrode(false);
    }
  }, [prompt]);

  const handleModeSelect = (mode: BuildMode) => {
    setBuildMode(mode);
    setUserOverrode(true);
  };

  const [isFocused, setIsFocused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const revealed = isFocused || isHovered || prompt.trim().length > 0;

  return (
    <div
      className="w-full max-w-[600px] space-y-3 group/composer"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsFocused(false);
      }}
    >
      <div
        className={`flex items-center justify-center gap-1 p-1 bg-muted/50 rounded-xl w-fit mx-auto transition-all duration-300 ease-out ${
          revealed
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 -translate-y-1 pointer-events-none"
        }`}
        aria-hidden={revealed ? undefined : true}
        data-testid="build-mode-selector"
      >
        {BUILD_MODES.map((m) => {
          const Icon = m.icon;
          const isActive = buildMode === m.value;
          const isSuggested = prompt.trim() && suggestedMode === m.value && !isActive;
          return (
            <Tooltip key={m.value}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => handleModeSelect(m.value)}
                  disabled={isGenerating}
                  aria-pressed={isActive}
                  tabIndex={revealed ? 0 : -1}
                  className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 ${
                    isActive
                      ? "bg-background text-foreground shadow-sm"
                      : isSuggested
                        ? "text-primary/70 ring-1 ring-primary/20 hover:bg-background/50"
                        : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                  }`}
                  data-testid={`build-mode-${m.value}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.shortLabel}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-[200px]">
                <p className="font-medium text-sm">{m.label}</p>
                <p className="text-xs text-muted-foreground">{m.description}</p>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {m.estimatedTime}
                </p>
                {isSuggested && (
                  <p className="text-xs text-primary mt-1 font-medium">Suggested for this prompt</p>
                )}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>

      <div className="relative bg-background border rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && isGenerating && promptQueue && prompt.trim()) {
              e.preventDefault();
              promptQueue.enqueue(prompt.trim(), buildMode as BuildModeOverride);
              setPrompt("");
              return;
            }
            onKeyDown(e);
          }}
          placeholder={isGenerating ? "Type to queue next prompt..." : "Describe your idea..."}
          className="w-full min-h-[120px] max-h-[200px] p-4 pb-14 bg-transparent border-0 resize-none focus:outline-none text-sm placeholder:text-muted-foreground/60"
          disabled={!isConnected}
          data-testid="textarea-home-prompt"
        />

        <div
          className={`absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 transition-opacity duration-300 ease-out ${
            revealed ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          aria-hidden={revealed ? undefined : true}
        >
          <div className="flex items-center gap-1 flex-wrap">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="icon"
                  data-testid="button-attach"
                >
                  <Paperclip className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Attach files</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onOpenDesignPicker}
                  className={selectedDesignPresetId ? "text-primary" : ""}
                  data-testid="button-design-picker"
                >
                  <Palette className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Design system</TooltipContent>
            </Tooltip>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="icon"
                  data-testid="dropdown-options"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuLabel className="text-xs text-muted-foreground">App Type</DropdownMenuLabel>
                <DropdownMenuItem data-testid="menu-item-app-web" className="gap-2">
                  <Globe className="h-3.5 w-3.5" />
                  <span>Web app</span>
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="menu-item-app-mobile" className="gap-2">
                  <Box className="h-3.5 w-3.5" />
                  <span>Mobile app</span>
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="menu-item-app-desktop" className="gap-2">
                  <Box className="h-3.5 w-3.5" />
                  <span>Desktop app</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                  onClick={onOpenImportUrl}
                  className="gap-2"
                  data-testid="button-import-url"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Import from URL</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {buildMode === "deep-build" && (
              <AutonomySlider compact data-testid="deep-build-autonomy" />
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={() => navigate("/settings")}
                  data-testid="button-prompt-settings"
                >
                  <Settings className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Settings</TooltipContent>
            </Tooltip>

            {promptQueue && promptQueue.pendingCount > 0 && (
              <Badge variant="secondary" className="text-xs px-1.5 py-0" data-testid="badge-composer-queue-count">
                {promptQueue.pendingCount} queued
              </Badge>
            )}
            <Button
              onClick={() => {
                if (isGenerating && promptQueue && prompt.trim()) {
                  promptQueue.enqueue(prompt.trim(), buildMode as BuildModeOverride);
                  setPrompt("");
                } else {
                  onSubmit();
                }
              }}
              disabled={!prompt.trim() || !isConnected}
              variant="default"
              size="sm"
              className="gap-1.5 ml-1 rounded-xl"
              data-testid="button-start-generation"
            >
              {isGenerating && prompt.trim() ? (
                <>
                  <ListPlus className="h-3.5 w-3.5" />
                  <span className="font-medium">Queue</span>
                </>
              ) : (
                <>
                  <ActiveIcon className="h-3.5 w-3.5" />
                  <span className="font-medium">{activeModeConfig.shortLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
