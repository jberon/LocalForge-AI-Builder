# Quality readiness and issue ledger

**Decision: PRIVATE LOCAL HARDENING VERIFIED IN SCOPED CHECKS; full qualification incomplete.** The intended use is **one trusted person on their own computer**, not a public-hosted or multi-user service. The final combined unit/type/build checks passed, and default local binding plus browser-origin protections have been reviewed. This is **not** completion of a whole-app audit, a line-by-line review, a penetration test, or certification of generated applications. Keep the port private, use only trusted projects and dependencies, and do not publish the server. The combined workspace checks are documented in `baseline.md`; separate DB and intercepted browser evidence do not make a single fully integrated release run.

**Executive summary:** Basic automated checks and several private-use safeguards now work in the checks performed. The app has not yet been walked through a complete real AI project from start to finish, and generated apps can still run code with access to your computer. Use it only with trusted inputs on your own machine; it is not ready to be shared as an online service.

## Readiness scorecard

### Qualification update — 2026-09-25

The full qualification is **still blocked and unfinished**, not promoted to a
release pass. New evidence supplements (does not rerun or replace) the historical
5,305-test combined baseline:

- [Integrated journey preflight and acceptance matrix](journey-qualification.md):
  the prepared browser fixture successfully migrated/seeded its private database,
  refused app startup, and was cleaned up. App/browser outbound-deny isolation
  could not be established. Actual create/import/edit/build/preview/save/compare/
  restore/export/reload and multi-tab journeys remain blocked.
- [Disposable DB load qualification](load-qualification.md): prepare **4/4** and
  restart verification **2/2** passed. A 160-file, eight-version, 40-iteration
  bounded load check passed its explicit budgets (update p95 **25.1 ms**,
  read/summary p95 **8.0 ms**). Its **945.1 ms** loop is not a long endurance soak
  or browser performance result.
- [Accessibility/native matrix](accessibility-native.md): guarded client
  **176 files / 994 tests passed**. This is jsdom evidence only. All three
  experience modes and secondary controls are mapped for execution, not certified.
  Manual screen-reader, browser WCAG and native macOS/Windows gates remain blocked.
- Sanitized run output/summary excerpts are in `evidence/`. No live-provider
  spending, normal project mutations, or claim of exhaustive source review.

| Dimension | Evidence to date | Readiness |
| --- | --- | --- |
| Inventory and traceability | `inventory.json` accounts for eligible first-party source, routes and secondary UI; counts change with the working tree. Mechanical `reviewed`/`test-linked` labels do **not** imply complete review or test execution. | **Accounting only**, not validation. |
| Unit/type/build | Final sequential combined `npm run test:coverage` passed **5,305 tests** (client 991, server 4,194, shared 120). Source/test TypeScript checks and build passed after local-access, SQL and dependency changes (`baseline.md`). | **Combined scoped pass**; not a full app journey or native qualification. |
| Coverage/CI | Final V8 statement/branch/function/line totals: client 20.05/16.86/17.25/21.02%, server 54.53/43.40/58.49/55.32%, shared 81.00/76.00/9.61/81.52%. All configured floors passed. | **Floors passed**, low coverage remains; hosted CI on a final release artifact not established here. |
| Data safety | In-process/mock regression tests and a **real disposable socket-only PostgreSQL 16** migration → write → restart → read/restore test passed (prepare 2/2, verify 1/1). `database-integration.md`, `data-safety.md`. | **Narrow persistence proof**; snapshot atomicity, concurrent version numbering, full lifecycle remain open. |
| Browser UX | `browser.md` records one intercepted, synthetic-data desktop/mobile Home/Settings pass including keyboard traversal; no real API mutation/provider access. Project version UI **not reached**. | **Partial mock-only pass**; end-to-end project/generation/version journey not verified. |
| Accessibility/performance/native | `accessibility-native.md` records fresh guarded jsdom checks and blocked WCAG/AT/native gates; `load-qualification.md` records bounded DB load budgets/results; `journey-qualification.md` defines unmeasured browser budgets. | **Partial DB/client evidence; full qualification blocked**. No browser metrics, endurance soak or native pass. |
| AI quality | Versioned offline prompts/rubrics in `ai-evaluations.json`; zero benchmark provider calls or scored results. | **Not run**; no live-provider or full AI-generation journey qualification. |
| Local boundary / database | Without `REPL_ID`, Express defaults to `127.0.0.1`; Host and Origin/Fetch Metadata policy blocks many hostile browser requests before routing. DB viewer now uses a real same-connection read-only PostgreSQL transaction and timeout (`local-private.md`, `local-final-review.md`, `database-query.md`). | **Scoped local hardening verified** by source review and mocked tests, not an authentication/sandbox guarantee. `REPL_ID` preview mode is not private access control. |
| Dependencies | Updated compatible packages; final npm audit: production **0 high/critical, 6 moderate, 2 low**; entire tree **0 high/critical, 6 moderate, 3 low** (`dependencies.md`, `baseline.md`). `scans.json` is older pre-fix evidence. | **High/critical gate passed** at final audit; remaining advisories and clean install on other platforms need attention. |
| Security and delivery | `secret-redaction.md`, `streaming.md`, `local-final-review.md` describe later scoped fixes; no comprehensive penetration test. Same-origin generated preview and unsandboxed generated host execution remain even on a private machine. | **Private-only, residual risk**; never advertise as publicly safe. |

## Prioritized issue ledger / action matrix

