# LocalForge - AI App Builder

## Overview
LocalForge is a privacy-first, AI-powered web application builder that generates working React code from natural language descriptions using local Large Language Models (LLMs). It aims to accelerate web development through rapid prototyping and full-stack application generation with an intuitive chat-based interface. The platform prioritizes complete data ownership, offline capability, model flexibility, and local-first operation, offering a privacy-focused alternative to cloud-based solutions. It seeks to provide an autonomous AI development experience, from ideation and business strategy to code generation and deployment.

**Supported security target:** private single-user use on the operator's own computer. Development and production bind to loopback by default, with local Host/Origin/Fetch Metadata checks; there are no accounts or authentication protecting local API access from other local processes/users. Replit preview uses separate proxy-compatible binding if `REPL_ID` is present, without localhost Host restrictions; it is not a safe public hosted deployment. Generated code and build dependencies are not sandboxed. See `docs/quality/local-private.md`.

## User Preferences
- Uses dark mode by default
- **Apple-like Design Language:** Clean, minimal, spacious UI with system font stack (-apple-system, BlinkMacSystemFont, SF Pro, system-ui), warm neutrals, frosted glass surfaces (backdrop-blur-lg on overlays/banners, backdrop-blur on headers), generous whitespace, rounded-2xl cards, rounded-xl dropdowns/overlays/panels, rounded-lg buttons/inputs, subtle shadows, smooth 200ms transitions. Text sizing standard: text-sm (14px) for secondary text, text-xs (12px) for tertiary metadata/badges — no text-[10px] in primary user-facing surfaces.
- **Decluttered Navigation:** Activity bar shows 6 essential items (Files, Versions, Errors, Canvas, Share, and a "More tools" toggle for advanced features); header shows project selector, settings, overflow "..." menu, and deploy button
- LM Studio endpoint configurable via unified Settings page (`/settings`)
- Temperature slider for LLM creativity control
- Dual model support: Configure separate models for planning vs building phases
- Cloud LLM provider support: OpenAI, Groq, Together AI (with API key configuration)
- Test Mode: Built-in Replit AI Integration for testing without local LM Studio
- Mobile-friendly: Responsive layout with bottom tab navigation (Chat/Preview/Team/Tools) for ideation on-the-go. Mobile Tools panel includes Knowledge Base and Business Hub navigation when a project is active. Mobile home screen has Quick Access cards for Research (KB) and Strategy (Business Hub) when projects exist.
- Progressive disclosure via experience level system (beginner/intermediate/advanced) stored in localStorage
  - Beginner: Simplified UI, basic settings tabs (Connection, Interface)
  - Intermediate: Adds Models, Hardware, Cloud tabs
  - Advanced: Full access including Privacy tab with air-gap mode and data locality dashboard

## System Architecture

### Technical Stack
- **Frontend:** React 18, TypeScript, Vite 7, Tailwind CSS 3, Shadcn UI, TanStack Query v5, `wouter` routing, Monaco Editor, `esbuild-wasm`, Framer Motion
- **Backend:** Express.js 5, Node.js, PostgreSQL with Drizzle ORM, OpenAI SDK, Server-Sent Events (SSE), Worker Threads

