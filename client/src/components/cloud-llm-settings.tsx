import { useState, useEffect, useRef } from "react";
import { queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Accordion } from "@/components/ui/accordion";
import { 
  Cloud, 
  Key, 
  Settings2,
  AlertCircle,
} from "lucide-react";
import { SiOpenai, SiAnthropic, SiGoogle } from "react-icons/si";
import { useToast } from "@/hooks/use-toast";
import { TestModeCard, type TestModeStatus } from "@/components/settings/test-mode-card";
import { ProviderAccordionItem } from "@/components/settings/provider-accordion-item";
import { confirmCloudKey, pendingCloudKeyReentry, rememberLegacyCloudKeys, stripCloudSecrets, toCloudSettingsPayload } from "@/lib/cloud-settings-payload";
import { PreferencesTabContent } from "@/components/settings/preferences-tab-content";

export type CloudProvider = "openai" | "anthropic" | "google" | "groq" | "together" | "custom";

export interface CloudProviderConfig {
  provider: CloudProvider;
  apiKey: string;
  hasApiKey?: boolean;
  baseUrl?: string;
  model?: string;
  enabled: boolean;
}

export interface CloudLLMSettings {
  useCloud: boolean;
  primaryProvider: CloudProvider;
  providers: Record<CloudProvider, CloudProviderConfig>;
}

interface CloudLLMSettingsProps {
  settings: CloudLLMSettings;
  onSettingsChange: (settings: CloudLLMSettings) => void;
}

export const PROVIDER_INFO: Record<CloudProvider, {
  name: string;
  description: string;
  icon: typeof SiOpenai | typeof Cloud;
  defaultBaseUrl: string;
  models: string[];
  docsUrl: string;
}> = {
  openai: {
    name: "OpenAI",
    description: "GPT-4o, GPT-4 Turbo, and other OpenAI models",
    icon: SiOpenai,
    defaultBaseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-4", "gpt-3.5-turbo", "o1-preview", "o1-mini"],
    docsUrl: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    name: "Anthropic",
    description: "Claude 3.5 Sonnet, Claude 3 Opus, and other Claude models",
    icon: SiAnthropic,
    defaultBaseUrl: "https://api.anthropic.com/v1",
    models: ["claude-3-5-sonnet-20241022", "claude-3-opus-20240229", "claude-3-sonnet-20240229", "claude-3-haiku-20240307"],
    docsUrl: "https://console.anthropic.com/settings/keys",
  },
  google: {
    name: "Google AI",
    description: "Gemini Pro, Gemini Ultra, and other Google models",
    icon: SiGoogle,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-1.5-pro", "gemini-1.5-flash", "gemini-pro", "gemini-pro-vision"],
    docsUrl: "https://aistudio.google.com/app/apikey",
  },
  groq: {
    name: "Groq",
    description: "Ultra-fast inference with Llama, Mixtral, and more",
    icon: Cloud,
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.1-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768", "gemma2-9b-it"],
    docsUrl: "https://console.groq.com/keys",
  },
  together: {
    name: "Together AI",
    description: "Open source models with fast inference",
    icon: Cloud,
    defaultBaseUrl: "https://api.together.xyz/v1",
    models: ["meta-llama/Llama-3-70b-chat-hf", "mistralai/Mixtral-8x7B-Instruct-v0.1", "codellama/CodeLlama-70b-Instruct-hf"],
    docsUrl: "https://api.together.xyz/settings/api-keys",
  },
  custom: {
    name: "Custom Provider",
    description: "Any OpenAI-compatible API endpoint",
    icon: Cloud,
    defaultBaseUrl: "",
    models: [],
    docsUrl: "",
  },
};

const DEFAULT_SETTINGS: CloudLLMSettings = {
  useCloud: false,
  primaryProvider: "openai",
  providers: {
    openai: { provider: "openai", apiKey: "", enabled: false },
    anthropic: { provider: "anthropic", apiKey: "", enabled: false },
    google: { provider: "google", apiKey: "", enabled: false },
    groq: { provider: "groq", apiKey: "", enabled: false },
    together: { provider: "together", apiKey: "", enabled: false },
    custom: { provider: "custom", apiKey: "", baseUrl: "", enabled: false },
  },
};

