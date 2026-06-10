---
name: macOS local-install launcher (.app / .command)
description: Why the LocalForge Mac launcher needs a .command bootstrap; quarantine / App Translocation / Gatekeeper gotchas.
---

LocalForge ships a double-clickable macOS launcher for non-technical users: an unsigned `LocalForge.app` (custom packed `.icns`) plus `Start LocalForge.command`. The .app executable finds the project as the folder containing the bundle, then `open`s the .command (which runs `setup.sh` on first run, then `npm run dev` in a Terminal window).

## Gotcha: App Translocation
**Rule:** An unsigned, quarantined `.app` that is downloaded + unzipped and launched in place runs from a randomized read-only `/private/var/.../AppTranslocation/` copy, so any `$0`-relative path discovery fails and the app cannot find the project folder.
**Why:** macOS Gatekeeper "path randomization" applies to quarantined apps that have not yet been moved via Finder.
**How to apply:** Keep `Start LocalForge.command` (plain script files are immune to translocation) as the documented FIRST-RUN entry point. Have `setup.sh` (and the .command) clear quarantine with `xattr -dr com.apple.quarantine .` so the .app de-quarantines and works as the everyday icon launcher afterward. The .app's not-found dialog should tell users to run the .command once, NOT "keep it in the folder" (it already is).

## Gotcha: Gatekeeper UX changed
**Rule:** On macOS 15 (Sequoia)+ right-click -> Open no longer bypasses Gatekeeper for unsigned apps; the user must attempt launch, then go to System Settings -> Privacy & Security -> "Open Anyway".
**How to apply:** Document that flow. The old right-click -> Open still helps for script / `.command` files, which is why the .command is the bootstrap.

## Making the .app relocatable (drag to /Applications)
**Rule:** The launcher must NOT rely only on `$0`-relative discovery, or moving `LocalForge.app` to `/Applications` breaks it (the project is back in `~/Downloads/...`).
**How to apply:** `setup.sh` records the project's absolute path to `~/Library/Application Support/LocalForge/project_dir` (Darwin only). The .app launcher tries `$0/../../..` first, then falls back to that saved path, and re-saves on every successful launch. This lets users keep the app in the Dock or Applications like a normal Mac app.

Eliminating the first-run .command entirely would require a paid Apple Developer ID signature + notarization (not done).
