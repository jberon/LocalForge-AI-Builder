# Settings round-trip verification

The completion review found a real custom-provider regression after endpoint redaction. The corrected payload omits a blank, redacted endpoint on an unchanged-provider save; the server retains its configured endpoint without returning it to the browser. Explicit empty/null endpoint replacements are rejected. Changing a custom endpoint still requires a fresh key.

Legacy browser-only credentials are removed from persisted preferences with a persistent, provider-specific re-entry notice. They are not represented as configured until confirmed by the server or replaced by a successful save. This is an explicit re-entry path, not automatic migration to the server.

After these corrections:
- Test TypeScript check (including imported application source): passed, zero diagnostics.
- Real-router/payload helper and credential tests: 37 passed across two server files.
- Payload, Cloud tab and provider accordion tests: 17 passed across three client files.
- Whitespace diff check: passed.

These focused checks supersede earlier targeted counts for these files. The last broad suite before this correction passed 5,305 tests; it was not repeated. No new live browser or provider test was performed. The wider qualification gaps in the readiness report remain open.