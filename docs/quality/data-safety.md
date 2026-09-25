# Version and snapshot data safety audit

## Verified safeguards

- Version restore checks the version's project identity before updating a project, in both storage implementations. Version deletion now supplies both the project ID and version ID to storage; the database uses both in **one** DELETE predicate rather than a read-then-delete check. A foreign version returns not found.
- Memory-backed versions clone nested snapshot state on capture and restore, and restore `plan` as well as messages, generated code/files, and data model. This avoids later edits to returned objects changing a historical version.
- Snapshot detail returns 404 for a foreign snapshot; snapshot restore in the service checks project identity before replay or write. Individual snapshot deletion is disabled to avoid breaking the diff chain.
- Snapshot list rejects invalid, negative, fractional, oversized, and non-numeric pagination before querying storage.
- Targeted route/storage tests use mocked services or a disposable in-memory storage instance. The database deletion test checks the generated query predicate using a fake DB boundary; no test connects to the application's DB.

## Known limitations / follow-up

- Snapshot restore is **file-only**, not a full project checkpoint: it does not restore messages, plan, data model, or other project metadata. Its file replay retains only path/content, so additional `GeneratedFile` metadata is not preserved. Full versions are the mechanism for restoring plan and project context.
- Snapshot replay asks storage for at most 100,000 records; a target outside that window can be accepted by ID but not reconstructed correctly. Snapshot capture can race with another capture or restore; number allocation has a unique-index retry in DB storage, but calculating a diff and applying it is not a serialized transaction. Restore currently inserts a new history diff **before** updating project files, so a failed project update can leave a misleading history entry; concurrent edits can also be overwritten. Treat this as an outstanding consistency issue rather than claiming transactional restore.
- DB version numbering uses a read/max/write sequence with no unique project/version constraint; concurrent creations may share a version number. In-memory create also awaits a version lookup before insertion and can interleave. No end-to-end race guarantee is claimed for version numbering.
- Snapshot capture currently returns null for storage exceptions, which the manual-capture route reports as a no-changes response. This can mask DB write failures.
- Tests here do **not** exercise real database transactions, process restart/persistence, a running HTTP server, or UI preview refresh. These require a disposable integration database and a separate restart/recovery exercise.