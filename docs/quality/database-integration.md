# Disposable PostgreSQL qualification

Run `bash scripts/quality-db.sh` from this checkout. The script unsets inherited PostgreSQL connection settings, creates a fresh private directory under `/tmp/quality-db.*`, runs PostgreSQL 16 with a Unix socket only (no TCP listener), confirms the connected data directory and listener configuration, creates a database named `quality` in **that cluster**, and applies the repository migrations using `quality-db.drizzle.config.ts`. The config refuses to run without the private-socket marker. An EXIT trap stops PostgreSQL and removes the entire temporary cluster even if a command fails. Never substitute an application `DATABASE_URL` or run migrations against a persistent database for this qualification.

The separate `vitest.quality-db.config.ts` includes only `server/__tests__/quality-db/**/*.test.ts`, one worker. It mounts production version and snapshot routers on an ephemeral in-process Express app via Supertest; it neither calls the normal running app nor starts an HTTP listener. The initial route journey saves a full version, changes project state, checks cross-project version restore/delete and snapshot read/restore return 404 without changing the target, restores messages/files/code/model/plan, and captures a full-state snapshot.

Task65 additions exercise:

- Real PostgreSQL `AFTER INSERT` and `AFTER UPDATE` trigger failures during snapshot capture/restore. Assertions compare the complete project row and history before/after each failed operation, then prove recovery after removing the trigger.
- Eighteen concurrent version writers using three storage instances, three independent single-connection pools and verified distinct backend PIDs. Existing duplicate version numbers remain unchanged by ID, while new numbers form a contiguous unique sequence above the legacy maximum.
- Concurrent snapshot capture/restore requests: every persisted checkpoint must equal one complete state, numbering stays unique/contiguous, and the unsaved pre-restore state remains recoverable.
- Legacy diff-only snapshot restore preserves the current messages, plan and data model.
- A second test process **after a real clean PostgreSQL stop/start** compares the complete persisted snapshot (including ID, number, trigger, label, timestamp, diff and full checkpoint) with its pre-restart JSON saved inside the disposable directory. Restoring it must recover all five checkpoint fields exactly, followed by full-version restore and deletion.

No schema migration is added for checkpoints; new snapshot state resides in the existing `fileDiff` JSON column. The initial journey still seeds the plan column directly for continuity with the earlier test; subsequent cases use the expanded storage update API.

## Task65 verified results

One full `bash scripts/quality-db.sh` run after the core implementation was ready:

- Migrations applied successfully to the private Unix-socket PostgreSQL cluster.
- Prepare phase: **6/6 passed**, including rollback at capture insertion, pre-restore insertion, project update, and post-restore insertion; separate-connection concurrent version allocation with legacy duplicates; capture/restore races; and legacy diff-only restoration.
- Verify phase after PostgreSQL stop/start: **1/1 passed**, including exact persisted snapshot metadata/checkpoint equality and full-state restoration.
- The unchanged bounded measurement completed **24 sequential update/read pairs in 146.4 ms**. This is one local warm synthetic sample, not a throughput or latency guarantee.
- No expectation adjustments or implementation fixes were required by this run. The script exited successfully and its EXIT cleanup stopped and removed the disposable cluster. No application database, global test suite, browser, or running application was used.

## Earlier results (2026-09-25, before Task65 additions)

- Migrations: applied successfully to the disposable PostgreSQL 16 cluster.
- Prepare phase: 2/2 tests passed; verify-after-restart phase: 1/1 passed. All phase runs used `--maxWorkers=1`. Initial smoke run also passed both phases.
- Bounded synthetic measurement: **24 sequential update/read pairs took 221.2 ms** (~9.22 ms/pair) on the final disposable local socket run; two preceding runs took 201.8 ms and 166.8 ms. These are three warm, unthrottled samples, not a throughput/SLO claim; they include DB round trips and test assertions. No concurrency load, large project payloads, or distributed network latency measured. The final run deliberately set bogus inherited `DATABASE_URL`, `PGHOSTADDR`, and `PGPASSWORD` and still passed against the private socket, verifying environment isolation.
- No known failures in this disposable run. Script stopped and removed its private cluster afterward.

