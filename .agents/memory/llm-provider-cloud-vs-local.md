---
name: Cloud vs local LLM provider resolution
description: How LocalForge routes LLM calls to cloud (Test Mode / Replit AI) vs local LM Studio, and the silent-break class of bugs to avoid.
---

# Cloud vs local LLM provider

`server/llm-client.ts` has two client factories:
- `createLLMClient(config)` is **unconditionally local**: builds an OpenAI client with `baseURL = config.endpoint` (defaults to local LM Studio) + `LOCAL_API_KEY`. It NEVER consults the cloud provider.
- `createCloudLLMClient(cloudSettings)` builds the cloud client. For provider `"replit"` (Test Mode) it reads credentials ONLY from env vars `AI_INTEGRATIONS_OPENAI_API_KEY` / `AI_INTEGRATIONS_OPENAI_BASE_URL`.
- `getActiveLLMClient(localSettings)` is the cloud-aware entry point: returns `{ client, isCloud, provider }`, using cloud when `isCloudProviderActive()` else falling back to local.

**The silent-break bug class:** Test Mode credentials are NOT present in the frontend-supplied `settings` (they're server-side env vars). So any code path that calls `createLLMClient(config)` with a frontend-derived config will hit local LM Studio even when a cloud provider is active — failing silently for users with no local LM Studio.

**Rule — for any real LLM API call:**
- Acquire the client via `getActiveLLMClient(config)` (or receive a pre-resolved `{client, isCloud}` from the route), never `createLLMClient` directly.
- Resolve the model as: `isCloud ? (getCloudSettings().model || "gpt-4o-mini") : (config.model || "local-model")`. When `isCloud`, the cloud model must WIN over any local override / selectedModel (those name local models absent on the cloud endpoint).
- Skip local-hardware token caps (`getOptimalConfig().lmStudio.contextLength`) when `isCloud`, or cloud generations get needlessly truncated.

**Why:** the shared helpers `generateCompletion()` / `streamCompletion()` used to call `createLLMClient` internally, so every consumer (orchestrator/Dream Team, production-orchestrator, dream-team, generation.service, generate-and-verify, base-orchestrator) silently broke in Test Mode. Fixing the chokepoint (those two helpers) fixes all consumers at once.

**How to apply:** when adding/auditing an LLM call site, grep for `createLLMClient` and bare `"local-model"`. Telemetry-only sites (e.g. `adaptiveTemperatureService.recordOutcome({ model })`) are KEYS, not API params — leave them. `client.models.list()` returns 405 on Replit integration, so short-circuit local model-availability probes when `isCloudProviderActive()`. `speculative-decoding.service.ts` hardcodes `http://localhost:1234/v1` and has no non-test callers (inert).
