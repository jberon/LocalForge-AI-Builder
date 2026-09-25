# LocalForge layout qualification — intercepted visual fixture

**Desktop-builder scope update (2026-09-25):** The user confirmed that development with LocalForge takes place on a computer using that computer's models; generated apps may still target phones. Physical iPhone/Safari, touch keyboard and safe-area qualification are outside this builder check, not passed or waived for phone-targeted generated apps. The subsequent [actual desktop 200% zoom check](desktop-zoom.md) supplements the viewport-emulation evidence below.

This pass addresses cramped text, off-screen controls and accidental horizontal page scrolling. It is **not** an integrated end-to-end qualification. The Playwright fixture in `scripts/quality-ui-layout.mjs` targets an already-running development preview at `127.0.0.1:5000`, intercepts every `/api/*` request before navigation, aborts external requests, denies all API mutations, and uses inert synthetic projects. The source files in the fixture are comments; no real project was edited or AI/provider workflow deliberately invoked. Opening the project may attempt an automatic live preview; the mutation is blocked and the resulting “Failed to fetch” / “Live Server Failed” state is a fixture limitation, not a product finding.

## Coverage and results


### Populated and error-heavy extension (2026-09-25)

Run `node scripts/quality-ui-layout.mjs populated` against the already-running
development preview. Optional focused runs: `populated data 320` or
`populated states 768` (supported widths: 320, 768, 1440). This mode extends the
original fixture through `scripts/quality-ui-populated*.mjs`; it does not replace
the original route/secondary checks.

**Result: 30 named visits, 25 passing and 5 detected layout failures.** The command
intentionally exits **1** while these product findings remain. No assertions were
relaxed to convert the findings to passes. This is completed detection coverage,
not a claim that the populated UI is layout-clean.

| Previously missing state | New semantic coverage and result |
| --- | --- |
| Two-project comparison | Both eligible long-name projects selected through the UI; both code panels show distinct north/south contents, similarity badge exists, panels do not overlap, selectors are reachable. Pass at all three widths. Narrow comparison code wraps heavily; the screenshot is not a claim of desktop-like readability. |
| Populated analytics/charts | Dashboard has seven nonzero trend marks, populated template/success/failure bars and expected totals; Insights has two actual cards; Explorer has three events and the expected event label; Portfolio has two projects, two language bars and 330 lines. Content assertions pass at all widths. **All four tabs fail document bounds at 320px: 442px document width**, with the shared Quick Insights long template identifier visibly escaping its container. 768/1440 pass. |
| Model inventory | Five loaded model badges plus matching planner/builder recommendations from a synthetic model-detection GET. **Fails at 320px: 585px document width**, caused by long unbroken loaded-model names. 768/1440 pass. No local model server is contacted. |
| Long messages and URLs | Actual persisted-message shapes load user and assistant paragraphs and a long source URL into the workspace. Text retention and user-message bounds are asserted after scrolling into view. Pass at all widths. Initial auto-scroll can hide parts of long messages; this is not a native scrolling qualification. |
| Long validation errors | A failed agent's expanded details contain the complete synthetic validation error and long destination URL. Screenshots show wrapping at 320px. This is a **GET-fed domain validation failure**, not a backend validation request or successful form submission. |
| Provider-independent running/error states | Concurrent running and failed jobs with realistic resources/stats; active count and running phase asserted, failed details expanded. Pass at all widths. SSE is intentionally unavailable, so “Reconnecting…” is expected; live streaming transitions are not qualified. |
| Unsaved input and empty search feedback | Long endpoint value is retained and an unmatched search produces the expected local feedback. No settings are saved. Pass at all widths; unmatched search is not mislabeled as server validation. |

Evidence: `docs/quality/evidence/ui-layout-populated-all.json` contains per-state
semantic assertion status, geometry, failures, screenshots and interception
counts. `ui-layout-populated-*.jpg` captures all 30 states; representative 320px
comparison, analytics, inventory, chat and expanded validation-error screenshots
were inspected. Full-page screenshots of overflowing pages include the offscreen
area and therefore appear wider than the viewport: rely on the JSON width as well
as the image. No generated application is run; comparison code is displayed as
text only.

