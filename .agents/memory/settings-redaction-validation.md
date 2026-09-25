---
name: Redacted settings round trips
description: Why privacy changes need stateful save and upgrade tests rather than isolated payload assertions.
---
Validate credential redaction through save → server refresh → edit → save and through legacy browser-preference upgrades, not only individual GET/POST responses.

**Why:** A blank redacted form field may mean “unchanged,” not “delete.” Independent payload tests missed a custom-provider resave regression, and silently removing browser-only credentials left no recovery path.

**How to apply:** Test the production payload builder with the actual route contract, distinguish omission from explicit replacement, and require visible re-entry guidance for credentials that cannot be confirmed server-side. Keep credentials bound to their intended destination across settings transitions.