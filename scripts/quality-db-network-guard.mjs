// Only this run's private PostgreSQL socket and in-process Supertest listeners
// are reachable from the migration/test Node processes.
import net from "node:net";

const socketDir = process.env.PGHOST;
if (process.env.QUALITY_DB_ISOLATED !== "1" ||
    !/^\/tmp\/quality-db\.[^/]+\/socket$/.test(socketDir ?? "")) {
  throw new Error("Refusing quality DB networking without a private socket");
}

const listeningPorts = new Set();
const portsByServer = new WeakMap();
function registerPort(server) {
  const address = server.address();
  if (address && typeof address !== "string") {
    listeningPorts.add(address.port);
    portsByServer.set(server, address.port);
  }
}
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  this.once("listening", () => registerPort(this));
  this.once("close", () => {
    const port = portsByServer.get(this);
    if (port !== undefined) listeningPorts.delete(port);
    portsByServer.delete(this);
  });
  const result = listen.apply(this, args);
  registerPort(this);
  return result;
};

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const normalized = Array.isArray(args[0]) ? args[0] : args;
  const target = normalized[0];
  const path = typeof target === "string" ? target
    : target && typeof target === "object" ? target.path : undefined;
  const port = typeof target === "number" ? target
    : target && typeof target === "object" ? Number(target.port) : NaN;
  const host = typeof normalized[1] === "string" ? normalized[1]
    : target && typeof target === "object" ? target.host ?? target.hostname : undefined;
  if (path !== `${socketDir}/.s.PGSQL.${process.env.PGPORT}` &&
      !(Number.isInteger(port) && listeningPorts.has(port) &&
        (!host || ["localhost", "127.0.0.1", "::1"].includes(host)))) {
    throw new Error("Quality DB network guard blocked a connection outside the private socket or in-process listener");
  }
  return connect.apply(this, args);
};