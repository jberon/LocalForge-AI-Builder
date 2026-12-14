import { describe, expect, it } from "vitest";
import { isReplitIntegrationAvailable } from "../llm-client";

const keys = {
  AI_INTEGRATIONS_OPENAI_API_KEY: "present",
  AI_INTEGRATIONS_OPENAI_BASE_URL: "https://example.invalid/v1",
};

describe("Replit AI credits on a published deployment", () => {
  it("offers Test Mode in the workspace when the integration is configured", () => {
    expect(isReplitIntegrationAvailable({ ...keys })).toBe(true);
  });

  it("never offers the owner's Replit AI credits on a published deployment", () => {
    expect(isReplitIntegrationAvailable({ ...keys, REPLIT_DEPLOYMENT: "1" })).toBe(false);
  });

  it("is unavailable without the integration", () => {
    expect(isReplitIntegrationAvailable({})).toBe(false);
  });
});