| Priority | Issue and evidence | Action / exit evidence |
| --- | --- | --- |
| **P0 — private-use safety** | Local builds install dependencies and execute generated code on the host; self-edit is not a security sandbox (`local-private.md`, `security-review.md`). | Use only trusted projects/dependencies, avoid exposing sensitive host credentials, and isolate execution before treating untrusted generated output as safe. |
| **P0 — private-use safety** | Same-origin generated preview/published content can call local app APIs despite Host/Origin policy (`local-private.md`, `local-final-review.md`). | Treat generated browser code as trusted for now; separate preview/published origin and constrain communication before loading untrusted content. |
| **P1 — local boundary** | Loopback is not identity: other local processes, forwarding proxies and `REPL_ID` preview mode bypass the private-user assumption. Other outbound endpoint/webhook surfaces still need policy (`local-private.md`, `security-review.md`). | Do not tunnel, reverse proxy, port-forward or expose the service; avoid untrusted local processes and endpoints. If deployment scope ever changes, design identity/authorization and egress protections separately. **Public accounts are intentionally out of scope.** |
| **P1 — SQL residual** | Viewer now has same-connection `SET TRANSACTION READ ONLY` plus timeout, so the older “lexical-only” ordinary-write finding is superseded (`database-query.md`, `local-final-review.md`). Read-only `SELECT` functions may have external side effects or costly plans; live PostgreSQL query-route behavior was not separately exercised. | Keep DB viewer private, grant least privilege and verify risky SQL behaviors against disposable PostgreSQL; do not claim a complete SQL parser or arbitrary-query safety. |
| **P1 — dependency backlog** | `scans.json` predates fixes (10 high in its full-tree scanner snapshot); fresh npm audits have **0 high/critical** for production and all dependencies (`dependencies.md`, `baseline.md`). Static/privacy hits remain triage leads. | Maintain high gate; triage 6 moderate plus 2 production/3 all-tree low findings, rerun advisory scans on release candidate and verify cross-platform clean install. |
| **P1 — reliability/data** | Other generation SSE readers still use independent frame parsing; snapshot restore is file-only and nontransactional, version numbering can race. `streaming.md`, `data-safety.md`. | Consolidate/validate framing and abort semantics per reader; add durable transactional/restart/concurrency checks on disposable data. |
| **P1 — verification gaps** | Version browser flow and real generation not reached; accessibility, performance/soak and native packaging not qualified. `browser.md`, `database-integration.md`, `traceability.md`. | Run a safe disposable end-to-end project/version/preview journey, WCAG plus manual screen-reader checks, measured latency/load and native OS smoke tests; record failures and reproducible artifacts. |
| **P2 — quality debt** | Low client/shared-function coverage and incomplete secondary-feature validation. `baseline.md`, `inventory.json`. | Add behavior-based tests and increment measured coverage floors; review actual usage/flows instead of treating inventory linkage as coverage. |

**Evidence precedence:** `security-review.md`, `review.md`, and `scans.json` describe earlier states. `secret-redaction.md` and `streaming.md` supersede the older scoped cloud/SSE findings; `local-private.md`/`local-final-review.md` supersede the old all-interface default-bind claim, and `database-query.md` supersedes the lexical-only ordinary-SQL-write claim. `dependencies.md` and the final combined `baseline.md` supersede old high-advisory counts. No fix here provides public accounts, generated-code isolation, or complete security review.

## Reproduction / artifacts

- `node scripts/generate-quality-inventory.mjs` regenerates `inventory.json`; `node scripts/generate-quality-inventory.mjs --check` detects drift. Consult `traceability.md` and inventory exclusions before using counts.
- `NODE_OPTIONS=--max-old-space-size=4096 npm run check`; `NODE_OPTIONS=--max-old-space-size=4096 npm run check:tests`; `NODE_OPTIONS=--max-old-space-size=4096 npm run build`; `npm run test:coverage` (guarded client/server/shared suites). See `test-infrastructure.md` for test isolation, CI thresholds and **live test hazards**. Do not infer these commands were executed by this document update.
- `bash scripts/quality-db.sh` uses only its disposable socket-only PostgreSQL cluster and restart phases; requires local PostgreSQL 16 utilities. Never substitute an application database. See `database-integration.md`.
- `npm audit --omit=dev --audit-level=high` is the current production high/critical gate; review `dependencies.md`, `scans.json` and `test-infrastructure.md` for remaining findings and differing scanner scopes. No automated vulnerability scan is proof of exploitability or remediation.
- `docs/quality/browser.md` is the intercepted browser evidence; `scripts/quality-browser-server.sh` **only prepares a fixture**, does not launch the app. To run real browser checks, first provide verified app **and** browser outbound-deny isolation, private DB and fresh browser context; never run stateful `npm run test:e2e` or `npm run test:integration:live` against normal preview/user data.
- `ai-evaluations.json` freezes prompts/rubrics but contains **no scored runs**. Pin model, settings and benchmark revision on synthetic inputs before reporting AI quality.

**Next work, in order:** (1) isolate generated host execution and same-origin preview; (2) qualify a real private project → AI generation → version/save/restore → preview journey in a disposable, network-controlled environment, including consented provider checks; (3) perform full WCAG/keyboard/screen-reader, performance/load/concurrency and native OS checks; (4) triage remaining dependency advisories and rerun gates on a frozen release candidate. Public accounts/hosting are **not part of this user's target**. No tests or scans were executed to prepare this document update.