All API GETs are fulfilled or rejected locally, all API mutations are denied,
external HTTP requests are aborted, service workers disabled, and WebSockets
closed before connection. The observed denied POST `/api/llm/status` did **not**
reach a provider. The JSON GET counter includes unknown endpoints answered with
404, not just successful fixtures. Browser interception is not OS-level outbound
isolation of the already-running development server.

The historical **B** claims below for comparison, populated analytics, inventory,
and generic running/error text are superseded **only for these named synthetic
states**. Real model inventories, actual server validation, authenticated secrets,
live job/SSE transitions, generated dependencies, real project writes and backend
integration remain unqualified. Native phone/browser zoom remains separate.

Legend: **V** = rendered using synthetic GET fixtures and inspected with viewport metrics and selected screenshots; **F** = corrected and retested; **B** = genuinely unavailable in this fixture, with the reason stated. The original fixture passed **60 route visits** and **60 read-only state visits** at 320, 390, 768, 1024 and 1440 CSS px plus 768×360. The extended, **same intercepted fixture** passed **162 additional secondary-state visits** at selected 320, 768, 1024 and 1440 widths, including 320×360 sheets, with zero detected document-width or inspected dialog/menu bounds failures. Tests are browser emulation, not real iPhone/native rendering, touch, or actual desktop zoom.

| Surface / state | Evidence and disposition |
| --- | --- |
| Home (`/`): empty/loading/offline, recent synthetic long-name project, mobile and desktop | **V/F.** Mobile recent project remains intentionally ellipsized; full name accessible from project selector after opening. Baseline Home screenshot caught lazy-loading spinner and is **not** evidence for the before-state layout. |
| Active project workspace: chat, idea starters, desktop split, preview-toolbar chrome | **V/F.** Project selected at 320, 320×360, 768 and 1440; reduced header controls to mobile icon actions with accessible labels; mobile settings/security remain reachable via More. At tablet width the chat panel gets legible width; idea starter chips wrap, and compact preview toolbar gets two scrollable rows. Synthetic project’s local build error means a successful live preview/compiled app was **B**. |
| Settings (`/settings`): Connection, Models, Hardware, Cloud, Interface, Privacy | **V/F.** All six tabs clicked at 320, 390, 768 and 1024 in beginner/intermediate/advanced and sampled light/dark. Long unsaved endpoint URL tested; Cloud switched on locally without saving and provider Select opened at 320/768. Real model inventories, populated secret fields and server-side connection validation **B**: require live local/provider configuration, not available to this intercepted fixture. |
| Analytics (`/analytics`): Dashboard, Insights, Data Explorer, Portfolio, date Select | **V/F.** All four tabs and date menu opened at 320, 768, 1440; tab strip scrolls locally. Populated charts **B**: analytics GET fixtures deliberately contain no genuine usage. |
| Agents (`/agents`): Agents, Projects, Activity, Metrics | **V/F.** All four tabs visited at 320, 768, 1440. Compare requires two eligible projects; launch/refactor/clear require job state or mutation; live notifications/SSE require a provider connection. These **B** states are not claimed as visually passed. |
| Multifile Preview: file list, path and Review | **V/F.** At 320/768/1440; inert filename is intentionally ellipsized, full path is exposed. Cloud review completion **B**: needs provider generation. |
| Single-file Preview: Review and Export format chooser | **V/F.** At 320/768/1440; export dialog settled inside viewport. No export/download was performed; successful export or generated-app execution **B** because this fixture forbids mutations and code execution. |
| Platform Editor: file browser, change history, snapshots | **V/F.** All three opened at 320/768. Narrow-screen browser/history/snapshot panels now stack with a reachable composer instead of consuming nearly the entire 320px row. Populated diffs/snapshots and restore/undo **B**: require actual edits/snapshots and mutations. |
| Business Hub: executive settings, Activity, Deliverables, Goals | **V/F.** Settings and all three tabs opened at 320/768; content stacks on narrow screens. Populated executive runs/spend **B**: no execution or billing data in the intercepted fixture. |
| Knowledge Base: research controls, populated entry, manual entry form, category Select | **V/F.** At 320/768. A synthetic long entry and long unsaved title/content/URL were inspected; responsive research/search grid and title truncation corrected. Running research and saving entries **B**: these are mutating/provider operations. |
| Unknown route | **V.** 404 route rendered without overflow. |
| Build with Agent dialog | **V/F.** From selected project at 320, 320×360, 768 and 1440; shared dialog is viewport-contained and scrollable, including short portrait. No launch. |

