---
name: Quality qualification isolation boundary
description: Why broad quality checks must separate unit, disposable database and live browser evidence.
---
Do not run legacy live integration/browser suites against the normal workspace server. Use disposable storage and synthetic projects; mocked browser results are not durable end-to-end evidence.

**Why:** Some existing live tests mutate whichever server occupies port 5000, and the application can execute generated dependencies and background provider work. Node socket interception is a test guard, not an operating-system sandbox.

**How to apply:** Verify fixture isolation before running live journeys, report missing outbound isolation explicitly, and keep unit, real PostgreSQL, intercepted browser and live-provider results separate.