### Key Features and Design Patterns
- **AI-Powered Code Generation:** Includes Plan & Build Modes, Discussion Mode, Design Mode, Visual Editing, Component-Level Decomposition, and Multi-File Project Architecture with intelligent model management and an 8-feature quality enhancement system. Features an Auto-Test-and-Fix loop, Code Quality Pipeline, Generation Retry with Smart Feedback, and Cross-Project Component Memory.
- **Tiered Build Modes:** Three-tier system — Quick Fix (scoped edits, 10-60s), Build (full generation, 1-10min), Deep Build (multi-feature with decomposition/multi-pass, 10-30min). Auto-detected from prompt complexity or smart routing score; user-selectable via segmented control in prompt composer. Persisted per-session in localStorage. Each tier overrides LLM generation parameters (temperature, maxTokens, decomposition, multi-pass, best-of-N). Backend wiring via `buildModeService` profiles injected into `handleChat()` pipeline.
- **Continuous Work Mode (Autopilot):** Utilizes an autonomous AI team for continuous development cycles.
- **Multi-Target Native Export:** Generates scaffolding for Capacitor (iOS/Android), Electron (macOS/Windows/Linux), and PWA.
- **One-Click Cloud Deployment:** Deploy projects to Netlify or Railway directly with provider abstraction. Includes a Deploy Monitoring Dashboard with health checks, deploy logs (terminal-style viewer), site analytics (deploy duration, total deploys, bandwidth), QR code for mobile access, and a deploy status badge in the project header.
- **Business Hub:** An autonomous AI business team with defined personas and a 6-phase loop (research, strategy, marketing, growth, finance, review) using real market data integration and web search. Supports deliverable export (PDF/Markdown) and strategy pack bundling, along with goal tracking.
- **Knowledge Base:** Per-project online research engine with LLM-powered topic suggestion, web search, TF-IDF indexing, and automatic injection into code generation prompts.
- **Security Scanner:** Rule-based vulnerability detection for AI-generated code. Scans for XSS, hardcoded secrets, eval/innerHTML usage, insecure HTTP, SQL injection, data exposure, prototype pollution, and more. Findings persist per-project in PostgreSQL with severity grouping, dismiss support, and suggested fixes. Integrated as pass 7 in the code quality pipeline. Accessible from the activity bar Shield icon.
- **Project Code Search:** IDE-level full-project code search panel accessible from the activity bar. Supports plain text and regex modes with case sensitivity toggle. Results grouped by file with line numbers and match highlighting. File type filter chips (.tsx, .ts, .css, .json, .html, .js) to narrow results. Search-and-replace mode with single or replace-all actions via the file PATCH API. Clicking a result opens that file in the editor. Client-side instant search with debounced input.
- **Privacy & Ownership:** Features like PrivacyBadge, DataLocalityDashboard, and Air-Gap Mode ensure user data control.
- **Platform Self-Edit System:** Allows modifying LocalForge's source code via natural language with safety guardrails.
- **Background Task Planner:** Kanban board where AI autonomously drafts detailed build instructions for queued tasks.
- **Visual Design Canvas:** Spatial, zoomable canvas for exploring and comparing design mockups before committing to code. Create design frames at mobile/tablet/desktop viewports, generate UI mockups via LLM prompts, compare variants side-by-side, approve designs, and promote approved frames to project code. Includes text annotations for design notes. Canvas state (frames, annotations, positions) persists per project in PostgreSQL. Accessible from the activity bar.
- **Figma Design Import:** Structured design-to-code from Figma REST API. Users paste a Figma file/frame URL, the system fetches the component tree with styles/spacing/typography via Figma API (personal access token), builds a structured prompt with design hierarchy, and routes it through the generation pipeline to produce high-fidelity React components using Tailwind classes. Includes preview image export, color palette extraction, and font detection. Token configured in Settings > Connection tab.
- **Auto Component Selection:** Automatically matches and injects relevant component patterns from a 32-template registry into LLM system prompts during code generation.
- **Live Dev Server Preview:** Automatically starts a Vite dev server for real-time app preview with hot updates, falling back to `esbuild-wasm` in-browser preview.
- **Prompt Message Queue:** Stack and auto-execute multiple prompts sequentially. When AI is generating, new prompts are queued instead of sent. Queue persists to localStorage with pause/resume, reorder, inline edit, and remove. Collapsible queue panel below chat input with drag-to-reorder, status icons (pending/executing/completed/failed), and auto-advance to next prompt on completion. Failure detection marks items as failed with error text.
- **Project Asset Manager:** Dedicated asset management panel in the file explorer for uploading, organizing, and referencing static files (images, fonts, JSON, CSV). Drag-and-drop upload zone stores assets as base64-encoded project files under `assets/` directory. Shows thumbnail previews for images with file size and dimensions. Context menu actions: copy import path, rename, delete. Asset count badge in the collapsible panel header. During code generation, available asset paths are automatically injected into the system prompt so the LLM can reference them.
- **Developer Experience:** Includes Live Preview, Version History, Project Snapshots (automatic checkpoint timeline with diffs and rollback), Component Library, Share/Export, Error Recovery, Guided Prompt Enhancer, Command Palette, and multi-agent collaboration (Dream Team).
- **Multi-File Project Architecture:** Supports `[FILE: path]` and `// FILE: path` formats for complex projects, with unified parsing and refinement merging.
- **Pre-flight Validation:** Uses `esbuild` and `new Function()` for render checks to catch syntax/runtime errors before preview, integrated into auto-fix loop.
- **Smarter Incremental Code Updates:** `ChangeScopeAnalyzerService` determines change scope (targeted-patch / section-rewrite / full-regeneration) using a micro-edit fast-path and multi-file analysis, sending only affected sections to the LLM for surgical changes.
- **Cross-Project Component Memory:** Tracks successful component patterns across projects with success scoring and keyword-based recommendations, injecting sanitized code snippets into system prompts.
- **Persistent Fix History:** Autofix history and learned error patterns are persisted in PostgreSQL, with `UnifiedAutoFixService` writing fix results and `ErrorLearningService` managing patterns.
- **Generation Retry with Smart Feedback:** `GenerationRetryService` classifies generation failures and adjusts parameters (e.g., lower temperature, higher-capability model) for up to two automatic retries.
- **Consolidated Prompt Templates:** Centralized management of system prompts for organization.
- **LLM Response Validation:** Uses Zod schemas for robust validation of LLM JSON responses.
- **Smart Error Boundaries:** `EnhancedErrorBoundary` auto-retries transient errors, provides context-specific suggestions, and offers navigation to relevant settings.
- **Performance Profiles:** Three hardware profiles (Efficiency/Balanced/Performance) selectable in settings, affecting LLM performance.
- **E2E Testing Pipeline:** Automated Playwright-based E2E testing with test generation, execution, and a test-fix loop.
- **Architectural Patterns:** Employs `BaseService` singletons, `lazyService()` proxies, SSE connection management, `CorrelationLogger` for tracing, and progressive disclosure.
- **Design System Tokens:** Standardized radii, glass utilities, layered shadows, and consistent transitions adhering to Apple-like design.

## External Dependencies

### Core
- **LM Studio:** Local LLM inference server.
- **PostgreSQL:** Primary database.
- **OpenAI SDK (v6):** For LLM connections (LM Studio, OpenAI, Groq, Together AI).

### Frontend
- **React 18 + TypeScript:** UI framework.
- **Vite 7:** Build tool.
- **Tailwind CSS 3:** Styling.
- **Shadcn UI / Radix Primitives:** Component library.
- **TanStack Query v5:** Server state management.
- **wouter:** Client-side routing.
- **Monaco Editor:** Code editor.
- **esbuild-wasm:** In-browser bundler.
- **Framer Motion:** Animations.
- **lucide-react:** Icons.

### Backend
- **Express.js 5:** HTTP server.
- **Drizzle ORM + drizzle-zod:** Database ORM and schema validation.
- **Zod:** Runtime schema validation.
- **pdfkit:** Server-side PDF generation.
- **archiver / jszip:** ZIP archive handling.
- **p-limit / p-retry:** Concurrency and retry logic.
- **uuid:** Unique ID generation.
- **express-session + connect-pg-simple:** Session management.
- **passport:** Authentication.
- **pg:** PostgreSQL client.
- **playwright:** Headless browser automation for E2E testing.