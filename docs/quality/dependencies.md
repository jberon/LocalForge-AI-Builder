# Local dependency security audit

This is a private, local package/lockfile review. It did not use a cloud runtime, browser, live service, or application credentials. The audit was run with the configured npm/Replit package registry; advisory results may differ from another registry or scanner, and should be rerun when the advisory feed changes. No secret values or raw audit JSON are included here.

## Scope and baseline

- Reviewed `package.json`, `package-lock.json`, npm's JSON audit, package parentage (`npm ls` and lockfile dependency ranges), and compatible published versions. The initial audit reported **15 vulnerable packages: 0 critical, 6 high, 6 moderate, 3 low**.
- High-severity direct dependency: PostCSS 8.5.15 (`postcss` in devDependencies). High-severity transitive dependencies: brace-expansion 2.1.1 (minimatch via archiver/glob and readdir-glob), browserslist 4.24.2 (autoprefixer and Babel build tooling), form-data 4.0.5 (superagent via supertest and @types/superagent), nanoid 3.3.12 (PostCSS), and undici 7.27.2 (jsdom). These account for the six high-severity *package findings*; multiple advisories can affect each package.
- Every selected replacement falls within the existing parent dependency's declared semver range. No transitive override or blanket major-version upgrade was required.

## Targeted remediation

| Package | Before → locked after | Reason / affected area |
| --- | --- | --- |
| postcss (direct dev dependency) | 8.5.15 → 8.5.28; declared `^8.5.28` | Source-map path traversal in CSS build tooling; also brings nanoid 3.3.19 within major 3. |
| brace-expansion | 2.1.1 → 2.1.7 | Exponential expansion / memory DoS; archive/glob processing. |
| browserslist | 4.24.2 → 4.29.1 | Memory growth and custom-stats handling; CSS/Babel target resolution. Its compatible browser-data subdependencies were refreshed. |
| form-data | 4.0.5 → 4.0.6 | Multipart field-name/filename CRLF injection; superagent/supertest paths. |
| undici | 7.27.2 → 7.30.0 | Multiple proxy, cache, HTTP and WebSocket advisories; jsdom's HTTP client. |

The transitive upgrades remain transitive in the manifest and lockfile (not added as unnecessary top-level runtime dependencies). `drizzle-zod` remains 0.7.1 and Zod remains on major 3 (3.25.76); no schema compatibility change was made. Scripts were not changed.

## Verification and residual risk

- `npm ci --dry-run --ignore-scripts --no-audit --no-fund --omit=optional` completed successfully; the root manifest and lockfile dependency declarations match. This is a lockfile/resolve check, **not** a fresh installed-package or runtime test. Full suite and browser/cloud checks are delegated to the owning agent.
- Final `npm audit --json`: **9 vulnerable packages: 0 critical, 0 high, 6 moderate, 3 low**. The remaining moderate findings are Vitest, @vitest/mocker, @vitest/coverage-v8, DOMPurify, monaco-editor, and qs; low findings are @babel/core, body-parser, and postcss-selector-parser. These were not upgraded because this pass targeted high/critical findings only. Review separately according to exposure and test coverage; npm reports a fix available for each.
- A preliminary `npm update ... --package-lock-only` attempt was blocked by the configured package firewall returning HTTP 404 for the unrelated optional `@tailwindcss/oxide-wasm32-wasi@4.1.18` tarball (including an attempt with `--omit=optional`). The package-management skill successfully resolved the targeted packages through the configured registry instead. No firewall bypass was used. The dry-run above passed with optional packages omitted; a full clean install, especially on another architecture or with all optional packages, has **not** been verified and may encounter that registry-availability issue.