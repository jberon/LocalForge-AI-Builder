# Version and snapshot data safety

## Restore fidelity contract

- **New snapshots** carry a versioned full checkpoint inside the existing `file_diff` JSON alongside the display diff. Restoring replaces generated files (including their metadata), generated code, messages, plan, and data model with the saved values. A context-only change is a snapshot-worthy change; an empty project can also be checkpointed.
- **Legacy snapshots** have only file diffs. Restore reconstructs their file path/content state and generated code, but preserves current messages, plan, and data model. Missing historical file metadata cannot be recovered. The confirmation dialog explains this narrower restore. Legacy records are not rewritten or deleted.
- **Full versions** retain their existing checkpoint contract for messages, generated code/files, data model, and plan. Project identity, name, settings, integrations, task records, external databases, and filesystem/runtime side effects are not restored by either mechanism.
- Snapshot restore saves the current state before applying the target, then records the restored state. These history entries and the project update commit together. The pre-restore checkpoint allows recovery of edits that were not previously captured.
- Capturing an unchanged checkpoint returns no change. A storage error is an error, not a successful no-change response.

## Consistency and compatibility

Snapshot capture, replay, restore, and number allocation run within a project-scoped storage transaction. PostgreSQL locks the project row before reading current state/history, then commits history and state together. Normal project updates and full-version creation/restoration participate in that serialization. A failed statement rolls the transaction back, including history inserts.

Version allocation reads the maximum number while holding the same project lock. Concurrent application writers therefore get distinct numbers across separate connections/processes. Existing duplicate legacy numbers are retained, and new allocations continue above the maximum. This avoids introducing a unique constraint that would reject or require rewriting old history.

Legacy replay is not truncated to an arbitrary list-page limit. New checkpoints are self-contained. The in-memory implementation supplies serialized project operations and rollback behavior, but is not durable storage.

This change requires **no SQL schema migration**: the checkpoint is additive content in an existing JSON column. No production database was migrated or modified for qualification. Writers bypassing the storage API (direct SQL or older application instances) do not participate in the application locking protocol; deploy updated writers together. A future database uniqueness constraint requires migration review and a non-destructive plan for existing duplicate version numbers.

## Scope checks and history UI

- Version restore validates project ownership; version deletion uses project and version ID in one DELETE predicate.
- Snapshot detail/restore reject foreign project snapshots; individual snapshot deletion remains disabled because it can break legacy replay.
- Snapshot list pagination rejects invalid, negative, fractional, oversized, and non-numeric values.
- The canonical server-backed Versions panel and existing read-only legacy browser history remain intact. No new version-history store or migration is introduced.

## Verification

Disposable PostgreSQL qualification, fault injection, concurrent writers, and restart evidence are documented in [database-integration.md](database-integration.md). The fixture uses a new private Unix-socket-only cluster, never the application's database. Unit tests cover the storage/service contract without connecting to a live application.

Database restart evidence is not a browser preview or full deployment test. These safeguards make each storage operation atomic; they do not resolve stale user edits submitted later, coordinate an entire long-running generation session, or restore external side effects.