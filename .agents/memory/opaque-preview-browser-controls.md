---
name: Opaque preview browser controls
description: Browser-only failures and storage boundaries when isolating generated previews.
---
Treat generated-preview storage isolation and browser interaction permissions as separate requirements.

**Why:** Per-project localStorage keys prevented collisions but did not prevent same-origin generated code from reading other projects. After adopting opaque frames, jsdom CRUD tests still passed while real browser form submission and native confirm dialogs were blocked by sandbox permissions.

**How to apply:** Preserve opaque origins and host-owned, project-scoped storage channels. Check real browser behavior when changing sandbox permissions; allow script-handled forms with restrictive form-action policy, and prefer in-app confirmation controls over native dialogs. Do not treat unit-test persistence or UUID namespaces as proof of browser isolation.

Bind storage grants to the intended document, not only its iframe window.

**Why:** Self-navigation preserves the iframe window identity, and its next load can trigger a wildcard MessagePort transfer to hostile content. The old document's CSP does not secure the replacement document.

**How to apply:** Require proof of a per-document secret before servicing port operations, never disclose the secret in the port grant, and revoke old channels on navigation. Include hostile navigation in browser security checks.