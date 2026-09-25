import assert from "node:assert/strict";
import net from "node:net";

// Exercise the preloaded guard's decisions without connecting to a database or
// opening a TCP port. The stub records only connections the guard allows through.
const socketDir = "/tmp/quality-db.guard-test/socket";
process.env.PGHOST = socketDir;
process.env.PGPORT = "55439";
process.env.QUALITY_DB_ISOLATED = "1";
const forwarded = [];
net.Socket.prototype.connect = function (...args) {
  forwarded.push(args);
  return this;
};
await import("./quality-db-network-guard.mjs");

assert.throws(
  () => new net.Socket().connect({ host: "127.0.0.1", port: 5432 }),
  /Quality DB network guard blocked/,
  "TCP to an unrelated server must be denied",
);
assert.throws(
  () => new net.Socket().connect({ path: "/tmp/quality-db.other/socket/.s.PGSQL.55439" }),
  /Quality DB network guard blocked/,
  "another run's Unix socket must be denied",
);
assert.equal(forwarded.length, 0, "denied connections must not reach the socket layer");

const connection = new net.Socket();
assert.equal(
  connection.connect({ path: `${socketDir}/.s.PGSQL.55439` }),
  connection,
  "this run's private socket must be allowed",
);
assert.equal(forwarded.length, 1);
assert.deepEqual(forwarded[0][0], { path: `${socketDir}/.s.PGSQL.55439` });
console.log("quality-db network guard: denied unrelated TCP and wrong socket; allowed private socket");