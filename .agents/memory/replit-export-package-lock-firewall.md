---
name: Replit-exported package-lock points at internal package mirror
description: Why npm install fails with ENOTFOUND on a downloaded Replit project off-platform, and the fix.
---

A project downloaded/exported from Replit ships a `package-lock.json` whose every `resolved` URL points at `http://package-firewall.replit.local/npm/...` — Replit's internal package mirror, which only resolves inside Replit's network. Running `npm install` off-platform fails every fetch with `ENOTFOUND package-firewall.replit.local` and just retries, so it looks "stuck"/frozen (not a slow download).

**Fix:** rewrite the host in the lock file to the public registry, then install:
`sed -i '' 's#http://package-firewall.replit.local/npm/#https://registry.npmjs.org/#g' package-lock.json` (BSD/macOS; GNU sed uses `-i` with no `''`). The `/npm/<pkg>/-/<file>.tgz` path maps 1:1 to `registry.npmjs.org/<pkg>/-/<file>.tgz`, and the `integrity` hashes still match (same tarball), so npm verification passes. Deleting `package-lock.json` also works but drops version pinning.

**Why not just edit the committed lock file:** on Replit, npm is pointed at the firewall mirror on purpose; committing public URLs could break Replit dev/deploy fetches. So fix it only on the user's machine at setup time — `setup.sh` does this, guarded by a `grep` for the firewall host.

**How to apply:** Any "easy local install" path for a Replit-exported app must sanitize `package-lock.json` before `npm install`. This is a separate failure from the Playwright browser-download hang — both can masquerade as a frozen install; check the npm debug log (`~/.npm/_logs/*-debug-0.log`) to tell them apart (ENOTFOUND firewall vs. silent browser download).
