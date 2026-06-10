---
name: macOS AirPlay holds port 5000 (LocalForge local run)
description: Why LocalForge crashes with EADDRINUSE on a Mac and serves a blank localhost:5000.
---

macOS **AirPlay Receiver** (a ControlCenter service) listens on port **5000** by default. LocalForge's server defaults to `PORT=5000` (`server/index.ts`: `parseInt(process.env.PORT || "5000")`), so on a Mac it crashes at startup with `EADDRINUSE ... port 5000` and shuts down. Browsing `http://localhost:5000` shows a *blank* page — that's AirPlay answering, not the app (a classic misdiagnosis as a frontend bug).

**Fixes (any one):**
- Turn off System Settings -> General -> AirDrop & Handoff -> AirPlay Receiver (frees 5000).
- Set `PORT=5050` (or any free port) in the local `.env`.

**Permanent (local-install path):** `setup.sh` auto-picks 5050 when 5000 is busy (`lsof -iTCP:5000 -sTCP:LISTEN`) and writes `PORT` into `.env`; `Start LocalForge.command` reads `PORT` from `.env` for its readiness curl loop AND the browser-open URL (it used to hardcode 5000).

**Why not change the server's default port:** on Replit the app MUST serve on 5000 (other ports are firewalled), so fix it only via the local `.env`, never by changing the global default.
