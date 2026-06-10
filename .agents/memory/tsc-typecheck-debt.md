---
name: tsc type-check vs runtime independence
description: tsc passes with a big heap; why the build/runtime are independent of tsc either way.
---

`NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` exits **0 (clean)** on
this repo (verified 2026-06-10). Without a bigger heap it OOMs (exit 134,
"Ineffective mark-compacts near heap limit"), which can also produce a partial,
misleading error tail — do not trust a count from an OOM'd run. (An older note
here claimed "hundreds of errors"; that was a stale/partial-OOM artifact, not the
current state.)

**Build/runtime are independent of tsc either way.** The dev server
(`tsx server/index.ts`) and the production build (esbuild) both transpile
TypeScript *without type-checking* — they strip types and emit JS regardless of
`tsc` results.

**How to apply:**
- Always run tsc with the 6144 heap to get an accurate result; treat a non-zero
  exit at the default heap as "ran out of memory", not "has errors".
- `tsconfig.json` must keep a `target` (es2020+). Without it, tsc defaults low and
  emits ~70 spurious TS2802 "downlevelIteration" errors that have zero runtime
  meaning. `target` only affects type-checking (noEmit), never esbuild output.
- Clear the incremental cache (`rm node_modules/typescript/tsbuildinfo`) for an
  accurate full count; a stale cache shows only a partial tail.
