---
name: Vitest + tsc runner quirks (large repo)
description: How to run the test suite and typecheck reliably in this environment without hangs/OOM.
---

# Vitest runner quirk

There is no `npm test` script; run `npx vitest run` directly (267 test files, ~4400 tests, ~107s clean).

- **Orphaned/overlapping runs hang the suite** on the last worker (hung worker forks + resource contention). Before any run, kill orphans: `pkill -f '[w]orkers/forks'` (bracket pattern so the `pgrep`/`pkill` doesn't self-match). Verify real procs with `pgrep -f '[w]orkers/forks'`.
- **Run in the FOREGROUND to a file**: `npx vitest run > /tmp/out.txt 2>&1`. Foreground survives the bash tool's streaming timeout and keeps running; detached `setsid`/`nohup` runs get KILLED by the env. The default reporter writes the summary to the file when tests complete (before any exit-hang), so the file is reliable.
- Give vitest a big heap: `NODE_OPTIONS=--max-old-space-size=4096`.

# tsc OOMs without a bigger heap

`npx tsc --noEmit` runs out of memory (heap ~512MB default) on this repo and aborts (exit 134, "Ineffective mark-compacts near heap limit"). Run `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` (exits 0). ~16GB RAM available.

**Editable vs forbidden:** `vitest.config.ts` IS editable (it needs `@`/`@assets` aliases for client tests). NEVER edit `package.json`, `vite.config.ts`, `server/vite.ts`, `drizzle.config.ts`.
