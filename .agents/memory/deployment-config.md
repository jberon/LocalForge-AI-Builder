---
name: Deployment config (target + NODE_ENV gotcha)
description: How LocalForge must be deployed and the NODE_ENV trap that serves a blank UI.
---

# The NODE_ENV trap (must-fix before publishing)

`server/index.ts` only calls `serveStatic(app)` when `process.env.NODE_ENV === "production"`.
The prod bundle has NO Vite dev server, so if `NODE_ENV` is not `"production"` at
runtime the deployed app serves the API but **no frontend** (blank/404 UI).

**Rule:** the `[deployment].run` command MUST set NODE_ENV=production. Use
`["npm","run","start"]` (the `start` script is `NODE_ENV=production node dist/index.cjs`),
NOT a bare `["node","./dist/index.cjs"]`.
**Why:** a bare node run leaves NODE_ENV unset → serveStatic is skipped.

# Deployment target: Reserved VM, not Autoscale

**Use `deploymentTarget: "vm"`.** This app has long-running SSE generations (Deep
Build streams for minutes, up to 10-30 min) and always-on background loops
(Autopilot, Business Hub multi-phase). Autoscale caps request duration and scales
to zero, which cuts off long generations and stops background work. VM keeps the
process always running.

# LLM in production (already correct)

No local LM Studio exists in the cloud. `llm-client.ts` auto-enables provider
`"replit"` (Test Mode, gpt-4o-mini) whenever `AI_INTEGRATIONS_OPENAI_*` env vars
are present, so generation works out of the box on the deployment. Local LM Studio
is only the fallback when no cloud provider is active.

# Production build OOMs at default heap in this workspace

`npm run build` (tsx script/build.ts → vite client build + esbuild server bundle)
OOMs (`Reached heap limit Allocation failed`, exit 134) in the constrained Replit
workspace — it dies right after "modules transformed" during chunk rendering at
~512MB. Re-run with a bigger heap: `NODE_OPTIONS=--max-old-space-size=4096 npm run build`
(completes in seconds, `dist/index.cjs` ~3.6mb). The build itself is fine; this is
purely the workspace memory cap. Same family as the tsc/vitest heap quirks.

# Misc

Production smoke tests must run the compiled CommonJS bundle, not only the development server.

**Why:** ESM-only module resolution can survive Vite/tsx development and even compile successfully, then fail on production startup. Compiler packages also locate runtime assets relative to their installed package directories.

**How to apply:** Guard ESM module-location APIs for CommonJS, preserve compiler packages as external dependencies, and check the compiled server's root HTTP response after changing runtime imports.

- LocalForge's own server does NOT use express-session / SESSION_SECRET (those
  only appear in code it *generates* for users). No session secret needed in prod.
- If the published app gets its own separate database, run `npm run db:push`
  against it or queries fail with "relation does not exist".
