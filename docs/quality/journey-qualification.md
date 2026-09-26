# Integrated journey qualification — 2026-09-25

**Decision: BLOCKED, not qualified.** This report does not replace the historical
unit baseline or turn intercepted UI checks into integrated evidence.

## Executed safety preflight

- `timeout --signal=INT --kill-after=5s 20s bash scripts/quality-browser-server.sh`
  prepared and migrated a new socket-only PostgreSQL cluster and seeded two
  synthetic projects. Output: `evidence/browser-fixture.log`.
- The fixture script verified the cluster data directory and disabled TCP
  listening before seeding. It used its environment allowlist/private HOME.
- The script refused app startup as designed. Timeout returned 124 after the
  interrupt; the printed temporary fixture directory was confirmed removed.
- Linux `unshare -n true` returned `Operation not permitted`. `bwrap`, `firejail`,
  `iptables`, and `nft` were not available on PATH. No verified app/browser
  outbound-deny execution boundary was established.
- No normal app database, project, provider, live integration suite, generated
  build, or browser profile was used by this preflight.

The Node socket guard is scoped test instrumentation, not isolation for an app,
its generated child processes, and Chromium. Browser interception alone cannot
stop server background work. Installing a different launcher without verifying
these boundaries would not satisfy the test's safety prerequisites.

## Required journey and acceptance evidence

Every row below is **BLOCKED by the execution boundary**, not a passing test.
Use only newly created synthetic projects A and B; never substitute a user
project. Store screenshots, browser trace, sanitized API/event logs, exported
file hashes, and assertions under a new dated evidence directory.

| Step | Required observable result |
| --- | --- |
| Create | Create A through the UI; one persisted project, selected correctly after reload. Empty state and cancel do not create extra projects. |
| AI generation | Submit a fixed synthetic prompt through the actual client/server stream path; output files and completion state reach the project. An offline deterministic provider validates plumbing only, not model quality. Real provider execution needs separately approved spending. |
| Import | Import a locally prepared archive into B; assert file paths/content and rejected unsafe paths; cancellation leaves A unchanged. |
| Edit/save | Edit A, save, reload and compare exact persisted content, including added/deleted files. No success acknowledgement before persistence succeeds. |
| Build/preview | Execute a trusted, dependency-pinned fixture build in the isolated host; preview displays its unique marker and has no unexpected network traffic. A stubbed preview response does not pass. |
| Version/compare | Save baseline and edited versions through the UI; compare displays exact added/modified/deleted paths and correct contents. |
| Restore | Restore baseline, confirm intended file set and preview marker, then refresh and restart the isolated app; persisted files still match baseline. |
| Export/reimport | Download export, inspect paths and hash contents against the saved project; import into a third disposable project and compare. |
| Switching | Switch A → B → A during loading and after saves; editor, chat, preview, version list and exports all belong to the selected project. |
| Multiple tabs | Open A in two tabs, make distinguishable edits and versions, reload both; record conflict behavior and detect silent lost work. Do not treat a sequential test as concurrency evidence. |
| Experience modes | Repeat reachability and persistence checks in every actual experience mode; hidden controls must remain available through the intended route. See `accessibility-native.md`. |
| Secondary features | Exercise the control groups in `accessibility-native.md`, including empty/loading/error/cancel states. External publishing, webhooks, agents and integrations require local test doubles or explicit authorization, never real side effects. |

Snapshot atomicity and conflicting version-number remediation belong to the
existing data-safety work. Continuous agent-loop and malformed-response work
remain separate; no duplicate work is created by this matrix.

## Browser performance gates for the future isolated run

These are **proposed acceptance budgets, not measurements**. Record CPU/RAM,
browser/version, production bundle revision, fixture size, throttling and sample
counts. Do not compare Vite development timings to production budgets.

- Fixed viewport and desktop hardware profile: p75 LCP ≤2.5 s, CLS ≤0.1,
  p75 INP ≤200 ms; collect at least 20 cold and 20 warm navigations.
- With 1,000 fixture files, project switch and version list usable within 2 s
  p95; record long tasks and failures as well as latency.
- Trusted cached-dependency fixture: build-to-visible-preview ≤10 s p95 over
  20 builds. Record dependency installation separately, not as cached startup.
- A 30-minute repeated edit/save/switch/restore soak: zero lost-content
  assertions, zero unhandled errors, and no sustained post-GC heap growth above
  20% of the warmed baseline. Include at least two concurrent browser tabs.