## Remaining risks

This is not an exercise of the full application lifecycle or its normal deployed database. No external credentials or running app are used. Legacy diff-only snapshots remain file-only by design. Row-lock serialization requires writers to use the storage transaction contract; direct SQL and outside services are not qualified. Bounded concurrency checks are regression tests, not distributed-load or throughput measurements. The test checks restart persistence at the database/process boundary, not application deployment or browser preview refresh. For the pure mock/in-memory regression suite and wider limitations, see `data-safety.md`.

## Browser qualification fixture — prepared, **not launched**

**Blocked for now:** do not start this until the infrastructure agent finishes the full baseline. More importantly, this environment cannot establish a trustworthy external-network deny policy: `unshare -n true` returns `Operation not permitted`, and the app imports background services, exposes optional cloud-provider operations, and the browser UI references remote fonts. Clearing environment credentials alone cannot prove that there will be no cloud calls. No app or browser was launched for this fixture.

The fixture launcher and TypeScript seed were syntax-checked only; this new fixture was not executed while the full baseline was in progress. The separate DB-only qualification above was executed previously, but does not validate browser startup.

`bash scripts/quality-browser-server.sh` prepares a second, disposable Unix-socket-only PostgreSQL 16 cluster in `/tmp/quality-db.*`, checks the data directory and absence of TCP listeners, applies repository migrations through the isolated config, and seeds two synthetic projects. Each project has a generated `src/App.tsx`, code, and its own saved version; the first also has a second generated component and an intentionally different current working copy (baseline header **“Fixture: Before restore”**, current header **“Fixture: Current working copy”**). The script runs migration/seed with an environment allowlist, private HOME/cache/TMPDIR, and an empty dotenv config path. It **does not start the application**. Keep its terminal open only while using the fixture; Ctrl-C stops PostgreSQL and deletes the cluster. Do not use the normal application database or a real browser profile.

To complete this later, an operator must first provide an independently verified OS/container outbound-network-deny sandbox for both app and browser that permits only the disposable Unix DB socket and local HTTP `127.0.0.1:5000`, with no access to other host files or real secrets. Use a fresh browser context and intercept/block all non-local requests (including fonts). With baseline finished and sandbox active, start the app on port 5000 using only the fixture socket URL and private HOME/empty `DOTENV_CONFIG_PATH` from the **same** fixture session; use `NODE_ENV=production` to bind `127.0.0.1` and a freshly built client bundle (building is deferred until after baseline). For example, *only inside that sandbox*, substituting the launcher-printed `/tmp/quality-db.*/` directory for `FIXTURE_DIR`:

```sh
FIXTURE_DIR=/tmp/quality-db.YOUR_PRIVATE_FIXTURE
env -i PATH="$PATH" HOME="$FIXTURE_DIR/home" XDG_CONFIG_HOME="$FIXTURE_DIR/home/config" XDG_CACHE_HOME="$FIXTURE_DIR/home/cache" TMPDIR="$FIXTURE_DIR" DOTENV_CONFIG_PATH="$FIXTURE_DIR/empty.env" NODE_ENV=production npm run build
env -i PATH="$PATH" HOME="$FIXTURE_DIR/home" XDG_CONFIG_HOME="$FIXTURE_DIR/home/config" XDG_CACHE_HOME="$FIXTURE_DIR/home/cache" TMPDIR="$FIXTURE_DIR" DOTENV_CONFIG_PATH="$FIXTURE_DIR/empty.env" DATABASE_URL="postgresql://quality_runner@localhost/quality?host=$FIXTURE_DIR/socket" NODE_ENV=production PORT=5000 node dist/index.cjs
```

The fixture launcher deliberately provides **no** unsandboxed app-start shortcut. Browser checklist: open the first project; save a checkpoint of the working copy, restore “Seed: saved baseline,” confirm both file contents/preview; reload and confirm the baseline persists; export and inspect the generated files; inspect settings read-only without saving credentials; confirm the independent second project remains unchanged. If sandboxing or a fresh bundle cannot be provided, report browser qualification as blocked, not passed.