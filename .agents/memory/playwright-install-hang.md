---
name: Playwright browser download hangs npm install
description: Why the LocalForge local setup must skip Playwright's browser download, or `npm install` appears frozen for minutes.
---

`playwright` and `@playwright/test` are in `dependencies` (not devDependencies). Installing them runs Playwright's postinstall, which downloads ~1GB of browser binaries (Chromium/Firefox/WebKit). During the local easy-install (`setup.sh` -> `npm install`) this looks completely frozen for many minutes (observed: a non-technical user stuck ~30 min on "Installing dependencies...").

**Rule:** `setup.sh` sets `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` before `npm install`. Browsers for the optional E2E testing feature are installed on demand via `npm run test:e2e:install` (`playwright install chromium`).
**Why:** The browser download is the long pole and is NOT needed to run LocalForge; it only made the install appear hung.
**How to apply:** Do NOT try to move playwright to devDependencies (package.json is a protected file). Control it via the env var in the setup path. The same var unblocks an already-stuck manual install: `export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1; npm install`.