- Keep real model time-to-first-token and completion latency separate from
  deterministic-provider timings. No model budget is accepted without a pinned
  provider/model, input size and cost authorization.

See `load-qualification.md` for the narrower measured database load checks;
they cannot satisfy these browser budgets.

## Unblocking requirements

Provide an execution environment that demonstrably blocks outbound access from
the app, browser and child processes, excludes host secrets/private projects,
and uses only disposable storage. Confirm denial using local controlled probes
before loading the app. Native macOS/Windows and human screen-reader checks
need their own supported runners/operators. Until then, the full journey
remains unfinished; passing additional unit tests does not remove this gate.

## Scoped-build candidate gate (#73, 2026-09-26)

The scoped verification route now records candidate, approval and working-base
digests, fixed-option virtual source compilation and semantic type diagnostics.
It never evaluates candidate config, scripts or imports on the host. Linked
compilation checks virtual relative imports; declared packages stay external.
The type host can read virtual candidate source and an explicit set of installed
TypeScript/React/Vite declaration roots only, not arbitrary workspace imports
or triple-slash references. Static results do **not** establish runtime safety.

Execution capability is evaluated per attempt. This Linux host has no supported
attested runner: `/usr/bin/sandbox-exec` is absent; `unshare -n true` failed
with `Operation not permitted`; `bwrap` and `firejail` were absent. The
preflight records launcher, child secret and write denial, outbound denial,
disposable storage, resource limits and browser boundary as **blocked**
on this host: none was validated by an OS-enforced controlled probe.

An opt-in-by-capability native adapter is implemented for macOS installations
with `/usr/bin/sandbox-exec`. It prepares only an immutable-pinned React starter
from virtual source (no candidate config or scripts), disposable private HOME,
strict read roots (including copied, symlink-checked Playwright packages, not
workspace source), an explicit executable allowlist instead of `process*`,
OS-denied network, writes confined to a scratch HOME, scrubbed environment,
shell-enforced process limits and a parent-enforced process-group deadline and
output limit. **Before opening the candidate**, a separate trusted
runner probes denial of a sibling canary file read and write, the
child-process environment/read/write/loopback boundary, loopback access from
Node and Chromium, and browser navigation to the canary. Browser denial must
report an access-denied error, with successful local canary page navigation
both before and after (a timeout/crash is not proof). A failed/missing probe or browser launch blocks the
candidate. After successful probes, a fixed Playwright runner exercises
starter add/edit/reload/delete, cancellation and two viewport widths, checks
unexpected requests and page errors, and reports per-check evidence. No
arbitrary brief criterion is presumed satisfied: only the exact machine
outcome `Starter CRUD persists after reload` maps to that fixed journey;
manual and other criteria remain blocked.

**Mac execution is implemented but not yet qualified on a Mac**; Chromium's
actual sandbox permissions/resource behavior and denial probes still require
on-device measurement. The adapter defaults to blocked even when
`sandbox-exec` is present. An operator must first independently audit it
on the target Mac and explicitly opt in with
`SCOPED_NATIVE_RUNNER_AUDITED=1`; this flag is not itself isolation evidence,
and every denial probe must still pass on each candidate attempt. If any
required permission is unavailable, the adapter
reports blocked, not passed. No generated candidate was executed for this
qualification on the current Linux host, so production promotion here remains
unavailable.
Passing synthetic adapter checks in the unit suite exercise transaction logic
only and are not production runtime evidence.

Verification runs carry a persisted owner ID and expiry lease. Another server
cannot overwrite active evidence or promote it; interrupted evidence only
becomes blocked when its lease expires. Promotion requires all explicit
isolation-boundary IDs to be passing. These are transaction and normalization
properties, not a substitute for a live Mac qualification.

Validation: fixed synthetic scoped-verification and trusted-bundling tests
passed (15/15), including approved brief → real starter staging → scoped
fixture patch → static checks → blocked native adapter → synthetic-only
promotion and recovery;
`NODE_OPTIONS=--max-old-space-size=3072 npx tsc --noEmit --incremental false
--pretty false` exited 0. The prior full `npx vitest run --reporter=dot`
(before the read-only security review changes) exited 1:
256 test files and 4,236 tests passed; 1 unrelated `template-gallery.test.ts` failed because
the pre-existing `server/routes/__tests__/files.test.ts` logger mock omits the
named `logger` export; its asynchronous snapshot rejections also produced five
unhandled errors. This is not evidence of a passing full suite. No normal
project or database was modified.