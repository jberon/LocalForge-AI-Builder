import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Cpu, HardDrive, Zap, Monitor, RefreshCw, Loader2, Check, Sparkles, Search, AlertTriangle, Gauge, Leaf, Rocket } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface MemoryPressure {
  level: "normal" | "warning" | "critical";
  usedPercent: number;
  freeMemoryGB: number;
  totalMemoryGB: number;
  recommendation: string | null;
}

interface HardwareData {
  detected: {
    totalMemoryGB: number;
    freeMemoryGB: number;
    cpuCores: number;
    platform: string;
    arch: string;
    isAppleSilicon: boolean;
    cpuModel: string;
    chip: {
      chip: string;
      gpuCores: number;
      neuralEngineCores: number;
      memoryBandwidthGBps: number;
      maxUnifiedMemoryGB: number;
    } | null;
  };
  config: {
    hardware: {
      cpuCores: number;
      performanceCores: number;
      efficiencyCores: number;
      gpuCores: number;
      neuralEngineCores: number;
      unifiedMemoryGB: number;
      memoryBandwidthGBps: number;
      chipName: string;
      architecture: string;
      tier?: string;
    };
    lmStudio: {
      gpuLayers: number;
      contextLength: number;
      batchSize: number;
      threads: number;
      flashAttention: boolean;
      gpuOffloadPercent: number;
    };
    memory: {
      maxModelSizeMB: number;
      llmPoolSizeMB: number;
      totalAvailableMB: number;
    };
  };
  recommended: {
    planner: {
      model: ModelInfo;
      temperature: number;
      contextLength: number;
    };
    builder: {
      model: ModelInfo;
      temperature: number;
      contextLength: number;
    };
    alternatives: ModelInfo[];
  };
  catalog: ModelInfo[];
}

interface ModelInfo {
  id: string;
  name: string;
  role: "planner" | "builder" | "both";
  parameterSize: string;
  quantization: string;
  memoryGB: number;
  strengths: string[];
  lmStudioSearchTerm: string;
}

interface ModelMatch {
  model: ModelInfo;
  loadedId: string;
  score?: number;
}

interface RecommendResult {
  loadedModels: string[];
  matches: {
    plannerMatch: { model: ModelInfo; loadedId: string } | null;
    builderMatch: { model: ModelInfo; loadedId: string } | null;
    allMatches: ModelMatch[];
  };
  hardwareSummary: {
    totalMemoryGB: number;
    chip: string | null;
  };
}

interface HardwareTabProps {
  endpoint: string;
  onApplyRecommended: (settings: {
    plannerModel: string;
    builderModel: string;
    plannerTemperature: number;
    builderTemperature: number;
  }) => void;
}

