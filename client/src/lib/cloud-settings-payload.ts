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

export const CLOUD_REENTRY_KEY = "localforge-cloud-key-reentry";
const PROVIDERS = ["openai", "anthropic", "google", "groq", "together", "custom"];

export function pendingCloudKeyReentry(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(CLOUD_REENTRY_KEY) || "[]");
    return Array.isArray(value) ? value.filter((provider): provider is string => PROVIDERS.includes(provider)) : [];
  } catch {
    return [];
  }
}

// Only provider names are persisted: never write a removed key into the notice.
export function rememberLegacyCloudKeys(value: {
  primaryProvider?: string;
  apiKey?: string;
  providers?: Record<string, { apiKey?: string }>;
}): string[] {
  const pending = new Set(pendingCloudKeyReentry());
  for (const provider of PROVIDERS) {
    if (value.providers?.[provider]?.apiKey || (value.primaryProvider === provider && value.apiKey)) {
      pending.add(provider);
    }
  }
  const result = [...pending];
  if (result.length) localStorage.setItem(CLOUD_REENTRY_KEY, JSON.stringify(result));
  return result;
}

export function confirmCloudKey(provider: string): string[] {
  const pending = pendingCloudKeyReentry().filter(name => name !== provider);
  if (pending.length) localStorage.setItem(CLOUD_REENTRY_KEY, JSON.stringify(pending));
  else localStorage.removeItem(CLOUD_REENTRY_KEY);
  return pending;
}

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
    // A blank input means "keep the already-saved custom endpoint". Never
    // roundtrip the endpoint URL, which may contain credentials.
    ...(settings.primaryProvider === "custom" && config.baseUrl?.trim()
      ? { customEndpoint: config.baseUrl.trim() } : {}),
  };
}

// Migrate old browser preferences that contained plaintext provider keys.
// The server is authoritative for whether the active provider has a key.
export function stripCloudSecrets<T extends {
  useCloud: boolean;
  primaryProvider: string;
  providers: Record<string, { apiKey: string; hasApiKey?: boolean; baseUrl?: string; enabled?: boolean; model?: string; provider?: string }>;
}>(settings: T, confirmedProvider?: string): T {
  // Allowlist both levels: legacy GETs were merged into the preferences object,
  // including secret-bearing top-level customEndpoint and provider URL fields.
  const allowedProviders = new Set(PROVIDERS);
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
          hasApiKey: settings.useCloud === true && confirmedProvider === provider && primaryProvider === provider,
          baseUrl: "",
        },
      ])),
  } as unknown as T;
}