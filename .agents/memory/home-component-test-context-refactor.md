---
name: home/* tests stale after props→context refactor
description: Why some client/src/components/home/*.test.tsx fail with "useWorkspace must be used within a WorkspaceProvider" independent of your change.
---

Several components under `client/src/components/home/` were refactored from a
props-based API to reading everything from the `useWorkspace()` hook
(`@/contexts/workspace-context`), but their sibling `*.test.tsx` files were NOT
updated. They still render the component with now-ignored props and no provider,
so they sit RED.

**Symptom:** a `home/*` component test throws `useWorkspace must be used within a
WorkspaceProvider` (or just renders nothing) even though your edit didn't touch
the context usage.

**Why:** the test predates the refactor; the red is pre-existing, not caused by
your change. Confirm with `git diff` that you didn't touch the `useWorkspace()`
call.

**How to apply:** when you edit such a component and its test is red this way,
fix the test rather than reverting your change. Mock the context at module top:
```ts
let mockWorkspace: any;
vi.mock("@/contexts/workspace-context", () => ({ useWorkspace: () => mockWorkspace }));
```
(the `mock`-prefix lets vitest's hoisted factory reference it), set
`mockWorkspace` in `beforeEach` with all destructured fields, and render the
component with NO props. Note `DesktopContentPanel`'s empty-state branches
short-circuit on `isEmpty` before `centerTab`, so to reach the preview/console
branch you must set `displayCode` (or messages/files) non-empty first.

Confirmed instances fixed this way: `home-sidebar.test.tsx`,
`desktop-content-panel.test.tsx`. `desktop-chat-panel.tsx` is still props-based,
so its test does NOT need this.
