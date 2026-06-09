---
name: safeParseJSON returns zod INPUT type
description: Why .default() fields show as optional/undefined at the type level in this repo, and how to fix the resulting tsc errors safely.
---

The repo's `safeParseJSON` (server/lib) and the LLM JSON parse helpers type their
`.data` as the zod **input** type, not the output type. So any field declared with
`z.X().default(...)` reads as optional / possibly-`undefined` at the type level,
even though zod *does* apply the default at runtime.

**Why:** This causes a class of tsc errors (TS18048 "possibly undefined",
TS2322 optional->required) on parsed LLM responses (review findings, analytics
insights, multi-pass plan/review, production-orchestrator, etc.).

**How to apply:** Fix these by defaulting with the schema's OWN default value
(`?? "suggestion"`, `?? []`, `?? false`, `?? true` ...). That keeps the fix
strictly type-only / behavior-preserving — the `??` branch is dead at runtime
because zod already filled the value. Do NOT just cast away the undefined; mirror
the zod default so type and runtime agree.
