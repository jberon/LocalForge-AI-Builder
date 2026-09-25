type ProviderConfig = {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  enabled: boolean;
};

type CloudSettingsSelection<P extends string> = {
  useCloud: boolean;
  primaryProvider: P;
  providers: Record<P, ProviderConfig>;
};

// The server stores one active provider, not the browser's multi-provider form.
// Omit an empty key: the server retains the saved key for the same provider.
export function toCloudSettingsPayload<P extends string>(settings: CloudSettingsSelection<P>) {
  if (!settings.useCloud) return { provider: "none" };
  const config = settings.providers[settings.primaryProvider];
  if (!config.enabled) throw new Error("Enable the selected cloud provider before saving");
  return {
    provider: settings.primaryProvider,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    model: config.model,
    customEndpoint: settings.primaryProvider === "custom" ? config.baseUrl : undefined,
  };
}

// Migrate old browser preferences that contained plaintext provider keys.
// The server is authoritative for whether the active provider has a key.
export function stripCloudSecrets<T extends {
  useCloud: boolean;
  primaryProvider: string;
  providers: Record<string, { apiKey: string; hasApiKey?: boolean; baseUrl?: string; enabled?: boolean; model?: string; provider?: string }>;
}>(settings: T): T {
  // Allowlist both levels: legacy GETs were merged into the preferences object,
  // including secret-bearing top-level customEndpoint and provider URL fields.
  const allowedProviders = new Set(["openai", "anthropic", "google", "groq", "together", "custom"]);
  const primaryProvider = allowedProviders.has(settings.primaryProvider) ? settings.primaryProvider : "openai";
  return {
    useCloud: settings.useCloud === true,
    primaryProvider,
    providers: Object.fromEntries(Object.entries(settings.providers)
      .filter(([provider, config]) => allowedProviders.has(provider) && config && typeof config === "object")
      .map(([provider, config]) => [
        provider,
        {
          provider,
          enabled: config.enabled === true,
          model: typeof config.model === "string" ? config.model : undefined,
          apiKey: "",
          hasApiKey: settings.useCloud === true && primaryProvider === provider && !!(config.apiKey || config.hasApiKey),
          baseUrl: "",
        },
      ])),
  } as unknown as T;
}