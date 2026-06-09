---
name: tsc type-check debt vs runtime
description: Why `npm run check` shows hundreds of errors but the app builds and runs fine
---

`npm run check` (`tsc --noEmit`) reports a large backlog of type errors
(hundreds), but the app builds and runs cleanly anyway.

**Why:** The dev server (`tsx server/index.ts`) and the production build
(`script/build.ts` via esbuild) both transpile TypeScript *without type-checking*.
They strip types and emit JS regardless of `tsc` errors. So `tsc` errors are a
static-analysis / code-health signal, NOT a build or runtime blocker.

**How to apply:**
- Do not treat `npm run check` failures as release/download blockers on their own.
  Verify the build (`npm run build`) and runtime logs instead.
- `tsconfig.json` must keep a `target` (es2020+). Without it, tsc defaults low and
  emits ~70 spurious TS2802 "downlevelIteration" errors on Map/Set iteration that
  have zero runtime meaning. Changing `target` only affects type-checking
  (noEmit), never the esbuild runtime output.
- Clearing the incremental cache (`rm node_modules/typescript/tsbuildinfo`) is
  required to get an accurate full error count; a stale cache shows only a partial
  tail.
