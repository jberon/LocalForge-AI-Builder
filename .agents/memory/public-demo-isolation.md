---
name: Public demo visitor isolation
description: Rules for keeping the published (REPLIT_DEPLOYMENT=1) demo multi-visitor safe while local stays single-user.
---
- New `/api` routes are DENIED in the public demo until added to the allowlist in the public-demo middleware. Only add a route after confirming it cannot read/write another visitor's data or act on the host/operator accounts.
- Any new table holding per-project or per-user data must be reachable only through an owned project id (middleware checks ownership) or carry its own owner scope. Shared cross-project stores (e.g. component memory) must be skipped when an owner scope is active.
- Visitor scope comes from AsyncLocalStorage; work started outside a request has NO scope (trusted, unscoped) — don't start visitor-triggered work from timers without capturing the context.
**Why:** the published app is open to anyone with no sign-in; the user wants people to bring their own models/API keys, never the owner's Replit AI credits.
**How to apply:** when adding routes/tables/background jobs, check public mode behaviour; test with two cookie jars against a prod build (`REPLIT_DEPLOYMENT=1`).
- Project ownership is checked only for the `:id` in the path. Any sub-route that takes a second id (deliverable, entry, task, run, frame…) must verify that child belongs to `:id`, or a visitor can reach others' records through their own project.
- Health probes (`/api/health*`) and cookieless HEAD/asset requests bypass the visitor gate entirely — never rate-limit or DB-touch them, or platform health checks fail.
