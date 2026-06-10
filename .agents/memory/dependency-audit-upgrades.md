---
name: Dependency audit upgrades (drizzle, audit-fix, residual vulns)
description: How dependency security vulns were cleared without breaking the app, and the pins that must hold.
---

Clearing `npm audit` vulns on this repo without breaking it.

# What works

- **`npm audit fix` (non-breaking) first.** It only edits `package-lock.json`
  (package.json ranges untouched) and cleared the criticals + most highs via
  in-range bumps (vite, vitest, rollup, undici, path-to-regexp, qs, picomatch…).
- **drizzle-orm must be `^0.45.2`+** to clear the SQL-identifier-injection HIGH.
  This is the ONE intentional `package.json` change; do it via the package
  manager (installLanguagePackages), never by hand-editing package.json.

# The pin that must hold: drizzle-zod `^0.7.1`

**Rule:** keep `drizzle-zod` at `^0.7.1` while the repo is on zod v3 (`^3.25`).
**Why:** `drizzle-zod` 0.8.x emits **zod-v4-shaped** types that are incompatible
with zod v3, which breaks `tsc --noEmit`. 0.7.1's peers (`zod>=3`,
`drizzle-orm>=0.36`) satisfy drizzle-orm 0.45.x and keep tsc clean.
**How to apply:** if you bump drizzle-orm again, do NOT also jump drizzle-zod to
0.8.x unless the repo has migrated to zod v4. Re-run `tsc --noEmit` after any
drizzle/zod change — type breakage is silent until typecheck.

# Residual vulns that are accepted

After the above: **0 critical, 0 high, 2 moderate.** The 2 moderate are
`dompurify` bundled *inside* `monaco-editor`; there is no upstream fix even in
the latest monaco. Accepted (monaco-internal, not reachable as a general sink).

# Dev-only vs prod triage

vite / rollup / vitest are dev/build-only and do NOT ship in the prod bundle
(`dist/index.cjs` contains them only as string literals). `jsdom` CAN load at
prod runtime via the render-check child-process worker, but its undici was
bumped, so the high there is cleared too.
