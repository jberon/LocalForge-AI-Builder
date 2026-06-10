---
name: AI thinking-panel reset trap
description: Why consolidating the active-build "AI working" panels must use a hidden-class toggle, not conditional unmount.
---

# Thinking-panel reset trap

`AIThinkingPanel` and `DreamTeamThinkingTab` accumulate their thinking/streaming
history in internal state and **reset it (clear entries) when their `isActive`
prop flips to false**. `AIThinkingPanel` additionally `return null`s when inactive.

**Rule:** When consolidating or wrapping these panels (e.g. a collapsible
"Build activity" card), the detail section that contains them must be hidden with
a CSS `hidden` class while keeping the components **mounted** — never conditionally
unmount (`{open && <Panel/>}`) and never let the wrapper flip their `isActive` off
just because the user collapsed the card.

**Why:** Unmounting (or driving `isActive=false` on collapse) wipes the live
thinking history mid-generation. The user collapses to reduce clutter, re-expands,
and the running build's reasoning feed is gone — a confusing data loss, not just a
visual glitch.

**How to apply:** Keep one `isActive`/generation signal that reflects the *actual*
build state, independent of the collapsed/expanded UI state. Toggle only
visibility (`className={open ? "" : "hidden"}`) for the detail region. It is fine
for the whole card to unmount when the build genuinely ends (`shouldShow` false) —
that matches the panels' own reset-on-end behavior and is not a regression.