function StatItem({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium" data-testid={`text-hw-${label.toLowerCase().replace(/\s/g, "-")}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function ModelCard({ model, role, isRecommended, matchedId }: { model: ModelInfo; role: string; isRecommended?: boolean; matchedId?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 p-3 rounded-md border bg-muted/30">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-medium" data-testid={`text-model-${model.id}`}>{model.name}</p>
          {isRecommended && (
            <Badge variant="default" className="text-xs">
              <Sparkles className="w-3 h-3 mr-1" />
              Best Pick
            </Badge>
          )}
          {matchedId && (
            <Badge variant="outline" className="text-xs text-green-600 border-green-600/30">
              <Check className="w-3 h-3 mr-1" />
              Loaded
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className="text-xs">{model.parameterSize}</Badge>
          <Badge variant="outline" className="text-xs">{model.quantization}</Badge>
          <Badge variant="outline" className="text-xs">{model.memoryGB} GB RAM</Badge>
          <Badge variant="secondary" className="text-xs">{role}</Badge>
        </div>
        {matchedId && (
          <p className="text-xs text-muted-foreground font-mono">{matchedId}</p>
        )}
        <div className="flex flex-wrap gap-1 mt-1">
          {model.strengths.map((s, i) => (
            <span key={i} className="text-xs text-muted-foreground">{i > 0 ? " · " : ""}{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

type PerformanceProfileId = "efficiency" | "balanced" | "performance";

interface PerformanceProfileEntry {
  id: PerformanceProfileId;
  label: string;
  description: string;
  preview: {
    contextLength: number;
    batchSize: number;
    maxConcurrentRequests: number;
    maxParallelTasks: number;
    qualityBoostEnabled: boolean;
    cacheMaxSizeMB: number;
  };
}

interface PerformanceProfilesResponse {
  active: PerformanceProfileId;
  recommended: PerformanceProfileId;
  profiles: PerformanceProfileEntry[];
}

const PROFILE_ICONS: Record<PerformanceProfileId, typeof Gauge> = {
  efficiency: Leaf,
  balanced: Gauge,
  performance: Rocket,
};

export function HardwareTab({ endpoint, onApplyRecommended }: HardwareTabProps) {
  const [applied, setApplied] = useState(false);
  const [activeProfile, setActiveProfile] = useState<PerformanceProfileId>(() => {
    return (localStorage.getItem("localforge-perf-profile") as PerformanceProfileId) || "balanced";
  });
  const { toast } = useToast();

  const { data: profilesData } = useQuery<PerformanceProfilesResponse>({
    queryKey: ["/api/llm/performance-profiles"],
    staleTime: 60_000,
  });

  useEffect(() => {
    if (profilesData?.active && profilesData.active !== activeProfile) {
      setActiveProfile(profilesData.active);
      localStorage.setItem("localforge-perf-profile", profilesData.active);
    }
  }, [profilesData?.active]);

  const profileMutation = useMutation({
    mutationFn: async (profile: PerformanceProfileId) => {
      const res = await apiRequest("POST", "/api/llm/performance-profiles/apply", { profile });
      return res.json();
    },
    onSuccess: (_data, profile) => {
      setActiveProfile(profile);
      localStorage.setItem("localforge-perf-profile", profile);
      try {
        const raw = localStorage.getItem("localforge-llm-settings");
        const parsed = raw ? JSON.parse(raw) : {};
        const updated = { ...(typeof parsed === "object" && parsed ? parsed : {}), performanceProfile: profile };
        localStorage.setItem("localforge-llm-settings", JSON.stringify(updated));
        window.dispatchEvent(new StorageEvent("storage", { key: "localforge-llm-settings" }));
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["/api/llm/hardware"] });
      queryClient.invalidateQueries({ queryKey: ["/api/llm/performance-profiles"] });
      toast({ title: "Profile applied", description: `Switched to ${profile} mode.` });
    },
  });

  const { data: hardware, isLoading, error: hwError, refetch, isRefetching } = useQuery<HardwareData>({
    queryKey: ["/api/llm/hardware"],
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    staleTime: 60_000,
  });

  const { data: memoryPressure } = useQuery<MemoryPressure>({
    queryKey: ["/api/llm/memory-pressure"],
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const { data: recommend, isLoading: isLoadingModels, error: recommendError, refetch: refetchModels, isRefetching: isRefetchingModels } = useQuery<RecommendResult>({
    queryKey: ["/api/llm/models/recommend", endpoint],
    queryFn: async () => {
      const res = await fetch(`/api/llm/models/recommend?endpoint=${encodeURIComponent(endpoint)}`);
      if (!res.ok) throw new Error("Failed to fetch model recommendations");
      return res.json();
    },
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    staleTime: 60_000,
  });

  const handleRetryAll = () => {
    refetch();
    refetchModels();
  };

  const handleApply = () => {
    if (!hardware) return;

    const plannerModel = recommend?.matches?.plannerMatch?.loadedId
      || hardware.recommended.planner.model.lmStudioSearchTerm;
    const builderModel = recommend?.matches?.builderMatch?.loadedId
      || hardware.recommended.builder.model.lmStudioSearchTerm;

    onApplyRecommended({
      plannerModel,
      builderModel,
      plannerTemperature: hardware.recommended.planner.temperature,
      builderTemperature: hardware.recommended.builder.temperature,
    });
    setApplied(true);
    setTimeout(() => setApplied(false), 3000);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12" data-testid="section-hardware-loading">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        <span className="ml-2 text-sm text-muted-foreground">Detecting hardware...</span>
      </div>
    );
  }

  if (!hardware) {
    const errorMsg = hwError instanceof Error ? hwError.message : "Could not detect hardware information.";
    return (
      <div className="text-center py-12 text-muted-foreground" data-testid="section-hardware-error">
        <p className="text-sm">{errorMsg}</p>
        <p className="text-xs mt-1 opacity-70">Check that the server is running and try again.</p>
        <Button variant="outline" onClick={handleRetryAll} disabled={isRefetching} className="mt-4" data-testid="button-retry-hardware">
          <RefreshCw className={`w-4 h-4 mr-2 ${isRefetching ? "animate-spin" : ""}`} />
          {isRefetching ? "Retrying..." : "Retry"}
        </Button>
      </div>
    );
  }

  const { detected, config, recommended } = hardware;
  const chipName = detected.chip?.chip || config.hardware.chipName;

  const plannerMatchId = recommend?.matches.plannerMatch?.loadedId;
  const builderMatchId = recommend?.matches.builderMatch?.loadedId;

  return (
    <div className="space-y-4" data-testid="section-hardware">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="w-4 h-4" />
              Detected Hardware
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => { refetch(); refetchModels(); }}
              disabled={isRefetching || isRefetchingModels}
              data-testid="button-refresh-hardware"
            >
              <RefreshCw className={`w-4 h-4 ${isRefetching || isRefetchingModels ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <CardDescription>
            Auto-detected system specs used to optimize model selection and performance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <StatItem label="Processor" value={chipName} sub={detected.cpuModel} />
            <StatItem label="Total Memory" value={`${detected.totalMemoryGB} GB`} sub={`${detected.freeMemoryGB} GB free`} />
            <StatItem label="CPU Cores" value={config.hardware.cpuCores} sub={`${config.hardware.performanceCores}P + ${config.hardware.efficiencyCores}E`} />
            <StatItem label="GPU Cores" value={config.hardware.gpuCores} sub={detected.isAppleSilicon ? "Metal" : "N/A"} />
            <StatItem label="Neural Engine" value={config.hardware.neuralEngineCores > 0 ? `${config.hardware.neuralEngineCores} cores` : "N/A"} />
            <StatItem label="Memory Bandwidth" value={`${config.hardware.memoryBandwidthGBps} GB/s`} />
          </div>

          {memoryPressure && memoryPressure.level !== "normal" && (
            <>
              <Separator className="my-4" />
              <div className="flex items-center gap-2" data-testid="memory-pressure-warning">
                <Badge
                  variant="outline"
                  className={`text-xs ${memoryPressure.level === "critical" ? "text-red-500 border-red-500/30" : "text-yellow-500 border-yellow-500/30"}`}
                >
                  <AlertTriangle className="w-3 h-3 mr-1" />
                  {memoryPressure.level === "critical" ? "Memory Critical" : "Memory Warning"}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {memoryPressure.usedPercent}% used · {memoryPressure.freeMemoryGB} GB free
                  {memoryPressure.recommendation && ` · ${memoryPressure.recommendation}`}
                </span>
              </div>
            </>
          )}

          {detected.isAppleSilicon && (
            <>
              <Separator className="my-4" />
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="text-xs" data-testid="badge-apple-silicon">
                  <Zap className="w-3 h-3 mr-1" />
                  Apple Silicon Optimized
                </Badge>
                {(config.hardware.tier === "high" || config.hardware.tier === "ultra") && (
                  <Badge className="text-xs bg-emerald-600 text-white" data-testid="badge-quality-boost">
                    <Sparkles className="w-3 h-3 mr-1" />
                    Quality Boost Active
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  Full GPU offload · Flash Attention · Unified Memory
                  {config.hardware.tier === "high" && " · Enhanced multi-pass & best-of-N"}
                  {config.hardware.tier === "ultra" && " · Maximum quality pipeline"}
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="w-4 h-4" />
              Loaded Models
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => refetchModels()}
              disabled={isRefetchingModels}
              data-testid="button-refresh-loaded-models"
            >
              <RefreshCw className={`w-4 h-4 ${isRefetchingModels ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <CardDescription>
            Models currently loaded in your LM Studio instance, with compatibility indicators.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingModels ? (
            <div className="flex items-center gap-2 py-4" data-testid="text-loading-models">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Scanning LM Studio...</span>
            </div>
          ) : recommendError && !recommend ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground" data-testid="text-recommend-error">
              <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0" />
              <span>Could not scan loaded models. LM Studio may not be running.</span>
              <Button variant="ghost" size="sm" onClick={() => refetchModels()} disabled={isRefetchingModels} data-testid="button-retry-recommend">
                <RefreshCw className={`w-3 h-3 ${isRefetchingModels ? "animate-spin" : ""}`} />
              </Button>
            </div>
          ) : !recommend || recommend.loadedModels.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2" data-testid="text-no-loaded-models">
              No models loaded. Start LM Studio and load a model to see compatibility info here.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {recommend.loadedModels.length} model{recommend.loadedModels.length !== 1 ? "s" : ""} detected
              </p>
              <div className="flex flex-wrap gap-1">
                {recommend.loadedModels.map(m => {
                  const isMatched = recommend.matches.allMatches.some(match => match.loadedId === m);
                  return (
                    <Badge
                      key={m}
                      variant={isMatched ? "default" : "outline"}
                      className={`text-xs font-mono ${isMatched ? "" : ""}`}
                      data-testid={`badge-loaded-model-${m}`}
                    >
                      {isMatched && <Check className="w-3 h-3 mr-1" />}
                      {m}
                    </Badge>
                  );
                })}
              </div>
              {recommend.matches.plannerMatch && (
                <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                  <Sparkles className="w-3 h-3 text-purple-500" />
                  <span>Best planner match: <strong className="text-foreground">{recommend.matches.plannerMatch.model.name}</strong> ({recommend.matches.plannerMatch.loadedId})</span>
                </div>
              )}
              {recommend.matches.builderMatch && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Sparkles className="w-3 h-3 text-orange-500" />
                  <span>Best builder match: <strong className="text-foreground">{recommend.matches.builderMatch.model.name}</strong> ({recommend.matches.builderMatch.loadedId})</span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Monitor className="w-4 h-4" />
            LM Studio Settings
          </CardTitle>
          <CardDescription>
            Optimized inference settings based on your hardware profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <StatItem label="GPU Layers" value={config.lmStudio.gpuLayers === -1 ? "All (offloaded)" : String(config.lmStudio.gpuLayers)} />
            <StatItem label="Context Length" value={config.lmStudio.contextLength.toLocaleString()} sub="tokens" />
            <StatItem label="Batch Size" value={config.lmStudio.batchSize} />
            <StatItem label="Threads" value={config.lmStudio.threads} />
            <StatItem label="Flash Attention" value={config.lmStudio.flashAttention ? "Enabled" : "Disabled"} />
            <StatItem label="GPU Offload" value={`${config.lmStudio.gpuOffloadPercent}%`} />
          </div>
          <Separator className="my-4" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <StatItem label="Max Model Size" value={`${Math.round(config.memory.maxModelSizeMB / 1024)} GB`} />
            <StatItem label="LLM Memory Pool" value={`${Math.round(config.memory.llmPoolSizeMB / 1024)} GB`} />
            <StatItem label="Total Available" value={`${Math.round(config.memory.totalAvailableMB / 1024)} GB`} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="flex items-center gap-2 text-base">
              <HardDrive className="w-4 h-4" />
              Recommended Models
            </CardTitle>
            <Button
              onClick={handleApply}
              disabled={applied}
              data-testid="button-apply-recommended"
            >
              {applied ? (
                <>
                  <Check className="w-4 h-4 mr-2" />
                  Applied
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  Apply Recommended
                </>
              )}
            </Button>
          </div>
          <CardDescription>
            Best model picks for your {detected.totalMemoryGB} GB system. Click "Apply Recommended" to auto-configure your planner and builder models.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ModelCard model={recommended.planner.model} role="Planner" isRecommended matchedId={plannerMatchId} />
          <ModelCard model={recommended.builder.model} role="Builder" isRecommended matchedId={builderMatchId} />

          {recommended.alternatives.length > 0 && (
            <>
              <Separator className="my-3" />
              <p className="text-xs font-medium text-muted-foreground mb-2">Other Compatible Models</p>
              {recommended.alternatives.map(alt => {
                const altMatch = recommend?.matches.allMatches.find(m => m.model.id === alt.id);
                return (
                  <ModelCard
                    key={alt.id}
                    model={alt}
                    role={alt.role === "both" ? "Planner & Builder" : alt.role === "planner" ? "Planner" : "Builder"}
                    matchedId={altMatch?.loadedId}
                  />
                );
              })}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="w-4 h-4" />
            Performance Profile
          </CardTitle>
          <CardDescription>
            Choose how LocalForge uses your hardware. Persisted across sessions.
            {profilesData?.recommended && (
              <span className="ml-1">
                Recommended for your hardware:{" "}
                <strong className="text-foreground capitalize">{profilesData.recommended}</strong>.
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(["efficiency", "balanced", "performance"] as const).map((profileId) => {
              const Icon = PROFILE_ICONS[profileId];
              const isActive = activeProfile === profileId;
              const isRecommended = profilesData?.recommended === profileId;
              const entry = profilesData?.profiles.find((p) => p.id === profileId);
              const labels: Record<PerformanceProfileId, string> = {
                efficiency: "Efficiency",
                balanced: "Balanced",
                performance: "Performance",
              };
              const descriptions: Record<PerformanceProfileId, string> = {
                efficiency: "Lower resources, faster responses",
                balanced: "Default speed/quality balance",
                performance: "Maximum quality and parallelism",
              };
              return (
                <button
                  key={profileId}
                  onClick={() => profileMutation.mutate(profileId)}
                  disabled={profileMutation.isPending}
                  className={`relative flex flex-col items-start gap-2 p-4 rounded-xl border text-left transition-all duration-200 ${
                    isActive
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border hover:border-primary/40 hover:bg-muted/50"
                  }`}
                  data-testid={`button-profile-${profileId}`}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <Icon className={`w-4 h-4 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
                    <span className={`text-sm font-medium ${isActive ? "text-primary" : ""}`}>{labels[profileId]}</span>
                    {isActive && (
                      <Badge variant="outline" className="text-xs border-primary/30 text-primary" data-testid={`badge-profile-active-${profileId}`}>
                        Active
                      </Badge>
                    )}
                    {isRecommended && !isActive && (
                      <Badge variant="outline" className="text-xs border-emerald-500/40 text-emerald-600" data-testid={`badge-profile-recommended-${profileId}`}>
                        <Sparkles className="w-3 h-3 mr-1" />
                        Recommended
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{descriptions[profileId]}</p>
                  {entry && (
                    <div className="mt-2 w-full space-y-1 text-xs text-muted-foreground" data-testid={`preview-profile-${profileId}`}>
                      <div className="flex justify-between gap-2">
                        <span>Context</span>
                        <span className="font-mono text-foreground">{entry.preview.contextLength.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Batch size</span>
                        <span className="font-mono text-foreground">{entry.preview.batchSize}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Parallel tasks</span>
                        <span className="font-mono text-foreground">{entry.preview.maxParallelTasks}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Quality boost</span>
                        <span className="font-mono text-foreground">{entry.preview.qualityBoostEnabled ? "On" : "Off"}</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
