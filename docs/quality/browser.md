# Browser qualification pass

Date: 2025-02-14  
Scope: one intercepted UI qualification pass; no real DB writes, cloud calls, project contents, or real API keys used.

## Harness and safety

- Fresh Playwright context with interception installed before navigation.
- External requests were aborted.
- `POST`, `PUT`, `PATCH`, and `DELETE` requests were fulfilled with synthetic success sentinels; no mutation reached a backend.
- `/api/projects` and `/api/projects/:id/versions` were served with synthetic project/version fixtures only.
- The first fixture shape was corrected after the app reported `projects.filter is not a function`; this was a malformed test fixture, not an application verdict.
- No workflow restart or application source modification was performed.

## Verified

- Desktop Home rendered at 1280x720 with sidebar navigation, Home selected, prompt composer, starter prompts, Cloud AI pill, Local AI badge, and theme control.
- Home -> Settings navigation succeeded; Settings rendered Connection, Models, Hardware, Cloud, and Interface tabs.
- Settings -> Home navigation succeeded at mobile width; mobile Home rendered at 390x844 with accessible prompt, attach, New Blank Project, connection, and theme controls.
- Keyboard Tab traversal on mobile reached the prompt, attach button, New Blank Project, connection pill (`AI connection: Cloud AI`), and theme toggle.
- Desktop horizontal overflow metrics were clean: `scrollWidth=1280`, `clientWidth=1280`, `bodyScrollWidth=1280`.
- Mobile Home showed no apparent horizontal overflow. Mobile Settings remained vertically usable, but the horizontal settings tab strip was visibly clipped/scrollable at 390px.
- Cloud settings were discovered via the Cloud tab/search. Master Cloud and OpenAI provider were enabled without entering a key.
- OpenAI API key remained blank and Test remained disabled.
- Save Cloud Settings produced the UI acknowledgement: `Cloud settings saved` / `Cloud provider configurations updated.` The mutation was intercepted.
- After reload and reselecting Cloud, persistence was verified: `cloud=true`, `openai=true`, `key=''`, `testDisabled=true`.
- No runtime error overlay remained after correcting the synthetic fixture shape.

## Gaps and issues

- No version panel/project editor was reached in this pass, so version save/compare/restore/reload could not be verified.
- No real AI journey, DB-backed project journey, external cloud request, or real project contents were exercised by design.
- Cloud provider key was intentionally left blank; no real key was used.
- Browser warning observed: `Password field is not contained in a form`.
- One expected blocked-resource log (`net::ERR_BLOCKED_BY_CLIENT.Inspector`) came from the safety interception.
- A transient loading spinner appeared during Home/Settings transitions before the shell settled; it resolved without an application error.