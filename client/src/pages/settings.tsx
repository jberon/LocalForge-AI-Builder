import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { usePublicDemo } from "@/hooks/use-public-demo";
import { queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Wifi, Brain, Cloud, Monitor, Shield, Cpu, Search, ChevronRight, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "@/hooks/use-theme";
import { useLLMConnection } from "@/hooks/use-llm-connection";
import { llmSettingsSchema, dualModelSettingsSchema } from "@shared/schema";
import type { LLMSettings, DualModelSettings as DualModelSettingsType } from "@shared/schema";
import { ConnectionTab } from "@/components/settings/connection-tab";
import { ModelsTab } from "@/components/settings/models-tab";
import { CloudTab, PROVIDER_INFO, DEFAULT_CLOUD_SETTINGS } from "@/components/settings/cloud-tab";
import { confirmCloudKey, pendingCloudKeyReentry, rememberLegacyCloudKeys, stripCloudSecrets, toCloudSettingsPayload } from "@/lib/cloud-settings-payload";
import type { CloudProvider, CloudProviderConfig, CloudSettings } from "@/components/settings/cloud-tab";
import { InterfaceTab } from "@/components/settings/interface-tab";
import { PrivacyTab } from "@/components/settings/privacy-tab";
import { HardwareTab } from "@/components/settings/hardware-tab";
import { useExperienceLevel, type ExperienceLevel } from "@/contexts/experience-level-context";

const SETTINGS_STORAGE_KEY = "localforge-llm-settings";
const DUAL_MODEL_STORAGE_KEY = "localforge-dual-model-settings";
const CLOUD_SETTINGS_KEY = "localforge-cloud-settings";

const cloudProviderSchema = z.enum(["openai", "anthropic", "google", "groq", "together", "custom"]);

const cloudProviderConfigSchema = z.object({
  provider: cloudProviderSchema,
  apiKey: z.string(),
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  enabled: z.boolean(),
});

const cloudSettingsSchema = z.object({
  useCloud: z.boolean(),
  primaryProvider: cloudProviderSchema,
  providers: z.record(cloudProviderSchema, cloudProviderConfigSchema),
});


const defaultSettings: LLMSettings = {
  endpoint: "http://localhost:1234/v1",
  model: "",
  temperature: 0.7,
  useDualModels: true,
  plannerModel: "",
  plannerTemperature: 0.3,
  builderModel: "",
  builderTemperature: 0.5,
  webSearchEnabled: false,
  serperApiKey: "",
  productionMode: true,
  performanceProfile: "balanced",
};

const defaultDualModelSettings: DualModelSettingsType = {
  mode: "auto",
  planner: { endpoint: "http://localhost:1234/v1", model: "", temperature: 0.2 },
  builder: { endpoint: "http://localhost:1234/v1", model: "", temperature: 0.4 },
};

function loadSettings(): LLMSettings {
  try {
    const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const result = llmSettingsSchema.safeParse(parsed);
      if (result.success) return result.data;
    }
  } catch (err) {
    console.warn("[settings] Failed to load LLM settings from localStorage", err);
  }
  return defaultSettings;
}

function loadDualModelSettings(): DualModelSettingsType {
  try {
    const saved = localStorage.getItem(DUAL_MODEL_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const result = dualModelSettingsSchema.safeParse(parsed);
      if (result.success) return result.data;
    }
  } catch (err) {
    console.warn("[settings] Failed to load dual model settings from localStorage", err);
  }
  return defaultDualModelSettings;
}

function loadCloudSettings(): CloudSettings {
  try {
    const saved = localStorage.getItem(CLOUD_SETTINGS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") rememberLegacyCloudKeys(parsed);
      const result = cloudSettingsSchema.safeParse(parsed);
      if (result.success) {
        const cleaned = stripCloudSecrets(result.data as CloudSettings);
        localStorage.setItem(CLOUD_SETTINGS_KEY, JSON.stringify(cleaned));
        return cleaned;
      }
      localStorage.removeItem(CLOUD_SETTINGS_KEY);
    }
  } catch (err) {
    console.warn("[settings] Failed to load cloud settings from localStorage", err);
    localStorage.removeItem(CLOUD_SETTINGS_KEY);
  }
  return DEFAULT_CLOUD_SETTINGS;
}


