# LocalForge

**Privacy-First AI App Builder** — Generate working React applications from natural language using local or cloud LLMs.

LocalForge is a full-stack web application that connects to LM Studio (or cloud providers like OpenAI, Groq, and Together AI) to generate, preview, and iterate on React/TypeScript applications through a chat-based interface. It prioritizes complete data ownership, offline capability, and model flexibility.

## Features

### AI-Powered Code Generation
- **Natural Language to Code** — Describe what you want to build and get working React/TypeScript applications
- **Plan & Build Modes** — Two-stage generation: plan architecture first, then execute the build
- **Tiered Build Modes** — Choose **Quick Fix** (scoped edits, 10–60s), **Build** (full generation, 1–10min), or **Deep Build** (multi-feature decomposition, 10–30min). Auto-detected from prompt complexity or selectable in the prompt composer.
- **Discussion Mode** — Chat about ideas before committing to code generation
- **Design Mode** — Visual editing with an interactive overlay for inspecting and modifying UI elements
- **Component Decomposition** — Break complex apps into independent components for parallel generation
- **Multi-File Project Architecture** — Generate full project structures with proper separation of concerns; supports `[FILE: path]` and `// FILE: path` formats with unified parsing and refinement merging

### AI Dream Team
Configure dual models to activate collaborative AI agents:

| Agent | Role | Expertise |
|-------|------|-----------|
| **Aria** | Product Architect | System design, planning, architecture |
| **Forge** | Senior Engineer | React/TypeScript implementation |
| **Pixel** | UX Designer | Interface design, accessibility, styling |
| **Scout** | Research Analyst | Market research, documentation |
| **Sentinel** | Quality Guardian | Testing, code review, security |

Plus **Dynamic Specialists** — The reasoning model recruits industry experts (healthcare, finance, etc.) as needed.

### Continuous Work Mode (Autopilot)
An autonomous AI team that runs continuous development cycles — plan, build, test, and iterate without manual intervention.

### Business Hub
A full autonomous AI business team with six operational phases:
- **Research** — Market analysis with real competitor data via web search
- **Strategy** — Business planning with TAM/SAM/SOM market sizing
- **Marketing** — Content strategy and positioning
- **Growth** — User acquisition and retention planning
- **Finance** — Revenue modeling and cost analysis
- **Review** — Performance evaluation and iteration

Includes deliverable export (PDF/Markdown/ZIP), source attribution badges, and goal/KPI tracking.

### Knowledge Base
Per-project research engine with:
- LLM-powered topic suggestion and web search
- TF-IDF indexing for semantic retrieval
- Automatic injection of research context into code generation prompts
- Manual entry support and SSE streaming for progress

### Smart Code Quality
- **Pre-flight Validation** — esbuild virtual-file bundling catches syntax/runtime errors before preview
- **Auto-Fix Loop** — Automated error correction with up to 3 retries
- **Generation Retry** — Classifies failures and adjusts parameters (temperature, model tier) automatically
- **Incremental Updates** — Analyzes prompts to apply targeted patches instead of full regeneration
- **Quality Scoring** — Automated code quality assessment (0-100)
- **Error Learning** — Persists fix patterns to PostgreSQL for smarter future corrections

### Cross-Project Intelligence
- **Component Memory** — Tracks successful patterns across projects with success scoring
- **Keyword Recommendations** — Suggests relevant components from other projects during generation
- **Star/Pin** — Favorite components for quick reuse

### Performance Profiles
Three hardware-aware profiles tunable from the Settings page:
- **Efficiency** — Lower resources, faster responses
- **Balanced** — Default speed/quality balance
- **Performance** — Maximum quality and parallelism

### Multi-Target Native Export
Generate scaffolding for:
- **Capacitor** — iOS and Android
- **Electron** — macOS, Windows, Linux
- **PWA** — Progressive Web App

### Visual Tools
- **Visual Design Canvas** — Spatial, zoomable canvas for exploring and comparing design mockups at mobile/tablet/desktop viewports before committing to code; approved frames can be promoted to project code
- **Figma Design Import** — Paste a Figma file/frame URL to import the component tree (with styles, spacing, typography) and route it through the generation pipeline as high-fidelity React + Tailwind components
- **Project Asset Manager** — Drag-and-drop upload zone for images, fonts, JSON, and CSV files; asset paths are automatically injected into the system prompt so the LLM can reference them
- **Project Code Search** — IDE-level full-project search with regex mode, case sensitivity, file-type filters, and search-and-replace

