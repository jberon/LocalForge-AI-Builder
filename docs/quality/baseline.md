# Quality baseline (2026-09-25)

Executed sequentially; raw unsanitized terminal output is kept **only** under `/tmp/quality-{source-tsc,tests-tsc,build,client,server,shared}.log` (do not commit raw logs). No live-server, browser, or real-database integration tests were run. Other audit work was modifying files concurrently, so this is a snapshot, not a frozen commit baseline.

| Command | Result |
| --- | --- |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run check` | Pass. Initial plain `npm run check` aborted with Node's default ~512 MiB heap (exit 134); CI now sets 4096 MiB for typechecks. |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run check:tests` | Fail (exit 2): **55 TypeScript errors in 15 test files**, listed below. |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run build` | Pass; existing CSS/PostCSS and bundle-size notices and 3 esbuild warnings (two CJS `import.meta`, one `require.resolve("esbuild")`). |
| `npm run test:client` | Fail: **164 passed / 11 failed files**, **940 passed / 43 failed tests** (175 files, 983 tests). |
| `npm run test:server` | Pass: **245 files / 4,127 tests**. |
| `npm run test:shared` | Pass: **5 files / 120 tests**. |

The first server attempts had false harness failures: Supertest supplies nested normalized socket arguments and connects to a newly bound ephemeral server before its asynchronous `listening` event. The network guard now unwraps those arguments and registers bound ports immediately. The final server run has zero blocked sockets and zero test failures. An independently added isolated-PostgreSQL qualification file refused to run without its private database; `server/__tests__/quality-db/**` is now excluded from normal units (as are the two hardcoded live-server files). Do not treat those intentional exclusions as passing integration coverage.

## Client failures (43)

- `App.test.tsx`: renders with all providers.
- `contexts/experience-level-context.test.tsx`: shows beginner features at beginner level.
- `pages/home.test.tsx`: renders without crashing; shows HomeNoProject when no project is selected.
- `pages/settings.test.tsx`: renders without crashing; shows settings title; shows description text; shows back to home button; navigates home when back button clicked; renders all tab triggers; renders tab content components.
- `components/home/activity-bar.test.tsx`: renders home button; renders file explorer button; calls setActiveProjectId when home is clicked; calls togglePanel when file explorer is clicked; shows connected indicator when LLM is connected; shows reconnect button when disconnected; renders theme toggle.
- `components/home/home-no-project.test.tsx`: renders home screen; renders command palette; shows settings dialog when showHomeSettings is true; hides settings dialog when showHomeSettings is false.
- `components/home/mobile-home-screen.test.tsx`: renders without crashing; renders new blank project button; calls onCreateProject when new project button clicked; renders prompt textarea; shows no projects message when empty; shows welcome greeting when no projects; shows connection status.
- `components/home/side-panels.test.tsx`: renders without crashing; shows file explorer sheet when open; shows database explorer sheet when open; shows no files message when no generated files.
- `components/mobile/mobile-chat-view.test.tsx`: shows error recovery when there is an error.
- `components/publishing/deploy-tab.test.tsx`: shows publish button when not published; disables publish when no files.
- `components/sidebar/sidebar-footer-actions.test.tsx`: renders health dashboard; renders settings dialog; renders version number; renders check for updates button; renders database button when handler provided; renders analytics button when handler provided; shows author credit.

Most component failures report missing context providers (`Workspace`, `ExperienceLevel`, `Generation`, `HomePanels`, `PromptQueue` or QueryClient); others are assertion/render mismatches (including publish button and error boundary). These are test/application baseline failures, not network guard errors. Paths above are relative to `client/src/`.

## Test TypeScript failures (55)

Paths below are relative to the repository root; numbers are line positions and TypeScript diagnostic codes. Full messages remain in `/tmp/quality-tests-tsc.log`.

| File | Errors |
| --- | --- |
| `client/src/components/analytics/nl-query-bar.test.tsx` | 13, 18, 23: TS2322 |
| `client/src/components/home/activity-bar.test.tsx` | 40, 45, 50, 56, 62, 72: TS2559; 67: TS2322 |
| `client/src/components/settings/connection-tab.test.tsx` | 7: TS2741 |
| `client/src/pages/analytics.test.tsx` | 100, 105, 111, 116, 121, 129, 153: TS2741 |
| `server/lib/event-bus.test.ts` | 79, 84, 112, 389, 416: TS2345 |
| `server/routes/__tests__/analytics.test.ts` | 35: TS2554 |
| `server/routes/__tests__/generation-index.test.ts` | 266, 285, 304, 323: TS2345 |
| `server/routes/__tests__/snapshots.test.ts` | 16: TS2339 |
| `server/services/__tests__/figma-import.service.test.ts` | 6: TS2416 |
| `server/services/__tests__/generation-metrics.test.ts` | 22, 23: TS2556 |
| `server/services/__tests__/generation-retry.test.ts` | 186: TS2345 |
| `server/services/agent-queue/__tests__/job-persistence.test.ts` | 77, 81, 93, 120, 145, 160: TS18047 |
| `server/services/event-subscribers.test.ts` | 26, 32, 39, 46: TS2348; 92: TS2554 |
| `server/services/orchestrator/__tests__/base-orchestrator.test.ts` | 85, 122, 135, 148, 158, 182, 195, 205: TS2345 |
| `server/services/orchestrator/__tests__/enhanced-ops.test.ts` | 132, 146, 147: TS2345 |

Coverage was **not** run for this baseline; there is no measured coverage percentage or threshold to report.

## Follow-up after test fixture/type corrections (same date)

Only failing test fixtures/assertions were updated to match current provider boundaries and UI behavior; no application assertions were disabled. Raw follow-up output is in `/tmp/quality-{client-affected,client-affected2,client-settings,client-final,tests-tsc-after,tests-tsc-final,coverage}.log`. The failing files were rerun in targeted client groups, followed sequentially by the full client suite, test TypeScript check and coverage runner. The targeted final settings run passed (7/7); other targeted groups passed after fixture correction.

| Command | Result |
| --- | --- |
| `npm run test:client` | **176/176 files, 987/987 tests passed** (new tests were added concurrently). |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run check:tests` | **Pass; 0 TypeScript diagnostics**. |
| `npm run test:coverage` | **Pass**: client 176 files/987 tests, server 245 files/4,130 tests, shared 5 files/120 tests. This was a separate sequential verification, not a live-server test. |

Measured V8 totals (all source files included, including untested files; reports at `coverage/{client,server,shared}`):

| Suite | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| Client | 20.05% | 16.82% | 17.20% | 21.02% |
| Server | 54.37% | 42.95% | 58.41% | 55.17% |
| Shared | 81.00% | 76.00% | 9.61% | 81.52% |

These are observed baseline percentages, **not enforced thresholds**. Particularly low function coverage in shared includes schema declarations and zero-coverage entries; review the JSON/HTML reports before interpreting or setting any gates. Coverage output is a local generated artifact, not committed source.

## Final infrastructure gates (same date)

After this measurement, the four coverage metric floors were set per suite (client 20/16/17/21, server 54/42/58/55, shared 81/76/9/81; order statements/branches/functions/lines). Each is floored from its observed V8 total above, not inferred from test count. The existing coverage JSON was checked against all twelve floors without re-running broad suites. CI additionally gates critical production dependency advisories; `npm audit --omit=dev --audit-level=critical` returned exit 0 while the full production-dependency audit recorded **13 advisories (2 low, 6 moderate, 5 high, 0 critical)**. The five high findings must be triaged and fixed before raising the gate to high, not silently ignored. No dependency upgrades were made.

Following concurrent cloud caller changes, `NODE_OPTIONS=--max-old-space-size=4096 npm run check` and `NODE_OPTIONS=--max-old-space-size=4096 npm run build` both passed again; raw logs are `/tmp/quality-source-tsc-final.log` and `/tmp/quality-build-final.log`. The build still emits three esbuild warnings; source typechecking has zero diagnostics. The new separate disposable PostgreSQL CI job was inspected against its isolation checks but not executed as part of this final verification.

## Final combined verification after local-access, SQL route and dependency changes (same date)

Executed sequentially against the combined workspace, without a live server or browser. Raw output remains outside the repository in `/tmp/quality-{coverage,source-tsc,tests-tsc,build}-combined.log`; production audit JSON is in `/tmp/quality-audit-combined.json`.

| Command | Result |
| --- | --- |
| `npm run test:coverage` | **Pass**, including all existing coverage floors: client **176 files / 991 tests**, server **246 files / 4,194 tests**, shared **5 files / 120 tests**. This includes new SQL/local-access and client tests; the independent disposable-database job is not part of the unit runner. |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run check` | **Pass**, 0 diagnostics. |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run check:tests` | **Pass**, 0 diagnostics. |
| `NODE_OPTIONS=--max-old-space-size=4096 npm run build` | **Pass**, with the same three esbuild warnings (two CJS `import.meta`, one `require.resolve("esbuild")`). |
| `npm audit --omit=dev --audit-level=high --json` | **Pass**, production dependency tree: **8 advisories (2 low, 6 moderate, 0 high, 0 critical)** after the targeted lockfile updates. CI now fails on new high/critical advisories; this does not clear lower-severity findings. |

Final combined V8 totals (statements / branches / functions / lines), all above or at the unchanged floored thresholds: client **20.05 / 16.86 / 17.25 / 21.02%**, server **54.53 / 43.40 / 58.49 / 55.32%**, shared **81.00 / 76.00 / 9.61 / 81.52%**. The earlier baseline rows above remain historical snapshots; no floors were lowered and no tests were weakened for this verification.