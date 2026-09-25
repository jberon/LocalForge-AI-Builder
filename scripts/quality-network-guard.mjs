// Preloaded into unit-test workers: only TCP connections to servers started
// inside this process are allowed. In particular localhost:5000 is not a fixture.
import net from "node:net";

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
  // Supertest reads server.address().port and connects before the asynchronous
  // "listening" event; Node already exposes the bound ephemeral port here.
  registerPort(this);
  return result;
};

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  // node:http and Supertest pass net._normalizeArgs' [options, callback]
  // as a single argument; direct Socket.connect calls pass options directly.
  const normalized = Array.isArray(args[0]) ? args[0] : args;
  const target = normalized[0];
  const port = typeof target === "number" ? target
    : target && typeof target === "object" ? Number(target.port)
    : NaN;
  const host = typeof normalized[1] === "string" ? normalized[1]
    : target && typeof target === "object" ? target.host ?? target.hostname
    : undefined;
  if (!Number.isInteger(port) || !listeningPorts.has(port) ||
      (host && !["localhost", "127.0.0.1", "::1"].includes(host))) {
    throw new Error(`Unit test network access blocked (${host ?? "local"}:${port || "socket"}). Mock external services; live API tests belong in the gated integration suite.`);
  }
  return connect.apply(this, args);
};