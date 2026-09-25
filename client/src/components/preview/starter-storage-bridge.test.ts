// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageChannel } from "node:worker_threads";
import { attachStarterStorageBridge } from "./starter-storage-bridge";

vi.stubGlobal("MessageChannel", MessageChannel);
afterEach(() => window.localStorage.clear());

function frameWithPort() {
  const ports: MessagePort[] = [];
  const grants: unknown[] = [];
  const target = { postMessage: (payload: unknown, _origin: string, transferred?: MessagePort[]) => {
    grants.push(payload);
    if (transferred) ports.push(transferred[0]);
  } };
  const frame = { contentWindow: target } as unknown as HTMLIFrameElement;
  const ready = () => window.dispatchEvent(new MessageEvent("message", {
    source: target as unknown as Window, data: { type: "localforge-private-store-ready" },
  }));
  return { frame, ports, grants, ready };
}

function receive(port: MessagePort, request: Record<string, unknown>): Promise<any> {
  return new Promise(resolve => {
    port.onmessage = event => resolve(event.data);
    port.start();
    port.postMessage(request);
  });
}

async function authenticate(port: MessagePort, proof: string) {
  const challenge = await new Promise<any>(resolve => {
    port.onmessage = event => resolve(event.data);
    port.start();
  });
  expect(challenge.type).toBe("localforge-private-store-challenge");
  return receive(port, { type: "localforge-private-store-auth", challenge: challenge.challenge, proof });
}

describe("document-bound private preview storage capability", () => {
  it("does not transfer on load alone, and does not include the secret in the port grant", async () => {
    const frame = frameWithPort();
    const close = attachStarterStorageBridge(frame.frame, "one", "doc-secret");
    try {
      expect(frame.ports).toHaveLength(0);
      frame.ready();
      expect(frame.ports).toHaveLength(1);
      expect(frame.grants).toEqual([
        { type: "localforge-private-store-probe" },
        { type: "localforge-private-store-init" },
      ]);
      frame.ports[0].postMessage({ id: 1, op: "write", value: "stolen" });
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(window.localStorage.getItem("localforge-preview-project:one")).toBeNull();
    } finally {
      close();
    }
  });

  it("requires the document secret before store ops and binds the port to one project", async () => {
    const first = frameWithPort();
    const second = frameWithPort();
    const closeFirst = attachStarterStorageBridge(first.frame, "project-one", "first-document");
    const closeSecond = attachStarterStorageBridge(second.frame, "project-two", "second-document");
    try {
      first.ready();
      second.ready();
      expect(await authenticate(first.ports[0], "first-document"))
        .toEqual({ type: "localforge-private-store-authorized" });
      expect(await authenticate(second.ports[0], "second-document"))
        .toEqual({ type: "localforge-private-store-authorized" });
      expect((await receive(first.ports[0], { op: "write", id: 1, value: "private-one",
        projectId: "project-two", key: "localforge-preview-project:project-two" })).error).toBeUndefined();
      expect((await receive(second.ports[0], { op: "read", id: 2, projectId: "project-one" })).value).toBeNull();
      expect((await receive(first.ports[0], { op: "read", id: 3 })).value).toBe("private-one");
    } finally {
      closeFirst();
      closeSecond();
    }
  });

  it("rejects a spoofed ready and an external document missing the proof after navigation", async () => {
    const frame = frameWithPort();
    const closeOld = attachStarterStorageBridge(frame.frame, "project-one", "old-document");
    frame.ready();
    expect(await authenticate(frame.ports[0], "old-document"))
      .toEqual({ type: "localforge-private-store-authorized" });
    await receive(frame.ports[0], { id: 1, op: "write", value: "private-one" });
    closeOld(); // iframe onLoad revokes the previous document's port
    try { frame.ports[0].postMessage({ id: 3, op: "write", value: "stale-port-write" }); } catch { /* closed ports may throw */ }
    const closeNew = attachStarterStorageBridge(frame.frame, "project-one", "old-document");
    try {
      window.dispatchEvent(new MessageEvent("message", {
        source: {} as Window, data: { type: "localforge-private-store-ready" },
      }));
      expect(frame.ports).toHaveLength(1);
      frame.ready(); // foreign document may pretend to be ready, but lacks proof
      expect(frame.ports).toHaveLength(2);
      frame.ports[1].postMessage({ type: "localforge-private-store-auth", proof: "guessed" });
      frame.ports[1].postMessage({ id: 2, op: "write", value: "stolen" });
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(window.localStorage.getItem("localforge-preview-project:project-one")).toBe("private-one");
      frame.ready();
      expect(frame.ports).toHaveLength(3);
    } finally {
      closeNew();
    }
  });
});