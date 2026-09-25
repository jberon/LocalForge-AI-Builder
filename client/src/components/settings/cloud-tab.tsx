import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Cloud, Eye, EyeOff, Loader2, Check, X, ExternalLink } from "lucide-react";
import { SiOpenai, SiAnthropic, SiGoogle } from "react-icons/si";

export type CloudProvider = "openai" | "anthropic" | "google" | "groq" | "together" | "custom";

export interface CloudProviderConfig {
  provider: CloudProvider;
  apiKey: string;
  hasApiKey?: boolean;
  baseUrl?: string;
  model?: string;
  enabled: boolean;
}

export interface CloudSettings {
  useCloud: boolean;
  primaryProvider: CloudProvider;
  providers: Record<CloudProvider, CloudProviderConfig>;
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

export const DEFAULT_CLOUD_SETTINGS: CloudSettings = {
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

interface CloudTabProps {
  cloudSettings: CloudSettings;
  reentryProviders?: string[];
  setCloudSettings: (updater: (s: CloudSettings) => CloudSettings) => void;
  showApiKeys: Record<string, boolean>;
  toggleApiKeyVisibility: (provider: string) => void;
  testingProvider: CloudProvider | null;
  testResults: Record<string, "success" | "error" | null>;
  testErrorMessages?: Record<string, string>;
  testCloudConnection: (provider: CloudProvider) => void;
  updateCloudProvider: (provider: CloudProvider, updates: Partial<CloudProviderConfig>) => void;
  saveCloudSettings: () => void;
}

export function CloudTab({
  cloudSettings,
  reentryProviders = [],
  setCloudSettings,
  showApiKeys,
  toggleApiKeyVisibility,
  testingProvider,
  testResults,
  testErrorMessages = {},
  testCloudConnection,
  updateCloudProvider,
  saveCloudSettings,
}: CloudTabProps) {
  return (
    <div className="space-y-4" data-testid="section-cloud">
      {reentryProviders.length > 0 && (
        <p role="alert" className="rounded-md border border-amber-500 p-3 text-sm">
          Previously saved browser-only API keys were removed for safety. Re-enter the key for {reentryProviders.join(", ")} to use or test that provider.
        </p>
      )}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Cloud className="w-4 h-4" />
              Cloud LLM Providers
            </CardTitle>
            <Switch
              checked={cloudSettings.useCloud}
              onCheckedChange={(checked) => setCloudSettings(s => ({ ...s, useCloud: checked }))}
              data-testid="switch-settings-use-cloud"
            />
          </div>
          <CardDescription>
            Enable cloud LLM providers instead of local LM Studio for code generation. Cloud providers may incur costs.
          </CardDescription>
        </CardHeader>
      </Card>

      {cloudSettings.useCloud && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Primary Provider</CardTitle>
              <CardDescription>Choose which provider to use when cloud LLM is enabled.</CardDescription>
            </CardHeader>
            <CardContent>
              <Select
                value={cloudSettings.primaryProvider}
                onValueChange={(v: CloudProvider) => setCloudSettings(s => ({ ...s, primaryProvider: v }))}
              >
                <SelectTrigger data-testid="select-settings-primary-provider">
                  <SelectValue placeholder="Select primary provider" />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PROVIDER_INFO) as CloudProvider[]).map(p => (
                    <SelectItem key={p} value={p}>{PROVIDER_INFO[p].name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {(Object.keys(PROVIDER_INFO) as CloudProvider[]).map(provider => {
            const info = PROVIDER_INFO[provider];
            const config = cloudSettings.providers[provider];
            const Icon = info.icon;
            const testResult = testResults[provider];

            return (
              <Card key={provider}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Icon className="w-4 h-4" />
                      {info.name}
                      {testResult === "success" && <Check className="w-4 h-4 text-green-500" />}
                      {testResult === "error" && <X className="w-4 h-4 text-red-500" />}
                    </CardTitle>
                    <Switch
                      checked={config.enabled}
                      onCheckedChange={(checked) => updateCloudProvider(provider, { enabled: checked })}
                      data-testid={`switch-settings-${provider}-enabled`}
                    />
                  </div>
                  <CardDescription>{info.description}</CardDescription>
                </CardHeader>
                {config.enabled && (
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>API Key</Label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Input
                            type={showApiKeys[provider] ? "text" : "password"}
                            value={config.apiKey}
                            onChange={(e) => updateCloudProvider(provider, { apiKey: e.target.value })}
                             placeholder={config.hasApiKey && !config.apiKey ? "Configured — enter a new key to replace" : `Enter your ${info.name} API key`}
                            className="pr-10"
                            data-testid={`input-settings-${provider}-api-key`}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute right-0 top-0 h-full"
                            onClick={() => toggleApiKeyVisibility(provider)}
                            data-testid={`button-toggle-settings-${provider}-key`}
                          >
                            {showApiKeys[provider] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </Button>
                        </div>
                        <Button
                          variant="outline"
                          onClick={() => testCloudConnection(provider)}
                           disabled={(!config.apiKey && !config.hasApiKey) || testingProvider === provider}
                          data-testid={`button-test-settings-${provider}`}
                        >
                          {testingProvider === provider ? <Loader2 className="w-4 h-4 animate-spin" /> : "Test"}
                        </Button>
                      </div>
                      {info.docsUrl && (
                        <a
                          href={info.docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline flex items-center gap-1"
                          data-testid={`link-${provider}-docs`}
                        >
                          Get API Key <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {testResult === "success" && (
                        <p className="text-xs text-green-600 dark:text-green-400" data-testid={`text-${provider}-test-success`}>
                          Connected successfully. API key is valid.
                        </p>
                      )}
                      {testResult === "error" && testErrorMessages[provider] && (
                        <p className="text-xs text-red-600 dark:text-red-400" data-testid={`text-${provider}-test-error`}>
                          {testErrorMessages[provider]}
                        </p>
                      )}
                    </div>

                    {provider === "custom" && (
                      <div className="space-y-2">
                        <Label>Base URL</Label>
                        <Input
                          value={config.baseUrl || ""}
                          onChange={(e) => updateCloudProvider(provider, { baseUrl: e.target.value })}
                          placeholder="https://your-api-endpoint.com/v1"
                          data-testid="input-settings-custom-base-url"
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Model</Label>
                      {info.models.length > 0 ? (
                        <Select
                          value={config.model || info.models[0]}
                          onValueChange={(v) => updateCloudProvider(provider, { model: v })}
                        >
                          <SelectTrigger data-testid={`select-settings-${provider}-model`}>
                            <SelectValue placeholder="Select a model" />
                          </SelectTrigger>
                          <SelectContent>
                            {info.models.map(m => (
                              <SelectItem key={m} value={m}>{m}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          value={config.model || ""}
                          onChange={(e) => updateCloudProvider(provider, { model: e.target.value })}
                          placeholder="Enter model name"
                          data-testid={`input-settings-${provider}-model`}
                        />
                      )}
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </>
      )}

      <div className="flex justify-end">
        <Button onClick={saveCloudSettings} data-testid="button-save-cloud">
          Save Cloud Settings
        </Button>
      </div>
    </div>
  );
}
