/**
 * The host owns the only durable browser-local store. Opaque-origin preview
 * frames receive a private MessagePort only after proving possession of a
 * per-document secret. A navigated frame can request a candidate port, but
 * no store operation is allowed until authentication succeeds over that port.
 */
export function attachStarterStorageBridge(frame: HTMLIFrameElement, projectId: string, documentSecret: string): () => void {
  if (!frame.contentWindow || !projectId || !documentSecret) return () => {};
  const target = frame.contentWindow;
  const key = `localforge-preview-project:${projectId}`;
  let closed = false;
  let channel: MessageChannel | undefined;
  let authenticated = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const revoke = () => {
    if (deadline) clearTimeout(deadline);
    channel?.port1.close();
    channel?.port2.close();
    channel = undefined;
    authenticated = false;
  };
  const onReady = (event: MessageEvent) => {
    if (closed || event.source !== target || event.data?.type !== "localforge-private-store-ready") return;
    // A ready message is untrusted: no secret, key, or records are sent to the
    // frame. Even a navigation between this check and transfer cannot grant
    // access because the receiving document must prove its secret on the port.
    if (channel) return;
    channel = new MessageChannel();
    const candidate = channel;
    const challenge = crypto.randomUUID();
    candidate.port1.onmessage = (message: MessageEvent) => {
      if (closed || channel !== candidate) return;
      const request = message.data;
      if (!authenticated) {
        if (request?.type !== "localforge-private-store-auth"
          || request.challenge !== challenge || request.proof !== documentSecret) {
          revoke();
          return;
        }
        authenticated = true;
        if (deadline) clearTimeout(deadline);
        candidate.port1.postMessage({ type: "localforge-private-store-authorized" });
        return;
      }
      if (!request || (request.op !== "read" && request.op !== "write")
        || !Number.isSafeInteger(request.id)) return;
      try {
        if (request.op === "write") {
          if (typeof request.value !== "string" || request.value.length > 1_000_000) {
            throw new Error("Saved record exceeds the 1 MB preview limit.");
          }
          window.localStorage.setItem(key, request.value);
        }
        candidate.port1.postMessage({ id: request.id, value: request.op === "read" ? window.localStorage.getItem(key) : null });
      } catch (error) {
        candidate.port1.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
      }
    };
    candidate.port1.start();
    deadline = setTimeout(revoke, 5000);
    // targetOrigin '*' is required for sandboxed opaque origins. No credential
    // travels with this transfer; authorization happens only on the port.
    target.postMessage({ type: "localforge-private-store-init" }, "*", [candidate.port2]);
    candidate.port1.postMessage({ type: "localforge-private-store-challenge", challenge });
  };
  window.addEventListener("message", onReady);
  target.postMessage({ type: "localforge-private-store-probe" }, "*");
  return () => { closed = true; window.removeEventListener("message", onReady); revoke(); };
}

// Installed only in the first-party quick preview document, before its app.
// The parent check prevents other opaque frames from spoofing initialization.
export function starterStorageBootstrap(documentSecret: string): string {
  return `
  (() => {
    const secret = ${JSON.stringify(documentSecret)};
    let port;
    let sequence = 0;
    const pending = new Map();
    const ready = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Private preview storage is unavailable. Reopen this starter project.")), 10000);
      const announce = () => window.parent.postMessage({ type: "localforge-private-store-ready" }, "*");
      window.addEventListener("message", event => {
        if (event.source !== window.parent) return;
        if (event.data?.type === "localforge-private-store-probe") { announce(); return; }
        if (event.data?.type !== "localforge-private-store-init"
          || event.ports.length !== 1 || port) return;
        port = event.ports[0];
        port.onmessage = response => {
          if (response.data?.type === "localforge-private-store-challenge") {
            port.postMessage({ type: "localforge-private-store-auth",
              challenge: response.data.challenge, proof: secret });
            return;
          }
          if (response.data?.type === "localforge-private-store-authorized") {
            clearTimeout(timeout);
            resolve();
            return;
          }
          const item = pending.get(response.data?.id);
          if (!item) return;
          pending.delete(response.data.id);
          if (response.data.error) item.reject(new Error(response.data.error));
          else item.resolve(response.data.value);
        };
        port.start();
      });
      announce();
    });
    window.addEventListener("pagehide", () => port?.close());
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
}