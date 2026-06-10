---
name: Vitest + tsc runner quirks (large repo)
description: How to run the test suite and typecheck reliably in this environment without hangs/OOM.
---

# Vitest runner quirk

There is no `npm test` script; run `npx vitest run` directly (267 test files, ~4400 tests, ~107s clean).

- **Orphaned/overlapping runs hang the suite** on the last worker (hung worker forks + resource contention). Before any run, kill orphans: `pkill -f '[w]orkers/forks'` (bracket pattern so the `pgrep`/`pkill` doesn't self-match). Verify real procs with `pgrep -f '[w]orkers/forks'`.
- **Run in the FOREGROUND to a file**: `npx vitest run > /tmp/out.txt 2>&1`. Foreground survives the bash tool's streaming timeout and keeps running; detached `setsid`/`nohup` runs get KILLED by the env. The default reporter writes the summary to the file when tests complete (before any exit-hang), so the file is reliable.
- Give vitest a big heap: `NODE_OPTIONS=--max-old-space-size=4096`.
- **The `Start application` dev server competes for the same memory cgroup and will OOM (exit 137) even shards at `--maxWorkers=1`.** For a full/sharded run, STOP the dev server first (`pkill -f 'tsx server/index.ts'`), run shards with default/`--maxWorkers=4`, then `restart_workflow` afterward. With the server down, shards run fast and never OOM. Sharding alone (`--shard=N/4`) is NOT enough while the server is up.
- **`server/__tests__/integration/api-endpoints.test.ts` needs the LIVE server on `:5000`** — its `beforeAll` does `fetch(http://localhost:5000/...)`. With the dev server stopped it reports the suite FAILED with all 16 tests skipped (`ECONNREFUSED`). Re-run this one file with the workflow running; it's lightweight and won't OOM even with the server up.

# tsc OOMs without a bigger heap

`npx tsc --noEmit` runs out of memory (heap ~512MB default) on this repo and aborts (exit 134, "Ineffective mark-compacts near heap limit"). Run `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` (exits 0). ~16GB RAM available.

**Editable vs forbidden:** `vitest.config.ts` IS editable (it needs `@`/`@assets` aliases for client tests). NEVER edit `package.json`, `vite.config.ts`, `server/vite.ts`, `drizzle.config.ts`.