### Home and active-workspace surface checklist

Each row below names a separately reached surface; an opened empty panel is **not** a claim about populated/server states.

| Surface | Disposition |
| --- | --- |
| Home Projects control center | **V** 768; mobile All Projects at 320. |
| Home Templates gallery | **V** 768. |
| Home Autopilot | **V** 768 empty state; autonomous sessions **B**, need live execution. |
| Home Business Hub selector | **V** 768; mobile quick Business Hub navigation at 320. |
| Home Research selector | **V** 768; mobile quick Research navigation at 320. |
| Home Git Publishing panel | **V** 768 connection form; authenticated remote repo status **B**, requires external provider credentials/isolation access. |
| Home Documentation | **V** 768. |
| Home Code Import dialog | **V** 768; import itself **B**, would mutate project. |
| Home Template Selector dialog | **V** 768; template composition **B**, would mutate project. |
| Mobile Home Settings navigation | **V/F** 320; previously hidden while offline because composer could not be focused, now always reachable. |
| Workspace Chat, Preview, Team, Console and mobile Tools | **V** 320 and desktop 768/1024; disconnected/inert preview only. |
| Desktop Files | **V** 768/1024, long synthetic filename with accessible full `title`. |
| Desktop Versions | **V** 768/1024, empty versions. |
| Desktop Errors | **V** 768/1024, no real app errors injected. |
| Desktop Code Search | **V** 768/1024. |
| Desktop Security | **V** 768/1024. |
| Desktop Design Canvas | **V** 768/1024. |
| Desktop Share / Export | **V** 768/1024, chooser only; no export performed. |
| Desktop Components | **V** 768/1024. |
| Desktop Database | **V** 768/1024. |
| Desktop Enhance Prompt / Prompt Coach | **V** 768/1024, opened then explicitly closed to keep lower toolbar controls reachable. |
| Desktop Build Progress / Pipeline | **V/F** 768/1024; active workspace had toggled state without mounted panel; now visibly opens. Live build stages **B**, need a successful build. |
| Desktop Testing | **V** 768/1024. |
| Desktop Features / Feature Manifest | **V/F** 768/1024; active panel mounted. Generated feature contents **B**, require successful generation. |
| Desktop Dashboard | **V/F** 768/1024; active panel mounted. Project metrics/history **B**, require actual activity. |
| Desktop AI Insights | **V** 768/1024. |
| Desktop Intelligence | **V** 768/1024. |
| Desktop Parallel | **V** 768/1024. |
| Desktop Smart Model | **V** 768/1024. |
| Desktop Import Design | **V** 768/1024, dialog only; image-processing submission **B**, is mutating/provider work. |
| Desktop Hooks | **V** 768/1024, dialog only; saving hooks **B**, is mutating. |
| Desktop Task Board | **V/F** 768/1024. At 768 its original 900px sheet began 132px off-screen; now fills at most viewport width. |
| Desktop Research | **V/F** 768/1024. Former inert toggle now navigates to project Knowledge Base; actual research **B**, requires provider operation. |
| Mobile Files | **V/F** 320×680 and 320×360, internal scrolling; long filename accessible via title. |
| Mobile Database | **V** 320×680 and 320×360. |
| Mobile AI Insights | **V** 320×680. |
| Mobile Testing | **V** 320×680. |
| Mobile Model Router | **V** 320×680. |
| Mobile Import Design | **V** 320×680, dialog only. |
| Mobile Tools Settings | **V/F** 320; formerly toggled unrendered Home Settings state, now navigates to `/settings`. |
| Mobile Tools Analytics, Research, Business Hub, Home | **V** via separately visited `/analytics`, `/knowledge-base`, `/business-hub` and Home routes; mobile quick Research/Business Hub links also clicked. |
| Project selector menu | **V** 320/768/1024. |
| Project More menu | **V** 320/768/1024. |
| Project Share dialog | **V** 320/768/1024; no real share. |
| Project Fork dialog | **V** 320/768/1024; no fork. |
| Save as Template dialog | **V** 320/768/1024; no save. |
| Keyboard shortcuts dialog | **V** 320/768/1024. |
| Workspace Files / Settings tooltips | **V** 1024; inspected floating bounds. |

