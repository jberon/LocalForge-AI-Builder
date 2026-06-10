---
name: Landing generation & project creation
description: Pitfall when starting code generation from an entry point — never pre-create a project; pass projectIdOverride when chaining handlers in one invocation.
---

# Starting generation must not pre-create a project

**Rule:** Generation entry points (the landing prompt's `onGenerate`, etc.) must NOT call
`createProject()` themselves before invoking a generation handler. The downstream handlers
(`handleSendMessage`, `handleCreatePlan`, `handlePlanModeGenerate`) already create a project
when `activeProjectId` is null. Pre-creating one causes a **double-project race**.

**Why:** After `createProject()` + `setActiveProjectId(id)`, the React state has NOT re-rendered
yet within the same async call. A handler called immediately after (e.g. via `setTimeout` or
`await`) still closes over the stale `activeProjectId === null`, so it creates a SECOND project
and builds into it — leaving the first, user-visible project empty. Symptom reported by users:
"it's not building anything" (generation actually ran, but into a stranded hidden project).

**How to apply:**
- New "start build" entry points: just call the generation handler with the prompt. Let the
  handler own project creation.
- When chaining one generation handler into another inside the SAME invocation (e.g. the
  plan→build fallback when a plan yields zero tasks), pass the freshly created `projectId`
  explicitly via the handler's `projectIdOverride` parameter. Do NOT rely on `activeProjectId`
  — it is still stale in that closure. `handleSendMessage`'s 7th param is `projectIdOverride`;
  its type in the consuming hook's params must include it.
