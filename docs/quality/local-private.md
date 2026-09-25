# LocalForge private-use boundary

**Target:** one trusted operator on their own computer. This is not a public-hosting or multi-user security design.

## Implemented guarantees

- In both development and production, without `REPL_ID`, the Express HTTP listener binds to `127.0.0.1` (default port 5000, or configured `PORT`). It does not listen on the LAN by default.
- Before parsing bodies, routing or serving frontend files, local-mode requests must present `Host: localhost:<port>`, `127.0.0.1:<port>`, or `[::1]:<port>` (portless only for port 80). Other hostnames, ports and malformed Host values are rejected, including on frontend requests, to limit DNS rebinding against this server.
- For every local `/api` request, an Origin, if present, must be the exact same HTTP origin as the allowed Host. A `Sec-Fetch-Site` value, if present, must be `same-origin` (or `none` for safe methods only). These checks also apply to unsafe non-API methods. There is no content-type exemption: cross-origin HTML forms and text/plain posts are blocked. Requests without browser Origin/Fetch Metadata (such as local CLI clients) are permitted only with an allowed Host.
- When `REPL_ID` is present, a separate Replit-preview mode binds `0.0.0.0` and does not enforce loopback Host/Origin policy against proxy requests. This is compatibility with the Replit preview proxy, **not an access-control mode**.

## Limitations and operating rules

- Loopback is not identity or authorization. Any local process (and potentially another OS user) can send requests with an allowed Host and absent browser headers. Do not expose the port with a reverse proxy, tunnel, port forward, container publish, or firewall rule. If an external service proxies into loopback, this boundary cannot identify the remote caller.
- LocalForge has no hosted-user authentication or per-project permissions. Replit preview, even when accessible through a URL, does not add application authentication. **Do not publicly publish or deploy this application.**
- Browser Origin and Fetch Metadata protect against many hostile website requests, not malicious scripts already running on the app's own origin. Generated/published project code and previews may share the application origin. A malicious local browser extension, same-origin generated content, or client capable of forging headers can still reach the API.
- The server can launch generated projects and install dependencies. Generated code and dependency scripts can run on the host with its privileges and environment; **they are not sandboxed**. Only use trusted projects and dependencies. Keep the OS, browser, database and local model endpoints appropriately protected.
- This boundary only addresses the main Express listener. Child development servers, external services, database access and outbound calls have separate exposure and trust considerations. It does not constitute an audit or penetration test.