export function CloudLLMSettings({ settings, onSettingsChange }: CloudLLMSettingsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [localSettings, setLocalSettings] = useState<CloudLLMSettings>(settings || DEFAULT_SETTINGS);
  const [reentryProviders, setReentryProviders] = useState<string[]>(pendingCloudKeyReentry);
  const cloudDraftDirtyRef = useRef(false);
  const [testingProvider, setTestingProvider] = useState<CloudProvider | null>(null);
  const [testResults, setTestResults] = useState<Record<CloudProvider, "success" | "error" | null>>({
    openai: null, anthropic: null, google: null, groq: null, together: null, custom: null
  });
  const [showApiKeys, setShowApiKeys] = useState<Record<CloudProvider, boolean>>({
    openai: false, anthropic: false, google: false, groq: false, together: false, custom: false
  });
  const [testModeStatus, setTestModeStatus] = useState<TestModeStatus>({ available: false, active: false, connected: false });
  const [testModeLoading, setTestModeLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    // Older Settings pages wrote raw provider keys into browser preferences.
    // Remove them even if this dialog is the first cloud UI visited after upgrade.
    const key = "localforge-cloud-settings";
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || !parsed.providers || !parsed.primaryProvider) {
          localStorage.removeItem(key);
        } else {
          setReentryProviders(rememberLegacyCloudKeys(parsed));
          localStorage.setItem(key, JSON.stringify(stripCloudSecrets(parsed)));
        }
      }
    } catch {
      localStorage.removeItem(key);
    }
  }, []);

  useEffect(() => {
    if (settings) {
      setLocalSettings(settings);
    }
  }, [settings]);

  const fetchTestModeStatus = async () => {
    try {
      const res = await fetch("/api/llm/test-mode/status");
      if (res.ok) {
        const data = await res.json();
        setTestModeStatus(data);
      }
    } catch (err) {
      console.warn("[cloud-settings] Failed to fetch test mode status (non-blocking)", err);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchTestModeStatus();
      fetch("/api/llm/cloud-settings")
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data?.hasApiKey && data.provider) setReentryProviders(confirmCloudKey(data.provider));
          if (cloudDraftDirtyRef.current) return;
          if (data?.provider === "none") {
            setLocalSettings(prev => cloudDraftDirtyRef.current ? prev : stripCloudSecrets({ ...prev, useCloud: false }));
          } else if (data?.provider && data.provider in PROVIDER_INFO) {
            const provider = data.provider as CloudProvider;
            setLocalSettings(prev => {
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
          console.warn("[cloud-settings] Failed to fetch cloud settings from server (non-blocking)", err);
        });
    }
  }, [isOpen]);

  const toggleTestMode = async (enable: boolean) => {
    setTestModeLoading(true);
    try {
      const endpoint = enable ? "/api/llm/test-mode/enable" : "/api/llm/test-mode/disable";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-4o-mini" }),
      });
      
      if (!res.ok) {
        throw new Error(`Server returned ${res.status}`);
      }
      
      const data = await res.json();
      
      if (data.success) {
        if (enable && !data.connected) {
          toast({
            title: "Test Mode Enabled (Not Connected)",
            description: data.error || "Test mode is enabled but cloud connection failed. Check API configuration.",
            variant: "destructive",
          });
        } else {
          toast({
            title: enable ? "Test Mode Enabled" : "Test Mode Disabled",
            description: data.message,
          });
        }
        await fetchTestModeStatus();
      } else {
        toast({
          title: "Error",
          description: data.error || "Failed to toggle test mode",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to connect to server",
        variant: "destructive",
      });
    } finally {
      setTestModeLoading(false);
    }
  };

  const updateProvider = (provider: CloudProvider, updates: Partial<CloudProviderConfig>) => {
    cloudDraftDirtyRef.current = true;
    setLocalSettings(prev => ({
      ...prev,
      providers: {
        ...prev.providers,
        [provider]: { ...prev.providers[provider], ...updates },
      },
    }));
  };

  const handleSave = async () => {
    try {
      const response = await fetch("/api/llm/cloud-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toCloudSettingsPayload(localSettings)),
      });
      
      if (response.ok) {
        const confirmedProvider = localSettings.useCloud ? localSettings.primaryProvider : undefined;
        const cleaned = stripCloudSecrets(localSettings, confirmedProvider);
        setLocalSettings(cleaned);
        onSettingsChange(cleaned);
        if (confirmedProvider) setReentryProviders(confirmCloudKey(confirmedProvider));
        cloudDraftDirtyRef.current = false;
        queryClient.invalidateQueries({ queryKey: ["/api/llm/cloud-settings"] });
        toast({
          title: "Settings Saved",
          description: "Cloud LLM settings have been updated successfully.",
        });
        setIsOpen(false);
      } else {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || `Cloud settings sync failed (${response.status})`);
      }
    } catch (error) {
      toast({
        title: "Cloud settings not saved",
        description: error instanceof Error ? error.message : "Could not save cloud settings",
        variant: "destructive",
      });
    }
  };

  const testConnection = async (provider: CloudProvider) => {
    const config = localSettings.providers[provider];
    if (!config.apiKey && !config.hasApiKey) {
      toast({
        title: "Missing API Key",
        description: `Please enter an API key for ${PROVIDER_INFO[provider].name}`,
        variant: "destructive",
      });
      return;
    }

    setTestingProvider(provider);
    setTestResults(prev => ({ ...prev, [provider]: null }));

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
        toast({
          title: "Connection Successful",
          description: `Successfully connected to ${PROVIDER_INFO[provider].name}`,
        });
      } else {
        throw new Error("Connection failed");
      }
    } catch {
      setTestResults(prev => ({ ...prev, [provider]: "error" }));
      toast({
        title: "Connection Failed",
        description: `Could not connect to ${PROVIDER_INFO[provider].name}. Please check your API key.`,
        variant: "destructive",
      });
    } finally {
      setTestingProvider(null);
    }
  };

  const toggleShowApiKey = (provider: CloudProvider) => {
    setShowApiKeys(prev => ({ ...prev, [provider]: !prev[provider] }));
  };

  const enabledProviders = Object.entries(localSettings.providers)
    .filter(([, config]) => config.enabled && (config.apiKey || config.hasApiKey))
    .map(([provider]) => provider as CloudProvider);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" data-testid="button-cloud-llm-settings">
          <Cloud className="w-4 h-4 mr-2" />
          Cloud LLM
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-primary" />
            Cloud LLM Providers
          </DialogTitle>
          <DialogDescription>
            Connect to cloud LLM providers for additional model options. Your API keys are stored securely.
          </DialogDescription>
        </DialogHeader>

        {reentryProviders.length > 0 && (
          <p role="alert" className="rounded-md border border-amber-500 p-3 text-sm">
            Previously saved browser-only API keys were removed for safety. Re-enter the key for {reentryProviders.join(", ")} to use or test that provider.
          </p>
        )}

        <TestModeCard
          status={testModeStatus}
          loading={testModeLoading}
          onToggle={toggleTestMode}
        />

        <Tabs defaultValue="providers" className="mt-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="providers" data-testid="tab-providers">
              <Key className="w-4 h-4 mr-2" />
              Providers
            </TabsTrigger>
            <TabsTrigger value="preferences" data-testid="tab-preferences">
              <Settings2 className="w-4 h-4 mr-2" />
              Preferences
            </TabsTrigger>
          </TabsList>

          <TabsContent value="providers" className="space-y-4 mt-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Use Cloud LLM</CardTitle>
                  <Switch
                    checked={localSettings.useCloud}
                    onCheckedChange={(checked) => {
                      cloudDraftDirtyRef.current = true;
                      setLocalSettings(prev => ({ ...prev, useCloud: checked }));
                    }}
                    data-testid="switch-use-cloud"
                  />
                </div>
                <CardDescription>
                  Enable cloud LLM providers instead of local LM Studio for code generation.
                </CardDescription>
              </CardHeader>
            </Card>

            {localSettings.useCloud && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                  <AlertCircle className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    Cloud providers may incur costs. Check each provider's pricing before use.
                  </p>
                </div>

                <Accordion type="single" collapsible className="w-full">
                  {(Object.keys(PROVIDER_INFO) as CloudProvider[]).map((provider) => (
                    <ProviderAccordionItem
                      key={provider}
                      provider={provider}
                      config={localSettings.providers[provider]}
                      testResult={testResults[provider]}
                      testingProvider={testingProvider}
                      showApiKey={showApiKeys[provider]}
                      onUpdate={updateProvider}
                      onTestConnection={testConnection}
                      onToggleShowApiKey={toggleShowApiKey}
                    />
                  ))}
                </Accordion>
              </div>
            )}
          </TabsContent>

          <TabsContent value="preferences">
            <PreferencesTabContent
              localSettings={localSettings}
              enabledProviders={enabledProviders}
              onPrimaryProviderChange={(provider) => {
                cloudDraftDirtyRef.current = true;
                setLocalSettings(prev => ({ ...prev, primaryProvider: provider }));
              }}
            />
          </TabsContent>
        </Tabs>

        <Separator className="my-4" />

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setIsOpen(false)} data-testid="button-cancel-cloud-settings">
            Cancel
          </Button>
          <Button onClick={handleSave} data-testid="button-save-cloud-settings">
            Save Settings
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { DEFAULT_SETTINGS as DEFAULT_CLOUD_LLM_SETTINGS };
