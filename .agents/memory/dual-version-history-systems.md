---
name: Version history is one server-backed surface
description: LocalForge's version history was consolidated to a single Postgres-backed surface; legacy localStorage is shown read-only.
---

Version history is now a **single canonical surface**: the activity-bar
"Versions" panel (`VersionHistoryPanel`), server/Postgres-backed via
`/api/projects/:id/versions` (list/create/restore/delete). It carries the rich
save form, expandable cards, and Compare. The header overflow "Version History"
menu item just re-points to the same panel (`panels.setPanel('showVersionHistory', true)`).

Restore uses the full-fidelity server endpoint
(`POST /versions/:id/restore`) via `handleRestoreServerVersion` in
`use-project-workspace.tsx`; it sets streaming code from the returned project and
invalidates the project + versions query keys.

Legacy browser-only versions (`localStorage` key
`localforge-project-versions-<projectId>`) are surfaced **read-only** inside the
same panel ("Saved in this browser") with restore-via-legacy-PATCH and delete —
no migration was performed, so nothing is silently lost.

**Why:** the two surfaces previously used incompatible stores so a version saved
in one was invisible in the other. **How to apply:** treat the server/Postgres
store as the source of truth; do not reintroduce a second canonical store. The
old `iteration-timeline.tsx` component was deleted — do not resurrect it.