### Developer Experience
- **Live Preview** — Real-time app preview as code is generated, with automatic Vite dev server and `esbuild-wasm` in-browser fallback
- **Version History & Snapshots** — Checkpoint-based version control with automatic snapshots, diffs, and rollback
- **Component Library** — Browse and manage generated components
- **Prompt Message Queue** — Stack multiple prompts; the queue auto-executes them sequentially with pause/resume, reorder, inline edit, and remove
- **Background Task Planner** — Kanban board where the AI autonomously drafts detailed build instructions for queued tasks
- **Share & Export** — Export projects as ZIP with optional Docker/CI-CD configs
- **One-Click Cloud Deployment** — Deploy to Netlify or Railway with a built-in monitoring dashboard (health checks, logs, analytics, QR code, status badge)
- **Command Palette** — Quick actions via keyboard shortcuts
- **Analytics Dashboard** — LLM usage metrics and performance insights
- **E2E Testing Pipeline** — Automated Playwright-based test generation, execution, and test-fix loop

### Safety & Privacy
- **Security Scanner** — Rule-based vulnerability detection (XSS, hardcoded secrets, eval/innerHTML, SQL injection, prototype pollution, etc.) integrated into the code quality pipeline
- **Smart Error Boundaries** — Auto-retry transient errors with context-specific recovery suggestions and navigation to relevant settings
- **Platform Self-Edit** — Modify LocalForge's own source code via natural language with safety guardrails
- **Privacy Controls** — Air-Gap Mode, Data Locality Dashboard, and Privacy Badge for complete data control

### LLM Provider Support
- **LM Studio** — Local inference for complete privacy (recommended)
- **OpenAI** — GPT models via API key
- **Groq** — Fast inference cloud provider
- **Together AI** — Open-source model hosting
- **Test Mode** — Built-in Replit AI integration for testing without a local setup

## Requirements

- **Node.js 18+**
- **PostgreSQL** database
- **LM Studio** (recommended) OR a cloud provider API key (OpenAI, Groq, Together AI)

### Recommended Local Models
For LM Studio with 48GB+ RAM:
- **Coding**: `qwen2.5-coder-32b-instruct`, `deepseek-coder-v2-lite-instruct`
- **General/Planning**: `qwen2.5-32b-instruct`, `llama-3.1-70b-instruct-q4`
- **Fast**: `qwen2.5-coder-7b-instruct`, `codellama-7b-instruct`

For systems with less RAM, 7B-14B parameter models work well at lower quality.

## Installation

LocalForge runs as a web application on any OS that supports Node.js (macOS, Linux, Windows). Optional Electron packaging is available for desktop builds.

```bash
# 1. Clone the repository
git clone <repository-url>
cd localforge

# 2. Install dependencies
npm install

# 3. Set up environment variables
#    DATABASE_URL must point to a running PostgreSQL instance.
#    SESSION_SECRET can be any random string.
export DATABASE_URL="postgresql://user:password@localhost:5432/localforge"
export SESSION_SECRET="your-random-secret-string"

# 4. Create database tables
npm run db:push

# 5. Start the application (frontend + backend on a single port)
npm run dev
```

Open your browser to `http://localhost:5000`.

> **PostgreSQL not installed?** Install via Homebrew (`brew install postgresql`), apt (`sudo apt install postgresql`), the official installer at https://www.postgresql.org/download/, or any managed provider (Neon, Supabase, Railway, etc.).

## Quick Start

