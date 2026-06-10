# LocalForge

Privacy-first, AI-powered web application builder. Generates working React code from natural language descriptions using local or cloud LLMs. Built with React 18, Vite, Express, and PostgreSQL.

For an architectural overview and user preferences see [`replit.md`](./replit.md).

## Easiest install (recommended)

No command-line know-how needed — just two one-time installs, then double-click:

1. **Install Node.js** — download the **LTS** installer from [nodejs.org](https://nodejs.org) and run it.
2. **Install PostgreSQL** — on a Mac the simplest option is [Postgres.app](https://postgresapp.com): download it, drag it to Applications, open it, and click **Initialize**.
3. **First time only — double-click `Start LocalForge.command`.** It sets everything up for you (dependencies, settings, database) — a few minutes, shown in a small window — and unlocks the app icon.
4. **From then on, double-click the `LocalForge` app** (the one with the orange icon) whenever you want to use it. Your browser opens automatically (usually at **http://localhost:5000**, or **5050** if port 5000 is taken by macOS AirPlay).

> The very first time, macOS may block it because it isn't from the App Store. Right-click **`Start LocalForge.command`** → **Open** → **Open**. If macOS still refuses (macOS Sequoia / 15 and newer), open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**, then try once more. You only do this once. Keep the small window that appears open while you use LocalForge — closing it stops the app.

> **Keep it with your other apps.** Drag the `LocalForge` icon onto your **Dock** for one-click access, or move it into your **Applications** folder (it appears in Launchpad like any normal app). After the first-time setup has run once, the icon remembers where its files live, so it keeps working even from Applications.

Prefer the terminal, or on Windows? Run `bash setup.sh` once, then `npm run dev`. (Running `bash setup.sh` also clears the macOS block so the app icon works.) The full manual walkthrough is below.

## Running locally (macOS / Linux / Windows)

### 1. Prerequisites

- **Node.js 20+** — check with `node -v`. Install via [nvm](https://github.com/nvm-sh/nvm) or [the official installer](https://nodejs.org).
- **PostgreSQL 14+** running locally.
  - macOS (Homebrew): `brew install postgresql@16 && brew services start postgresql@16`
  - Create the database: `createdb localforge`
- **(Optional) [LM Studio](https://lmstudio.ai/)** if you want fully local LLM inference. Start its server (default `http://localhost:1234/v1`) and load a coder model (e.g. Qwen2.5-Coder-14B).
- **(Optional) Playwright browsers** if you plan to run the E2E test suite: `npm run test:e2e:install` (downloads Chromium only). On Linux you may also need `npx playwright install-deps` for system libraries.

### 2. Install dependencies

```bash
git clone <your-fork-url>
cd localforge
# Skip Playwright's ~1GB browser download (only needed for the optional E2E
# tests; add later with `npm run test:e2e:install`). Without this the install
# can appear frozen for a long time.
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Open `.env` and set:

- `DATABASE_URL` — e.g. `postgres://your-mac-user@localhost:5432/localforge`
- `SESSION_SECRET` — any long random string. Generate one with:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```
- AI model keys do **not** go in `.env`. Local models need no key (you point the app at LM Studio in-app); cloud models (OpenAI / Groq / Together) are entered inside the app under **Settings → Cloud** and stored in the database. The built-in "Test Mode" uses Replit's own AI integration and only works while running on Replit — see the note in step 6.

### 4. Push the database schema

```bash
set -a; source .env; set +a   # load DATABASE_URL from .env
npm run db:push
```

This creates every table (projects, project_templates, knowledge bases, etc.) directly from the Drizzle schema. Re-run any time you pull schema changes.

### 5. Start the dev server

```bash
npm run dev
```

The app serves both the API and the Vite frontend on **http://localhost:5000**.

### 6. Configure your LLM (in-app)

Open the app → **Settings** → **Connection** tab.

- **Local LM Studio:** point the endpoint at `http://localhost:1234/v1` and select your loaded model.
- **Cloud providers:** add an API key for OpenAI, Groq, or Together AI.
- **Test Mode:** the built-in Replit AI integration. It relies on Replit-provided credentials, so it works **only while running on Replit** — in a local run it's unavailable. Locally, use LM Studio or a cloud key (Settings → Cloud) instead.

## Production build

```bash
npm run build
npm start
```

The compiled bundle lives in `dist/`. The production server reads the same `.env` file.

## Deploying on Replit (optional)

You only need this if you want a **public, always-online** copy of LocalForge at
a URL. For private use with your local models, run it locally (above) — you don't
need to deploy and nothing is billed.

> **Local models don't work on a cloud deployment.** A deployed app runs in
> Replit's cloud, where `localhost` is the cloud server, not your computer, so it
> can't reach an LM Studio on your machine. In the cloud it uses Replit AI (Test
> Mode) or a cloud API key instead. Local models only work when you run LocalForge
> locally.

**Nothing is charged until you click Publish.** The Publish pane shows the exact
cost before you confirm.

### Choosing a deployment type

| Type | Best for | Tradeoffs |
| --- | --- | --- |
| **Reserved VM** | Long **Deep Build** generations (multi-minute SSE streams) and always-on **Autopilot / Business Hub** background loops | Always running, flat monthly cost regardless of traffic |
| **Autoscale** | Light, bursty use | Usage-based and scales to zero (cheaper), but caps how long a single request can run — long generations can be cut off, and background loops won't run while idle |

### Switching between them

The deployment type lives in `.replit` under `[deployment]`:

```toml
[deployment]
deploymentTarget = "vm"          # or "autoscale"
run   = ["npm", "run", "start"]  # keep this — it sets NODE_ENV=production
build = ["npm", "run", "build"]
```

You can also change it from the **Publish** pane → **Advanced** before publishing.

> **Keep the run command as `npm run start`.** The server only serves the built
> frontend when `NODE_ENV=production`; a bare `node dist/index.cjs` leaves it unset
> and the live site comes up with a working API but no UI.

## Migrating data from Replit

If you've been using LocalForge on Replit and want to bring your projects, templates, and other data along:

1. From the Replit shell:
   ```bash
   pg_dump "$DATABASE_URL" --no-owner --no-acl > backup.sql
   ```
2. Download `backup.sql`.
3. On your Mac, with the local `localforge` database created and empty:
   ```bash
   psql localforge < backup.sql
   ```

Also copy any values you stored in Replit Secrets (e.g. `OPENAI_API_KEY`) into your local `.env`.

## Notes on Replit-specific tooling

`vite.config.ts` pulls in three Replit dev plugins (`@replit/vite-plugin-runtime-error-modal`, `@replit/vite-plugin-cartographer`, `@replit/vite-plugin-dev-banner`). They are gated on the `REPL_ID` environment variable, so they install harmlessly on your Mac but never activate. No code changes needed.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server (Express + Vite) on port 5000 |
| `npm run build` | Build the production bundle into `dist/` |
| `npm start` | Run the production bundle |
| `npm run check` | Type-check the project with `tsc` |
| `npm run db:push` | Apply the Drizzle schema to the database |
| `npm run test:e2e:install` | Download the Chromium browser Playwright needs (run once) |
| `npm run test:e2e` | Run the Playwright end-to-end test suite (headless) |
| `npm run test:e2e:headed` | Run the suite with a visible browser window |
| `npm run test:e2e:ui` | Open the Playwright UI runner for interactive debugging |

## End-to-end tests

LocalForge ships with a Playwright suite in [`e2e/`](./e2e) that exercises the
real app via a headless browser. It currently covers the global keyboard
shortcuts (⌘, / ⌘/ / ⌘B / ⌘↑↓) and the idle "⌘/ to focus" tip pill on the
home screen.

1. Start the dev server in one terminal: `npm run dev`
2. In another terminal, run the suite once to download the browser:
   `npm run test:e2e:install`
3. Run the tests: `npm run test:e2e`

The test runner reads `PLAYWRIGHT_BASE_URL` (defaults to
`http://localhost:5000`) so you can point it at a different port or even a
remote preview URL. Specs are plain TypeScript files matching
`e2e/*.spec.ts` — add new ones alongside the existing
`home-shortcuts.spec.ts`.

## Troubleshooting

- **`npm install` hangs or fails with `ENOTFOUND package-firewall.replit.local`** — a copy downloaded from Replit ships a `package-lock.json` whose download URLs point at Replit's internal package mirror, which only works inside Replit. Running `bash setup.sh` (or `Start LocalForge.command`) fixes this automatically. To fix it by hand, repoint the lock file at the public registry and reinstall:
  ```bash
  sed -i '' 's#http://package-firewall.replit.local/npm/#https://registry.npmjs.org/#g' package-lock.json   # macOS
  # GNU/Linux: drop the '' after -i
  rm -rf node_modules && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
  ```
- **`relation "..." does not exist`** — you forgot to run `npm run db:push`.
- **`SESSION_SECRET` errors** — make sure `.env` is populated and the dev server was restarted after editing it.
- **`Connection error.` in the LLM status banner** — LM Studio isn't running or the endpoint is wrong. Either start LM Studio or switch to Test Mode / a cloud provider in Settings.
- **Port 5000 already in use / blank page at `localhost:5000`** — macOS's **AirPlay Receiver** listens on port 5000. `setup.sh` now auto-switches LocalForge to 5050 when 5000 is busy and writes `PORT` into `.env` (and `Start LocalForge.command` opens whichever port `.env` specifies). You can also set `PORT=5050` (or any free port) in `.env` yourself, or turn off **System Settings → General → AirDrop & Handoff → AirPlay Receiver**.
- **`npm run build` runs out of memory** (`Reached heap limit Allocation failed`) — give Node a bigger heap: `NODE_OPTIONS=--max-old-space-size=4096 npm run build`. Only the production build needs this; `npm run dev` does not.
