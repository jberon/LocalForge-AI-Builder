---
name: LM Studio /v1 endpoint requirement
description: Local OpenAI-compatible endpoints (esp. LM Studio) must carry /v1 or builds silently fail with an empty 200; normalize via normalizeLocalEndpoint.
---

# LM Studio /v1 endpoint requirement

**Rule:** Every local OpenAI-compatible endpoint (LM Studio above all, also Ollama) MUST include the `/v1` base path. Wrap any local endpoint with `normalizeLocalEndpoint()` (server/lib/constants.ts) before building an OpenAI client or raw-fetching the API.

**Why:** LM Studio only serves its OpenAI-compatible API under `/v1/*`. If the baseURL is a bare host (e.g. `http://localhost:1234`), the OpenAI SDK calls `/chat/completions` and `/models`, which LM Studio answers with an **empty `200`** and the body "Unexpected endpoint or method. Returning 200 anyway." That is a *silent* failure — no exception, nothing generates. Users routinely paste the bare server address LM Studio displays, so this is the default broken state, not an edge case. It was masked for a long time because the connection/health check hit `/v1/models` (so the UI showed "connected") while the generation path used the raw endpoint.

**How to apply:**
- Apply `normalizeLocalEndpoint()` at every site that constructs a **local** client (`new OpenAI({ baseURL })`) or fetches the LM Studio API directly. The helper is idempotent (already-`/v1` endpoints pass through, trailing slashes trimmed, empty → default), so it is safe to call everywhere.
- Do NOT apply it to the **cloud** path: `createCloudLLMClient` / `CLOUD_ENDPOINTS` already carry version paths, custom-provider URLs are user-supplied in full, and the Replit AI integration uses `AI_INTEGRATIONS_OPENAI_BASE_URL`. `createLLMClient` is local-only.
- When auditing for missed sites, grep for `new OpenAI(` and `baseURL` across `server/` — anything keyed by a user-configured `endpoint`/`settings.endpoint` (not an env URL) is a local site that needs normalization.