Mobile Parallel and Intelligence sheets are implemented but have no visible mobile Tools trigger in this experience; they are **B** specifically for absent navigation, not for lack of time to click them. Project compare and destructive confirmation overlays are **B** with the single-project fixture: comparison needs a second eligible project and confirmation requires beginning a destructive operation. Secret-authenticated Git publishing, actual deployment and provider-backed review/research/generation remain **B** for external/OS isolation and blocked mutations. Loading/error text from real backend and native OS menus have not been asserted as visual passes; only the intercepted fixture's explicit offline/build failure state was seen. No generic pass is implied for every possible data-dependent branch.

### Reproduced layout issues / corrections

At 320 CSS px before edits, document widths were Settings **392**, Agents **440**, multifile Preview **662**, Platform Editor **540**, Knowledge Base **369**; at 390 CSS px Settings **392**, Agents **440**, Preview **662**, Platform Editor **540**. They were reduced to their viewport widths in the final fixture. A subsequent active-project visit exposed an additional **369px** mobile document width from header actions; switching the agent action to an accessible icon and placing settings/security in the More menu brought it to **320px**. The initial Analytics fixture rendered an error because its synthetic overview shape was incomplete; after fixing fixture shape, the rendered dashboard exposed a **511px** tab strip at 320/390, fixed via local horizontal scrolling. Screenshots also revealed Knowledge Base title/action overlap and the Business Hub subtitle crushed into a narrow column despite no page overflow; both are visually corrected in the final 320px screenshots. A dialog screenshot taken during its enter animation briefly showed an off-screen position; final screenshots and post-animation bounds confirm the settled dialog is within the viewport.

Evidence: `docs/quality/evidence/ui-layout-before.json`, `ui-layout-after.json`, `ui-layout-after-interactions.json`, `ui-layout-secondary.json`, and selected `ui-layout-{before,after,secondary}-*.jpg`. Original baseline JSON is limited to route visits before the later active-workspace and single-file fixtures were added. The secondary JSON records each named state with viewport/document width, available dialog and floating-menu bounds, and optional sidebar scroll dimensions. Screenshots are representative, not exhaustive. Intentional tab-strip, toolbar and source-code horizontal scrolling remains allowed; it does not expand document width. Synthetic long-name project, filename, entry, unsaved form URL/content and endpoint were used; genuine long backend validation errors, secret-populated states, native menu focus, actual zoom and native/iPhone rendering have **not** been qualified.

### Repeatable checks

- With an **already-running** development preview: `node scripts/quality-ui-layout.mjs after`. It fails for page overflow, a visible error/empty fallback, an intercepted navigation error, or an inspected dialog escaping the viewport. It must **never** be pointed at a production host or interpreted as backend/provider verification.
- With the same preview: `node scripts/quality-ui-layout.mjs secondary`. It visits the named read-only home, route, workspace and overlay states; API mutations are rejected at interception. For isolated follow-up, `secondary home`, `secondary workspace 768`, `secondary extras`, `secondary knowledge`, `secondary task-board` and `secondary export` target the relevant scenarios.
- `NODE_OPTIONS=--max-old-space-size=4096 npm run check`: passed.
- `npm run test:client`: 176 files / 994 tests passed **before** the secondary layout-only additions; full suite intentionally not rerun for this follow-up. Unit tests complement but do not replace visual evidence.

After the changes, the application workflow was restarted successfully and a Settings preview screenshot confirmed normal rendering. No provider calls, successful deploy, real data mutation, native-device run or integrated journey was performed by the visual fixture. Real app-wide qualification remains bounded by the OS outbound-isolation limitation documented in `docs/quality/journey-qualification.md`.
