import { beforeEach, describe, expect, it } from "vitest";
import {
  CLOUD_REENTRY_KEY, confirmCloudKey, pendingCloudKeyReentry,
  rememberLegacyCloudKeys, stripCloudSecrets, toCloudSettingsPayload,
} from "./cloud-settings-payload";

const sentinel = "sentinel-browser-key-only-in-post";
const selection = {
  useCloud: true,
  primaryProvider: "openai" as "openai" | "custom",
  providers: {
    openai: { apiKey: sentinel, model: "gpt-test", enabled: true },
    custom: { apiKey: "", model: "custom-model", baseUrl: "https://example.test/v1", enabled: true },
  },
};

describe("cloud settings server payload", () => {
  beforeEach(() => localStorage.removeItem(CLOUD_REENTRY_KEY));
  it("selects local mode without sending a credential", () => {
    expect(toCloudSettingsPayload({ ...selection, useCloud: false })).toEqual({ provider: "none" });
  });

  it("sends the selected cloud provider and only its newly entered key", () => {
    expect(toCloudSettingsPayload(selection)).toEqual({
      provider: "openai", apiKey: sentinel, model: "gpt-test",
    });
    expect(toCloudSettingsPayload({ ...selection, primaryProvider: "custom" })).toEqual({
      provider: "custom", model: "custom-model", customEndpoint: "https://example.test/v1",
    });
  });

  it("omits a blank key so the server can retain its existing credential", () => {
    const settings = {
      ...selection,
      providers: { ...selection.providers, openai: { apiKey: "", model: "updated", enabled: true } },
    };
    expect(toCloudSettingsPayload(settings)).not.toHaveProperty("apiKey");
  });

  it("does not activate a disabled primary provider", () => {
    const settings = {
      ...selection,
      providers: { ...selection.providers, openai: { ...selection.providers.openai, enabled: false } },
    };
    expect(() => toCloudSettingsPayload(settings)).toThrow("Enable the selected cloud provider");
  });

  it("removes historical cached keys and sensitive custom URLs without mutating draft input", () => {
    const cleaned = stripCloudSecrets({
      ...selection,
      apiKey: "sentinel-legacy-top-level",
      customEndpoint: `https://legacy.example/?token=${sentinel}`,
      unrelated: { secret: sentinel },
      providers: {
        ...selection.providers,
        openai: { ...selection.providers.openai, baseUrl: `https://legacy.example/?token=${sentinel}` },
        custom: { ...selection.providers.custom, apiKey: "sentinel-other-key", baseUrl: `https://example.test/?key=${sentinel}` },
      },
    });
    expect(JSON.stringify(cleaned)).not.toContain(sentinel);
    expect(JSON.stringify(cleaned)).not.toContain("sentinel-other-key");
    expect(JSON.stringify(cleaned)).not.toContain("sentinel-legacy-top-level");
    expect(cleaned.providers.openai).toHaveProperty("hasApiKey", false);
    expect(cleaned.providers.custom).toHaveProperty("hasApiKey", false);
    expect(cleaned.providers.custom.baseUrl).toBe("");
    expect(cleaned.providers.openai.baseUrl).toBe("");
    expect(cleaned).not.toHaveProperty("customEndpoint");
    expect(cleaned).not.toHaveProperty("unrelated");
    expect(selection.providers.openai.apiKey).toBe(sentinel);
  });

  it("omits a redacted custom endpoint on reload and retains a confirmed provider flag", () => {
    const form = { ...selection, primaryProvider: "custom" as const, providers: {
      ...selection.providers, custom: { ...selection.providers.custom, apiKey: sentinel },
    } };
    const cleaned = stripCloudSecrets(form, "custom");
    expect(cleaned.providers.custom).toHaveProperty("hasApiKey", true);
    expect(toCloudSettingsPayload(cleaned)).toEqual({ provider: "custom", model: "custom-model" });
  });

  it("records lost legacy key providers until the server confirms a key or the user re-enters it", () => {
    const legacy = {
      ...selection,
      providers: { ...selection.providers, custom: { ...selection.providers.custom, apiKey: "another-sentinel" } },
    };
    expect(rememberLegacyCloudKeys(legacy)).toEqual(["openai", "custom"]);
    const cleaned = stripCloudSecrets(legacy);
    expect(JSON.stringify(cleaned)).not.toContain(sentinel);
    expect(cleaned.providers.openai).toHaveProperty("hasApiKey", false); // server has not confirmed it
    expect(pendingCloudKeyReentry()).toEqual(["openai", "custom"]);
    // A missing server key does not clear the re-entry notice on reload.
    expect(pendingCloudKeyReentry()).toContain("custom");
    expect(confirmCloudKey("openai")).toEqual(["custom"]);
    expect(confirmCloudKey("custom")).toEqual([]);
    expect(localStorage.getItem(CLOUD_REENTRY_KEY)).toBeNull();
  });
});