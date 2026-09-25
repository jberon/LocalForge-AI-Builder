# Local boundary final review (read-only)

Scope: `server/middleware/local-access.ts`, its installation in `server/index.ts`, `server/routes/database.ts` (mounted at `/api/database`), and their existing tests. This is a source review, not a runtime or PostgreSQL integration test.

## Findings requiring a fix

No new actionable defect found within the requested local-host/ordinary-database-write boundary. The residual limitations below should not be mistaken for guarantees of authentication, a sandbox, or harmless arbitrary SQL functions.

## Local requests

- Without `REPL_ID`, `getListenConfig` selects `127.0.0.1`; `server/index.ts` installs `localAccess` before body parsing, API routing, and frontend/Vite serving. The middleware requires an exact allowlisted loopback `Host` and configured port, including when no `Origin` is sent; duplicate Host/Origin/Fetch Metadata headers are rejected where relevant.
- On `/api` requests of any method, and unsafe non-API methods, a supplied `Origin` must be an exact serialized HTTP origin matching the request Host. Malformed, `null`, non-loopback, differently ported, and otherwise nonmatching origins fail closed. Supplied `Sec-Fetch-Site` must be `same-origin`, or `none` for safe methods. No content-type exemption permits hostile form POSTs.
- No `Origin` and no Fetch Metadata are intentionally accepted with a valid Host, preserving CLI requests. Such requests are **not authenticated**: local processes or callers through a loopback-forwarding proxy can forge headers. Safe non-API GET/HEAD/OPTIONS are not subject to the Origin/Fetch Metadata check; this review found no mutating application route outside `/api`.
- Same-origin untrusted preview/generated content or an extension can call the API with accepted browser headers; Host/Origin checks cannot distinguish it from trusted UI code. This remains an explicit residual, not a solved isolation boundary.
- With `REPL_ID`, the listener is `0.0.0.0` and this local-only middleware passes proxied requests through, preserving Replit preview Host/Origin compatibility. This is **not** a public access-control guarantee.

## Database viewer

- `/api/database/query` lexes a single `SELECT`/`WITH` input and rejects comments, extra statements, write/locking keywords, `EXPLAIN`, dollar strings and unsupported characters. Quoted strings/identifiers do not mask an ordinary second statement from its semicolon check. The outer query limits returned rows; pagination inputs are bounded. The lexer is deliberately not a full SQL parser, so its classification alone is not the write guarantee.
- The production DB uses Drizzle's node-postgres pool. Its transaction implementation acquires one pool client, begins the transaction, runs the callback on that client, then commits or rolls back and releases it. The route runs `SET TRANSACTION READ ONLY`, then a transaction-local 10-second statement timeout, then the user statement, all via that transaction's `tx.execute`. No ordinary PostgreSQL table write can be enabled merely by evading the lexical filter while this read-only transaction holds.
- A read-only transaction is not a guarantee that arbitrary permitted `SELECT` functions cannot have external side effects, nor that every query is cheap or that the database role has least privilege. Keep this viewer private; do not describe its lexer as SQL authorization.
- Existing middleware tests cover local/Replit binding and request acceptance/rejection, including `null`/invalid origins and Origin-less CLI requests. Existing database tests assert mock transaction call order and rejection cases, but do **not** establish behavior against a live PostgreSQL server. No tests were added or run for this review.