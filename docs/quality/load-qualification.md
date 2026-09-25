# Disposable DB large-project load qualification

Run: `bash scripts/quality-db.sh`. Measured on **2026-09-25 in this Linux environment**, PostgreSQL 16.10 (`initdb --version`), Node 20.20.0, Vitest 4.1.8, one worker and a newly migrated disposable cluster. This is a **bounded, short synthetic soak**, not an endurance test, deployment throughput benchmark, or service-level objective.

## Boundary and workload

- The script unsets inherited libpq and application DB settings, initializes `/tmp/quality-db.*/cluster`, permits only its private Unix socket (no PostgreSQL TCP listener), checks the connected data directory and listener setting, then deletes the cluster at exit. Migration and tests receive an environment allowlist with a private HOME and no provider keys or app credentials. The preloaded Node connection guard permits only the run's PostgreSQL socket and ephemeral in-process Supertest listeners; it blocks other Node `net.Socket` connections. This is **not** an OS-wide outbound-network sandbox for arbitrary native subprocesses; no normal app or provider is started.
- The isolated load test uses `DatabaseStorage`, not the production/user database: 160 synthetic TSX file records, **327,200 content bytes total**, eight complete stored versions, and 40 fixed iterations of a full-file update followed by a project read and summary lookup. The two reads in each iteration use `Promise.all`; iterations themselves are sequential. It verifies exact final content/file count on each iteration and checks persisted files/versions in a fresh test process after PostgreSQL stops and restarts. No snapshot race/concurrency behavior is asserted.
- Explicit failure budgets: setup under **15,000 ms**; 40-iteration soak under **60,000 ms**; update p95 under **2,000 ms**, max under **5,000 ms**; read plus summary p95 under **1,000 ms**, max under **5,000 ms**; peak Vitest worker RSS under **700 MiB**. Individual test timeouts are 25 seconds for setup/restart and 75 seconds for soak. p95 is nearest-rank over 40 samples; timings include test assertions/DB round trips, while process RSS includes the worker runtime. These generous local regression budgets are not user-facing latency promises.

## Exact observed result

The sanitized captured console output from this already-completed run is retained at [`evidence/db-load.log`](evidence/db-load.log); the disposable synthetic project's random UUID is redacted. The database run was not repeated to prepare this evidence.

The `quality-db.sh` run returned exit code **0**: migrations applied; prepare phase **4/4 tests passed in 2 files**; verify-after-restart phase **2/2 tests passed in 2 files**. The script also reported its pre-existing 24-pair synthetic update/read check at **258.3 ms**.

| Measurement | Observed | Budget |
| --- | ---: | ---: |
| Large-project setup (160 files, eight versions) | 556.1 ms | < 15,000 ms |
| Bounded 40-iteration soak total | 945.1 ms | < 60,000 ms |
| Full-file update p95 / max | 25.1 / 25.7 ms | < 2,000 / < 5,000 ms |
| Project read + summary p95 / max | 8.0 / 9.5 ms | < 1,000 / < 5,000 ms |
| Peak worker RSS | 147.9 MiB | < 700 MiB |
| Post-restart large-project verification | 47.7 ms | 25-second test timeout |

The PostgreSQL cluster is stopped and removed by the script's exit trap. Results cover only a warm local Unix-socket run on Linux, not long-running leak behavior, competing writers, remote latency, UI interaction, browser preview/export, or installed native Windows/macOS behavior. **Native Windows and macOS were unavailable and were not qualified**; this Linux run must not be described as cross-platform verification. The separate `scripts/quality-run.mjs` memory/unit suite uses an allowlisted environment and network guard but does not provide these real-PostgreSQL measurements.