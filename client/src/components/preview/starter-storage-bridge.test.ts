// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageChannel } from "node:worker_threads";
import { attachStarterStorageBridge } from "./starter-storage-bridge";

vi.stubGlobal("MessageChannel", MessageChannel);
afterEach(() => window.localStorage.clear());

function frameWithPort() {
  let port: MessagePort | undefined;
  const frame = {
    contentWindow: { postMessage: (_payload: unknown, _origin: string, transferred: MessagePort[]) => {
      port = transferred[0];
      port.start();
    } },
  } as unknown as HTMLIFrameElement;
  return { frame, port: () => port! };
}

function send(port: MessagePort, request: Record<string, unknown>): Promise<{ value?: string | null; error?: string }> {
  return new Promise(resolve => {
    port.onmessage = event => resolve(event.data);
    port.postMessage(request);
  });
}

describe("private preview storage capability", () => {
  it("binds a port to one project and ignores arbitrary keys or project IDs from a frame", async () => {
    const one = frameWithPort();
    const two = frameWithPort();
    const closeOne = attachStarterStorageBridge(one.frame, "project-one");
    const closeTwo = attachStarterStorageBridge(two.frame, "project-two");
    try {
      expect((await send(one.port(), { op: "write", id: 1, value: "private-one",
        projectId: "project-two", key: "localforge-preview-project:project-two" })).error).toBeUndefined();
      expect((await send(two.port(), { op: "read", id: 2,
        projectId: "project-one", key: "localforge-preview-project:project-one" })).value).toBeNull();
      expect((await send(one.port(), { op: "read", id: 3, projectId: "project-two" })).value).toBe("private-one");
      expect(window.localStorage.getItem("localforge-preview-project:project-one")).toBe("private-one");
      expect(window.localStorage.getItem("localforge-preview-project:project-two")).toBeNull();
    } finally {
      closeOne();
      closeTwo();
    }
  });
});