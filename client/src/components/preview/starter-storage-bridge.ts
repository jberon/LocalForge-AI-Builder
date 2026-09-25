/**
 * The host owns the only durable browser-local store. Opaque-origin preview
 * frames receive a private MessagePort, never a host origin, storage key or
 * selectable project id. The port is transferred to this exact iframe Window.
 */
export function attachStarterStorageBridge(frame: HTMLIFrameElement, projectId: string): () => void {
  if (!frame.contentWindow || !projectId) return () => {};
  const target = frame.contentWindow;
  const channel = new MessageChannel();
  const key = `localforge-preview-project:${projectId}`;
  channel.port1.onmessage = (event: MessageEvent) => {
    const request = event.data;
    if (!request || (request.op !== "read" && request.op !== "write")
      || !Number.isSafeInteger(request.id)) return;
    try {
      if (request.op === "write") {
        if (typeof request.value !== "string" || request.value.length > 1_000_000) {
          throw new Error("Saved record exceeds the 1 MB preview limit.");
        }
        window.localStorage.setItem(key, request.value);
      }
      channel.port1.postMessage({ id: request.id, value: request.op === "read" ? window.localStorage.getItem(key) : null });
    } catch (error) {
      channel.port1.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
    }
  };
  channel.port1.start();
  // targetOrigin '*' is necessary for sandboxed opaque origins. No host
  // window message handler accepts requests: only the transferred port does.
  target.postMessage({ type: "localforge-private-store-init" }, "*", [channel.port2]);
  return () => { channel.port1.close(); channel.port2.close(); };
}

// Installed only in the first-party quick preview document, before its app.
// The parent check prevents other opaque frames from spoofing initialization.
export const starterStorageBootstrap = `
  (() => {
    let port;
    let sequence = 0;
    const pending = new Map();
    const ready = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Private preview storage is unavailable. Reopen this starter project.")), 5000);
      window.addEventListener("message", event => {
        if (event.source !== window.parent || event.data?.type !== "localforge-private-store-init"
          || event.ports.length !== 1 || port) return;
        port = event.ports[0];
        port.onmessage = response => {
          const item = pending.get(response.data?.id);
          if (!item) return;
          pending.delete(response.data.id);
          if (response.data.error) item.reject(new Error(response.data.error));
          else item.resolve(response.data.value);
        };
        port.start();
        clearTimeout(timeout);
        resolve();
      });
    });
    function request(op, value) {
      return ready.then(() => new Promise((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        port.postMessage({ id, op, value });
      }));
    }
    Object.defineProperty(window, "__LOCALFORGE_PREVIEW_STORE__", {
      value: Object.freeze({ read: () => request("read"), write: value => request("write", value) }),
      writable: false, configurable: false,
    });
  })();
`;