1. **Start the app** with `npm run dev`
2. **Configure an LLM provider** in Settings:
   - **Local**: Install [LM Studio](https://lmstudio.ai), load a model, and set the endpoint (default: `http://localhost:1234/v1`)
   - **Cloud**: Enter an API key for OpenAI, Groq, or Together AI in the Cloud tab
3. **Create a project** and start chatting

### Example Prompts

```
Build a task manager with categories, due dates, and priority levels

Create a recipe app where I can save and search my favorite recipes

Make a habit tracker with streaks and weekly statistics
```

## Configuration

### Settings Page (`/settings`)
LocalForge uses a unified Settings page with tabs that progressively reveal based on experience level:

| Tab | Level | Description |
|-----|-------|-------------|
| **Connection** | Beginner+ | LM Studio endpoint and connectivity |
| **Interface** | Beginner+ | Theme, layout, experience level |
| **Models** | Intermediate+ | Dual model configuration (planner/builder) |
| **Hardware** | Intermediate+ | Performance profiles and model recommendations |
| **Cloud** | Intermediate+ | Cloud LLM provider API keys |
| **Privacy** | Advanced | Air-gap mode and data locality dashboard |

### Dual Model Setup (AI Dream Team)
For best results, configure two models:
- **Planner**: A reasoning-focused model (e.g., `qwen2.5-32b-instruct`)
- **Builder**: A code-focused model (e.g., `qwen2.5-coder-32b-instruct`)

## Architecture

```
localforge/
├── client/                     # React 18 frontend (Vite + TypeScript)
│   └── src/
│       ├── components/         # UI components
│       │   ├── agents/         # AI agent management
│       │   ├── analytics/      # Analytics dashboard
│       │   ├── business-hub/   # Business Hub UI
│       │   ├── chat/           # Chat interface
│       │   ├── continuous-work/ # Autopilot UI
│       │   ├── design-canvas/  # Visual Design Canvas
│       │   ├── documentation/  # In-app documentation viewer
│       │   ├── mobile/         # Mobile-responsive components
│       │   ├── settings/       # Settings tabs (hardware, models, cloud, …)
│       │   ├── sidebar/        # Navigation sidebar
│       │   ├── ui/             # Shadcn component library
│       │   └── visual-editor/  # Visual editing overlay
│       ├── contexts/           # React contexts (experience level, queue, …)
│       ├── hooks/              # Custom hooks (theme, toast, queue executor)
│       ├── lib/                # Utilities (error classifier, query client)
│       └── pages/              # Page components (home, settings, business-hub)
├── server/                     # Express.js 5 backend
│   ├── generators/             # Code generators (schema, routes, testing)
│   ├── lib/                    # Core utilities
│   │   ├── llm-response-schemas.ts  # Zod schemas for LLM responses
│   │   ├── m4-pro-config.ts         # Hardware detection & performance profiles
│   │   ├── circuit-breaker.ts       # LLM circuit breaker
│   │   ├── correlation-logger.ts    # Tracing & structured logging
│   │   └── sse.ts                   # Server-Sent Events helpers
│   ├── middleware/             # Express middleware (rate limiting, auth)
│   ├── prompts/                # Consolidated prompt templates
│   │   ├── generation.ts       # Code generation prompts
│   │   └── dream-team.ts       # Dream Team agent prompts
│   ├── repositories/           # Data access layer
│   ├── routes/                 # API routes
│   │   ├── generation/         # Plan/build/chat/team endpoints
│   │   ├── optimization/       # Performance & analysis endpoints
│   │   ├── business-hub.ts     # Business Hub API
│   │   ├── knowledge-base.ts   # Knowledge Base API
│   │   ├── design-canvas.ts    # Design Canvas persistence
│   │   ├── deploy.ts           # Cloud deployment
│   │   └── llm.ts              # LLM/hardware/profile endpoints
│   ├── services/               # Business logic (60+ services)
│   │   ├── agent-queue/        # Job queue management
│   │   ├── autofix/            # Auto-fix loop
│   │   ├── business-hub/       # Business Hub agents
│   │   ├── code-quality/       # Code quality pipeline
│   │   ├── intelligence/       # Smart context, decomposition, RAG
│   │   └── orchestrator/       # LLM orchestration & JSON parsing
│   └── workers/                # Worker threads
├── shared/                     # Shared types and schemas
│   ├── schema.ts               # Drizzle ORM schema (PostgreSQL)
│   ├── schema/                 # Modular schema files (core, business, design)
│   └── models/                 # Shared model definitions
└── electron/                   # Optional desktop app packaging
    ├── main.cjs                # Electron main process
    └── assets/                 # App icons
```

## Development

```bash
# Run development server (frontend + backend on port 5000)
npm run dev

# Database migrations
npm run db:push

# Run tests
npx vitest run

# Build for production
npm run build
```

## Desktop App (Optional)

LocalForge can be packaged as a native desktop app using Electron. See [ELECTRON_BUILD.md](ELECTRON_BUILD.md) for build instructions and [GITHUB_SETUP.md](GITHUB_SETUP.md) for automated release builds via GitHub Actions.

## Troubleshooting

### LM Studio Connection Issues
- Ensure LM Studio is running and a model is loaded
- Check the endpoint matches your LM Studio server URL (default: `http://localhost:1234/v1`)
- Verify no firewall is blocking localhost connections

### Slow Generation
- Use a smaller model (7B-14B parameters for faster responses)
- Switch to the **Efficiency** performance profile in Settings > Hardware
- Reduce context length in LM Studio settings
- Ensure GPU acceleration is enabled in LM Studio

### Database Issues
- Verify `DATABASE_URL` is set and PostgreSQL is running
- Run `npm run db:push` to sync the schema
- For clean reinstall: `npm ci`

### Cloud Provider Errors
- Confirm your API key is correct in **Settings > Cloud**
- Check provider status pages (OpenAI, Groq, Together AI) for outages
- Note that some cloud providers rate-limit free tiers — switch profiles to **Efficiency** to reduce request volume

### Build Errors
- Run `npm ci` for clean dependency installation
- Ensure Node.js 18+ is installed
- If TypeScript types are stale after a `git pull`: `rm -rf node_modules/.vite && npm install`

## License

MIT License - see [LICENSE](LICENSE) for details.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
