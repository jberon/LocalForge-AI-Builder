---
name: Business Hub parallel executive dispatch
description: Invariant for how Business Hub runs per-phase executive LLM calls
---

In a Business Hub phase, executive LLM calls are dispatched in parallel
(`Promise.all`), but their **results must be processed sequentially** in a
follow-up loop.

**Why:** Budget accounting (`budgetSpent` / `budgetRemaining`) is accumulated and
capped per executive against the remaining budget. If result processing were also
parallelized, concurrent reads/writes of the running budget would race and could
overspend. Keeping the LLM calls parallel (the slow part) while serializing the
mutation/persistence (the cheap part) gives the latency win without the race.

**How to apply:** If you touch the phase loop, never move budget mutation,
`storage.update*`, or strategy updates into the parallel `.map`. Also: a single
executive's LLM failure must stay isolated (logged + skipped) and not abort the
whole phase.
