---
name: Test suite execution
description: How to run the vitest suites and build/tsc without timeouts or OOM
---

The client vitest suite (`vitest.client.config.ts`) has ~170+ test files and will
exceed a 2-minute command timeout if run all at once, especially while the
`Start application` dev workflow is also consuming CPU/memory. The server suite
(`vitest.server.config.ts`) is faster (~75s alone) but can also time out when run
in parallel with the client suite.

**How to apply:**
- Run targeted files or shards (`--shard=1/4`) rather than the whole client suite
  in one command.
- `npm run check` (tsc) and `npm run build` need `NODE_OPTIONS="--max-old-space-size=4096"`
  or they OOM.
- `npm run check` reports ~100+ pre-existing type errors (Map/Set downlevelIteration,
  implicit any). The app runs via tsx/Vite so these do NOT block running or building —
  do not treat them as task-blocking bugs.

**Why:** Repeated full-suite runs timed out with no output; sharding and targeted
runs complete reliably. Confirmed the only meaningful failures were stale tests, not
app bugs.
