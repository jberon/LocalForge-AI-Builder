---
name: Two separate version-history systems (server vs localStorage)
description: LocalForge has TWO unrelated "version history" surfaces backed by different data stores; consolidating is a data-loss-risk change.
---

There are two "version history" entry points in the in-project workspace, backed
by **different, incompatible data stores**:

1. **Header overflow menu → "Version History"** opens `IterationTimeline`
   (`client/src/components/iteration-timeline.tsx`). Server/Postgres-backed via
   `/api/projects/:id/versions` (save / restore / delete). This is the durable,
   real version system.
2. **Activity bar → "Versions" (GitCompare icon)** opens `VersionHistoryPanel`
   (`client/src/components/version-history-panel.tsx`), rendered in
   `home/side-panels.tsx`. **localStorage-only**
   (`localforge-project-versions-<projectId>`) with its own incompatible
   `ProjectVersion` shape, plus a Compare feature the server path lacks.

**Consequence:** a version saved in one surface is invisible in the other — a
genuine UX redundancy, not just a cosmetic duplicate.

**Decision / how to apply:** do NOT silently consolidate these. It requires
choosing a canonical store (recommend the Postgres/server one), a one-time
migration of any localStorage versions, and porting the Compare feature — a
data-loss-risk architectural change. Get explicit user sign-off before doing it;
it is out of scope for routine visual-polish passes.
