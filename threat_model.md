# LocalForge threat model (static review)

## Modes and assets

**Intended local-first single-user mode:** one trusted operator controls the UI, projects and LLM configuration; the API should be reachable only from the operator's machine. Production binds `127.0.0.1`, while development binds `0.0.0.0` (`server/index.ts:113-115`). Loopback is a network boundary, not a user identity or CSRF defense. **Advertised public mode:** README `:93-102` explicitly offers a public always-online URL. A public visitor must be treated as untrusted; current route mounting does not authenticate users (`server/routes.ts:158-225`). There is no basis to assume project ownership separation.

Assets: project prompts/code/files, database rows, configured cloud/Git/deploy credentials, host environment/filesystem and network, LLM credits, webhook targets, published apps, and availability. Trust boundaries: internet/LAN → Express API; API → DB; API → local builder/npm and host; API → outbound LLM/third-party URLs; generated/LLM-suggested code → workspace/filesystem; generated HTML → preview/published browser origin; API response → logs.

## Threat actors and representative paths

| Actor/input | Boundary crossed | Code evidence | Impact if exposed |
| --- | --- | --- | --- |
| Public/LAN visitor | API to other projects and DB | `server/routes/projects.ts:31-39,66-89`; `server/routes/database.ts:80-105,107-160` | Data disclosure, tampering or expensive queries; SQL “read-only” check is not a DB role. |
| Visitor or compromised project/LLM output | Stored files/imports to host process | `server/routes/local-build.ts:16-52`; `server/services/project-template.service.ts:226-249,254-306`; `server/services/local-project-builder.service.ts:130-153,245-258,299-305` | Untrusted dependency lifecycle scripts can run during npm install with server environment; generated app is served by host process. |
| Visitor or malicious model response | Self-edit to workspace | `server/routes/self-edit.ts:22-38,45-68,95-129`; `server/services/self-edit.service.ts:316-336,371-443` | Unauthorized file read/write; denylist and health check are not security isolation. |
| Caller-supplied URL | Host outbound network | `server/routes/llm.ts:59-63,408-484`; `server/routes/agent-queue.ts:514-530`; `server/services/webhook-delivery.service.ts:59-72` | SSRF, internal reachability and outbound requests with caller-supplied credentials; no internal URL was fetched during this audit. |
| Generated app/browser visitor | Preview/published content to platform origin | `client/src/components/preview/preview-iframe.tsx:66-77,99-111,238-249`; `server/routes.ts:296-304` | Platform API access by untrusted JavaScript, browser isolation failure; exact browser effects untested. |
| API response | Logs/credential disclosure | `server/routes/llm.ts:500-507`; `server/llm-client.ts:133-139`; `server/index.ts:49-70` | Configured cloud key may be returned and logged; no real secret was inspected. |

## Security objectives and decisions required

1. Decide whether product is **local-only** or **public multi-user**. For local-only, bind all modes to loopback, document firewall/localhost browser threats and disable remote publishing/build endpoints if unnecessary. For public, require approved authentication, per-project authorization and CSRF/session model across all API/stream/background routes before launch.
2. Treat generated/imported/LLM code as hostile: isolate host execution and previews on least-privilege separate origins/processes, with egress and resource limits. Do not rely on file-path filtering, package scripts, sandbox attributes or auto-rollback alone.
3. Define outbound URL policy and protected secret lifecycle; separate read-only DB credentials from normal writer credentials; avoid JSON response-body logging.
4. Validate security gates with offline unit tests (fake DB, fake HTTP, fake child-process, temporary filesystem) and an approved isolated staging review. No live adversarial tests, credential access or DB mutation were performed for this document.

Public deployment is **blocked pending those architecture decisions and controls**. This model is based on inspected source paths, not proof of exploitation in a running environment.