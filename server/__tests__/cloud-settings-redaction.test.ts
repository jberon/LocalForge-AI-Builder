import { afterEach, describe, expect, it } from "vitest";
import { getCloudSettings, getPublicCloudSettings, isCloudProviderActive, setCloudSettings } from "../llm-client";

const originalSettings = getCloudSettings();
const sentinel = "sentinel-cloud-credential-never-send";

afterEach(() => {
  setCloudSettings({ provider: "none" });
  setCloudSettings(originalSettings);
});

describe("cloud settings credential redaction", () => {
  it("returns a configured flag and never serializes the credential", () => {
    setCloudSettings({ provider: "openai", apiKey: sentinel, model: "gpt-test", customEndpoint: `https://example.test/?key=${sentinel}` });
    const publicSettings = getPublicCloudSettings();
    expect(publicSettings).toEqual({
      provider: "openai", model: "gpt-test",
      temperature: undefined, hasApiKey: true,
    });
    expect(JSON.stringify(publicSettings)).not.toContain(sentinel);
    expect(publicSettings).not.toHaveProperty("customEndpoint");
    expect(isCloudProviderActive()).toBe(true);
  });

  it("preserves a saved credential when the same provider is posted without one or with a mask", () => {
    setCloudSettings({ provider: "openai", apiKey: sentinel });
    setCloudSettings({ provider: "openai", model: "new-model" });
    expect(getCloudSettings().apiKey).toBe(sentinel);
    setCloudSettings({ provider: "openai", apiKey: "********" });
    expect(getCloudSettings().apiKey).toBe(sentinel);
    setCloudSettings({ provider: "openai", apiKey: "" });
    expect(getCloudSettings().apiKey).toBe(sentinel);
  });

  it("never transfers the saved credential or a mask to another provider", () => {
    setCloudSettings({ provider: "openai", apiKey: sentinel });
    setCloudSettings({ provider: "anthropic", apiKey: "********" });
    expect(getCloudSettings().apiKey).toBeUndefined();
    expect(getPublicCloudSettings().hasApiKey).toBe(false);
    setCloudSettings({ provider: "anthropic", apiKey: "replacement-sentinel" });
    expect(getCloudSettings().apiKey).toBe("replacement-sentinel");
  });

  it("keeps a custom endpoint on same-provider edits without exposing it to GET", () => {
    const endpoint = `https://example.test/v1?token=${sentinel}`;
    setCloudSettings({ provider: "custom", apiKey: sentinel, customEndpoint: endpoint });
    setCloudSettings({ provider: "custom", model: "updated" });
    expect(getCloudSettings().customEndpoint).toBe(endpoint);
    expect(JSON.stringify(getPublicCloudSettings())).not.toContain(sentinel);
    setCloudSettings({ provider: "openai" });
    expect(getCloudSettings().customEndpoint).toBeUndefined();
  });

  it("does not carry a custom key to a changed endpoint without a fresh key", () => {
    setCloudSettings({ provider: "custom", apiKey: sentinel, customEndpoint: "https://trusted.example/v1" });
    setCloudSettings({ provider: "custom", customEndpoint: "https://attacker.example/v1" });
    expect(getCloudSettings().apiKey).toBeUndefined();
    setCloudSettings({ provider: "custom", apiKey: "fresh-sentinel", customEndpoint: "https://new.example/v1" });
    expect(getCloudSettings().apiKey).toBe("fresh-sentinel");
  });
});