export default function SettingsPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { isDarkMode, toggleTheme } = useTheme();

  const { level: experienceLevel, setLevel: setExperienceLevel, isFeatureVisible } = useExperienceLevel();
  const { publicDemo } = usePublicDemo();
  // The public demo always offers Cloud: a visitor's own key is how they build.
  const showCloudTab = publicDemo || isFeatureVisible("settings-cloud");
  const [activeTab, setActiveTab] = useState<string>(() => {
    const requested = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null;
    return requested || "connection";
  });
  const [searchQuery, setSearchQuery] = useState<string>("");
  const contentRef = useRef<HTMLDivElement | null>(null);
  const matchedElsRef = useRef<HTMLElement[]>([]);
  const [settings, setSettings] = useState<LLMSettings>(loadSettings);
  const [dualModel, setDualModel] = useState<DualModelSettingsType>(loadDualModelSettings);
  const [cloudSettings, setCloudSettings] = useState<CloudSettings>(loadCloudSettings);
  const [reentryProviders, setReentryProviders] = useState<string[]>(pendingCloudKeyReentry);
  const cloudDraftDirtyRef = useRef(false);
  const [showApiKeys, setShowApiKeys] = useState<Record<string, boolean>>({});
  const [testingProvider, setTestingProvider] = useState<CloudProvider | null>(null);
  const [testResults, setTestResults] = useState<Record<string, "success" | "error" | null>>({});
  const [testErrorMessages, setTestErrorMessages] = useState<Record<string, string>>({});

  const {
    isConnected,
    loadedModel,
    isChecking,
    checkConnection,
  } = useLLMConnection({
    endpoint: settings.endpoint,
    model: settings.model,
    pollInterval: 0,
  });

  useEffect(() => {
    fetch("/api/llm/cloud-settings")
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.hasApiKey && data.provider) setReentryProviders(confirmCloudKey(data.provider));
        if (cloudDraftDirtyRef.current) return;
        if (data?.provider === "none") {
          setCloudSettings(prev => cloudDraftDirtyRef.current ? prev : stripCloudSecrets({ ...prev, useCloud: false }));
        } else if (data?.provider && data.provider in PROVIDER_INFO) {
          const provider = data.provider as CloudProvider;
          setCloudSettings(prev => {
            if (cloudDraftDirtyRef.current) return prev;
            const cleaned = stripCloudSecrets({ ...prev, useCloud: false });
            return {
              ...cleaned,
              useCloud: true,
              primaryProvider: provider,
              providers: {
                ...cleaned.providers,
                [provider]: {
                  ...cleaned.providers[provider],
                  enabled: true,
                  hasApiKey: data.hasApiKey === true,
                  model: data.model ?? cleaned.providers[provider].model,
                },
              },
            };
          });
        }
      })
      .catch((err) => {
        console.warn("[settings] Failed to fetch cloud settings from server (non-blocking)", err);
      });
  }, []);

  const saveConnectionSettings = useCallback(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    checkConnection();
    toast({ title: "Connection settings saved", description: "Your LM Studio connection settings have been updated." });
  }, [settings, checkConnection, toast]);

  const saveModelSettings = useCallback(() => {
    localStorage.setItem(DUAL_MODEL_STORAGE_KEY, JSON.stringify(dualModel));
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    toast({ title: "Model settings saved", description: "Planning and building model configurations updated." });
  }, [dualModel, settings, toast]);

  const saveCloudSettings = useCallback(async () => {
    try {
      const response = await fetch("/api/llm/cloud-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toCloudSettingsPayload(cloudSettings)),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || `Cloud settings sync failed (${response.status})`);
      }
      const confirmedProvider = cloudSettings.useCloud ? cloudSettings.primaryProvider : undefined;
      const cleaned = stripCloudSecrets(cloudSettings, confirmedProvider);
      localStorage.setItem(CLOUD_SETTINGS_KEY, JSON.stringify(cleaned));
      setCloudSettings(cleaned);
      if (confirmedProvider) setReentryProviders(confirmCloudKey(confirmedProvider));
      cloudDraftDirtyRef.current = false;
      queryClient.invalidateQueries({ queryKey: ["/api/llm/cloud-settings"] });
      toast({ title: "Cloud settings saved", description: "Cloud provider configurations updated." });
    } catch (error) {
      toast({ title: "Cloud settings not saved", description: error instanceof Error ? error.message : "Could not save cloud settings", variant: "destructive" });
    }
  }, [cloudSettings, toast]);

  const saveInterfaceSettings = useCallback(() => {
    toast({ title: "Interface settings saved", description: "Your interface preferences have been updated." });
  }, [toast]);

  const testCloudConnection = useCallback(async (provider: CloudProvider) => {
    const config = cloudSettings.providers[provider];
    if (!config.apiKey && !config.hasApiKey) {
      toast({ title: "Missing API Key", description: `Please enter an API key for ${PROVIDER_INFO[provider].name}`, variant: "destructive" });
      return;
    }
    setTestingProvider(provider);
    setTestResults(prev => ({ ...prev, [provider]: null }));
    setTestErrorMessages(prev => ({ ...prev, [provider]: "" }));
    try {
      const response = await fetch("/api/llm/test-cloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: config.apiKey,
          baseUrl: config.baseUrl || PROVIDER_INFO[provider].defaultBaseUrl,
          model: config.model,
        }),
      });
      if (response.ok) {
        setTestResults(prev => ({ ...prev, [provider]: "success" }));
        setTestErrorMessages(prev => ({ ...prev, [provider]: "" }));
        toast({ title: "Connection Successful", description: `Connected to ${PROVIDER_INFO[provider].name}` });
      } else {
        const data = await response.json().catch((parseErr) => {
          console.warn("[settings] Failed to parse cloud test response JSON", parseErr);
          return { error: "Connection failed" };
        });
        const rawError = data.error || "Connection failed";
        let friendlyError = rawError;
        if (rawError.includes("401") || rawError.includes("Unauthorized") || rawError.includes("invalid_api_key")) {
          friendlyError = "Invalid API key. Double-check your key and try again.";
        } else if (rawError.includes("403") || rawError.includes("Forbidden")) {
          friendlyError = "Access denied. Your API key may not have permission for this model.";
        } else if (rawError.includes("429") || rawError.includes("rate_limit")) {
          friendlyError = "Rate limit hit. Wait a moment and try again.";
        } else if (rawError.includes("model") && (rawError.includes("not found") || rawError.includes("does not exist"))) {
          friendlyError = "Model not found. Check the model name or select a different one.";
        } else if (rawError.includes("insufficient_quota") || rawError.includes("billing")) {
          friendlyError = "Billing issue. Check your account balance or payment method.";
        }
        setTestResults(prev => ({ ...prev, [provider]: "error" }));
        setTestErrorMessages(prev => ({ ...prev, [provider]: friendlyError }));
        toast({ title: "Connection Failed", description: friendlyError, variant: "destructive" });
      }
    } catch {
      setTestResults(prev => ({ ...prev, [provider]: "error" }));
      setTestErrorMessages(prev => ({ ...prev, [provider]: "Could not reach the server. Check your network connection." }));
      toast({ title: "Connection Failed", description: `Could not connect to ${PROVIDER_INFO[provider].name}`, variant: "destructive" });
    } finally {
      setTestingProvider(null);
    }
  }, [cloudSettings, toast]);

  const updateCloudProvider = useCallback((provider: CloudProvider, updates: Partial<CloudProviderConfig>) => {
    cloudDraftDirtyRef.current = true;
    setCloudSettings(prev => ({
      ...prev,
      providers: {
        ...prev.providers,
        [provider]: { ...prev.providers[provider], ...updates },
      },
    }));
  }, []);

  const toggleApiKeyVisibility = useCallback((provider: string) => {
    setShowApiKeys(prev => ({ ...prev, [provider]: !prev[provider] }));
  }, []);

  const tabsMeta = useMemo(
    () => [
      { id: "connection", label: "Connection", keywords: "endpoint url lm studio model temperature web search serper production", visible: true },
      { id: "models", label: "Models", keywords: "planner builder dual model temperature creativity", visible: isFeatureVisible("settings-models") },
      { id: "hardware", label: "Hardware", keywords: "cpu gpu efficiency balanced performance profile vram ram", visible: isFeatureVisible("settings-hardware") },
      { id: "cloud", label: "Cloud", keywords: "openai groq together anthropic google api key provider", visible: showCloudTab },
      { id: "interface", label: "Interface", keywords: "theme dark light experience beginner intermediate advanced sound haptic feedback chime click tick keyboard shortcuts", visible: true },
      { id: "privacy", label: "Privacy", keywords: "air gap data locality on-device", visible: isFeatureVisible("settings-privacy") },
    ],
    [isFeatureVisible, showCloudTab],
  );

  const matchedTabIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return new Set(tabsMeta.map(t => t.id));
    return new Set(
      tabsMeta
        .filter(t => t.visible)
        .filter(t => t.label.toLowerCase().includes(q) || t.keywords.toLowerCase().includes(q))
        .map(t => t.id),
    );
  }, [searchQuery, tabsMeta]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q && matchedTabIds.size > 0 && !matchedTabIds.has(activeTab)) {
      const first = tabsMeta.find(t => t.visible && matchedTabIds.has(t.id));
      if (first) setActiveTab(first.id);
    }
  }, [searchQuery, activeTab, matchedTabIds, tabsMeta]);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const clear = () => {
      for (const el of matchedElsRef.current) {
        el.classList.remove("settings-match");
      }
      matchedElsRef.current = [];
    };
    clear();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clear;
    const t = setTimeout(() => {
      const candidates = root.querySelectorAll<HTMLElement>("[data-field-label], label, .text-base");
      let firstMatch: HTMLElement | null = null;
      const matched: HTMLElement[] = [];
      candidates.forEach(el => {
        const txt = (el.textContent || "") + " " + (el.getAttribute("data-field-label") || "");
        if (txt.toLowerCase().includes(q)) {
          el.classList.add("settings-match");
          matched.push(el);
          if (!firstMatch) firstMatch = el;
        }
      });
      matchedElsRef.current = matched;
      if (firstMatch) (firstMatch as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => {
      clearTimeout(t);
      clear();
    };
  }, [searchQuery, activeTab]);

  const activeTabLabel = tabsMeta.find(t => t.id === activeTab)?.label ?? "";

  return (
    <div className="min-h-screen bg-background" data-testid="settings-page">
      <div className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-center gap-3 mb-6">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/")}
            data-testid="button-back-to-home"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-section text-foreground" data-testid="text-settings-title">Settings</h1>
            <nav className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5" aria-label="Breadcrumb" data-testid="settings-breadcrumbs">
              <span>Settings</span>
              {activeTabLabel && (
                <>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <span className="text-foreground" data-testid="text-breadcrumb-active">{activeTabLabel}</span>
                </>
              )}
            </nav>
          </div>
        </div>

        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings (e.g. sound, theme, endpoint, cloud)"
            className="pl-9 pr-9 h-10 rounded-lg"
            data-testid="input-settings-search"
            aria-label="Search settings"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
              data-testid="button-clear-settings-search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {searchQuery && (
            <p className="text-xs text-muted-foreground mt-1.5" data-testid="text-settings-search-summary">
              {matchedTabIds.size === 0
                ? "No settings match your search."
                : `${matchedTabIds.size} section${matchedTabIds.size === 1 ? "" : "s"} match.`}
            </p>
          )}
        </div>

        <div ref={contentRef}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="flex w-full mb-6 overflow-x-auto justify-start md:justify-center gap-1" data-testid="settings-tabs">
            <TabsTrigger
              value="connection"
              className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("connection") ? "opacity-40" : ""}`}
              data-testid="tab-connection"
            >
              <Wifi className="w-4 h-4 mr-2" />
              Connection
            </TabsTrigger>
            {isFeatureVisible("settings-models") && (
              <TabsTrigger value="models" className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("models") ? "opacity-40" : ""}`} data-testid="tab-models">
                <Brain className="w-4 h-4 mr-2" />
                Models
              </TabsTrigger>
            )}
            {isFeatureVisible("settings-hardware") && (
              <TabsTrigger value="hardware" className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("hardware") ? "opacity-40" : ""}`} data-testid="tab-hardware">
                <Cpu className="w-4 h-4 mr-2" />
                Hardware
              </TabsTrigger>
            )}
            {showCloudTab && (
              <TabsTrigger value="cloud" className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("cloud") ? "opacity-40" : ""}`} data-testid="tab-cloud">
                <Cloud className="w-4 h-4 mr-2" />
                Cloud
              </TabsTrigger>
            )}
            <TabsTrigger value="interface" className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("interface") ? "opacity-40" : ""}`} data-testid="tab-interface">
              <Monitor className="w-4 h-4 mr-2" />
              Interface
            </TabsTrigger>
            {isFeatureVisible("settings-privacy") && (
              <TabsTrigger value="privacy" className={`shrink-0 whitespace-nowrap ${searchQuery && !matchedTabIds.has("privacy") ? "opacity-40" : ""}`} data-testid="tab-privacy">
                <Shield className="w-4 h-4 mr-2" />
                Privacy
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="connection">
            <ConnectionTab
              settings={settings}
              setSettings={setSettings}
              isConnected={isConnected}
              loadedModel={loadedModel}
              isChecking={isChecking}
              checkConnection={checkConnection}
              saveConnectionSettings={saveConnectionSettings}
            />
          </TabsContent>

          {isFeatureVisible("settings-models") && (
            <TabsContent value="models">
              <ModelsTab
                dualModel={dualModel}
                setDualModel={setDualModel}
                saveModelSettings={saveModelSettings}
              />
            </TabsContent>
          )}

          {isFeatureVisible("settings-hardware") && (
            <TabsContent value="hardware">
              <HardwareTab
                endpoint={dualModel.planner.endpoint || settings.endpoint}
                onApplyRecommended={(rec) => {
                  setDualModel(prev => {
                    const updated = {
                      ...prev,
                      planner: { ...prev.planner, model: rec.plannerModel, temperature: rec.plannerTemperature },
                      builder: { ...prev.builder, model: rec.builderModel, temperature: rec.builderTemperature },
                    };
                    localStorage.setItem(DUAL_MODEL_STORAGE_KEY, JSON.stringify(updated));
                    return updated;
                  });
                  toast({ title: "Recommended settings applied", description: `Planner: ${rec.plannerModel} · Builder: ${rec.builderModel}` });
                }}
              />
            </TabsContent>
          )}

          {showCloudTab && (
            <TabsContent value="cloud">
              <CloudTab
                cloudSettings={cloudSettings}
                reentryProviders={reentryProviders}
                setCloudSettings={updater => {
                  cloudDraftDirtyRef.current = true;
                  setCloudSettings(updater);
                }}
                showApiKeys={showApiKeys}
                toggleApiKeyVisibility={toggleApiKeyVisibility}
                testingProvider={testingProvider}
                testResults={testResults}
                testErrorMessages={testErrorMessages}
                testCloudConnection={testCloudConnection}
                updateCloudProvider={updateCloudProvider}
                saveCloudSettings={saveCloudSettings}
              />
            </TabsContent>
          )}

          <TabsContent value="interface">
            <InterfaceTab
              experienceLevel={experienceLevel}
              setExperienceLevel={setExperienceLevel}
              isDarkMode={isDarkMode}
              toggleTheme={toggleTheme}
              saveInterfaceSettings={saveInterfaceSettings}
            />
          </TabsContent>

          {isFeatureVisible("settings-privacy") && (
            <TabsContent value="privacy">
              <PrivacyTab
                isConnected={isConnected}
                useCloud={cloudSettings.useCloud}
                primaryProviderName={PROVIDER_INFO[cloudSettings.primaryProvider].name}
              />
            </TabsContent>
          )}
        </Tabs>
        </div>
      </div>
    </div>
  );
}
