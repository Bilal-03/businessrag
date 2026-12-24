<div align="center">
  <img src="web/public/brand/bizguide-ai-logo-light.svg" alt="BizGuide AI full wordmark" width="360" />
  <h1>BizGuide AI</h1>
  <p><strong>Business documents to evidence-linked next steps for first-time service founders</strong></p>
  <p>Understand the document. Inspect the evidence. Confirm your next step.</p>

  <p>
    <a href="https://businessrag.vercel.app"><img src="https://img.shields.io/badge/Live%20demo-businessrag.vercel.app-9d3f26?style=flat-square&logo=vercel&logoColor=white" alt="Live demo" /></a>
    <a href="https://github.com/Bilal-03/businessrag/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/Bilal-03/businessrag/quality.yml?branch=main&style=flat-square&label=CI" alt="Continuous integration status" /></a>
    <a href="https://businessrag.onrender.com/health"><img src="https://img.shields.io/badge/API-health-2f6847?style=flat-square" alt="API health" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react" alt="React 19" />
    <img src="https://img.shields.io/badge/FastAPI-Python-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/Gemini-Flash%20Latest-4285f4?style=flat-square&logo=google&logoColor=white" alt="Gemini Flash Latest" />
    <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ecf8e?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Pinecone-vector%20search-00bfa5?style=flat-square" alt="Pinecone" />
  </p>
</div>

---

> [!IMPORTANT]
> BizGuide AI is an educational-beta product, not a law firm, tax advisor, or substitute for professional advice. Legal, tax, regulatory, deadline, rate, penalty, and eligibility decisions must be checked against the original authority and, where appropriate, a qualified professional.

## Document-to-action portfolio milestone

The public entry point now introduces one focused workflow. Explore `/#demo` without an account, open your authenticated workspace at `/#workspace`, or read the product story at `/#case-study`. The demo uses a fictional agency, synthetic PDF, prepared answers, and temporary in-memory actions; it never writes production records.

The signed-in workflow adds explicit source selection, editable evidence-linked actions, stable message ordering, idempotent action confirmation, and anonymous workflow metrics. Reviewed compliance remains separate and unchanged in coverage.

- [Product case study and actual internal results](docs/PORTFOLIO_CASE_STUDY.md)
- [Migration, compatibility, and deployment order](docs/DOCUMENT_WORKFLOW_RELEASE.md)
- [Evaluation rubric and remaining quality gate](docs/PRODUCT_EVALUATION.md)
- [Product-focused resume copy](output/pdf/Bilal-Choudhary-Product-Resume.pdf)

**Status:** implemented and locally verified; not deployed. The live-model semantic gate remains open because of Gemini's daily quota and pending owner review. There are no customer adoption or growth claims.

## Current status

**Beta foundation — core workspace workflows are implemented, while compliance coverage remains intentionally narrow and review-gated.**

| Area | Current state |
| --- | --- |
| **Workspace, authentication, and persistence** | Implemented with Supabase Auth, normalized owner-scoped tables, RLS, profile sync, and conversation history. |
| **Chat and evidence** | Implemented with Gemini, explicit business/document context, streaming progress, citations, evidence states, and fallback handling. |
| **Document workflow** | Implemented with PDF validation, owner-scoped inventory, synchronous processing, optional Redis-backed async ingestion, progress tracking, and cleanup. |
| **Action Plan** | Implemented with an All-businesses or per-business filter, status/overdue/source filters, inline editing, document-evidence links, notes/history, and tabbed reminders. |
| **Chat modes** | Two modes: Document analysis (private uploaded PDFs with citations and suggested actions) and General business guidance (with optional core business context). |
| **Quality and accessibility** | Repository checks cover backend tests, frontend lint/build, Chromium smoke tests, accessibility checks, and desktop/tablet/mobile visual baselines. |
| **Production status** | Active educational beta focused on the document-to-action workflow. |

## Contents

- [Current status](#current-status)
- [What it is](#what-it-is)
- [Product experience](#product-experience)
- [Trust model](#trust-model)
- [Architecture](#architecture)
- [Technology](#technology)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [API surface](#api-surface)
- [Data and source governance](#data-and-source-governance)
- [Quality checks](#quality-checks)
- [Portfolio demo recording](#portfolio-demo-recording)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Roadmap and current limits](#roadmap-and-current-limits)
- [Contributing](#contributing)
- [License](#license)

## What it is

BizGuide AI is a source-aware workspace for people building and operating businesses in India. It combines a conversational assistant with business profiles, private document context, and an Action Plan for confirmed next steps and reminders.

The central product decision is simple: context is explicit. A question is answered without silently attaching a business profile or uploaded file. When a user selects context, the answer discloses which context was used and exposes the supporting evidence available to the system.

### The experience in one pass

1. **Create a workspace** and sign in with Supabase Auth.
2. **Add a business profile** with its entity type, industry, state, and operating facts.
3. **Upload source documents** such as registrations, notices, agreements, or internal policy PDFs.
4. **Ask BizGuide** a question and choose whether to include the business profile, documents, or neither.
5. **Read the answer with its evidence state**, assumptions, missing inputs, conflicts, and citations.
6. **Turn reviewed obligations into work** with tasks, due dates, reminders, and evidence tracking.

## Product experience

| Surface | What it does |
| --- | --- |
| **Dashboard** | Shows the active workspace, business context, source inventory, and next actions. |
| **Ask BizGuide** | Provides independent, business-context, or uploaded-document answers with streaming progress and trust metadata. |
| **Businesses** | Stores owner-scoped core business profiles (name, entity type, industry, state, status, and description) as optional context for chat and saved actions. |
| **Source Library** | Uploads and inventories private PDFs, tracks processing progress, and keeps documents scoped to their owner and optional business. |
| **Action Plan** | Tracks confirmed document-based actions and manual tasks across all businesses or one workspace, with filters, inline editing, evidence snapshots, notes/history, and a Reminders tab. |
| **Conversation History** | Persists signed-in conversations, normalized messages, and document citations behind Supabase Row Level Security. |
| **Settings** | Manages the profile, API target, appearance preferences, and local workspace controls. |

The interface is responsive across desktop, tablet, and mobile layouts, with keyboard-operable controls, reduced-motion behavior, focus-visible states, and touch-sized actions. The previews below are the latest approved dashboard visual baselines from the current workspace UI.

<p align="center">
  <img src="web/tests/e2e/visual.spec.js-snapshots/dashboard-workspace-desktop-win32.png" alt="BizGuide AI desktop workspace" width="94%" />
</p>

<details>
  <summary><strong>See responsive previews</strong></summary>
  <br />
  <p align="center">
    <img src="web/tests/e2e/visual.spec.js-snapshots/dashboard-workspace-tablet-win32.png" alt="BizGuide AI tablet workspace" width="48%" />
    <img src="web/tests/e2e/visual.spec.js-snapshots/dashboard-workspace-mobile-win32.png" alt="BizGuide AI mobile workspace" width="28%" />
  </p>
</details>

## Trust model

BizGuide separates helpfulness from certainty. The assistant may provide general guidance, but a response is not presented as verified merely because a language model produced it.

### Context modes

| Mode | Meaning |
| --- | --- |
| **General business guidance** | A Gemini answer with optional user-provided business profile context (no uploaded-document evidence). |
| **User document analysis** | An answer grounded in the user’s selected private documents with citations and editable suggested actions. Uploaded files are evidence for that user, not official authority. |

### Safeguards

- Business and document context are opt-in per question.
- Official evidence and private uploaded documents are represented as different citation types.
- Evidence statuses distinguish **verified**, **partially supported**, **general guidance**, and **not verified** outcomes.
- High-risk claims, deadlines, rates, thresholds, penalties, and eligibility rules require source passages, effective dates, review ownership, and qualified approvals before publication.
- Changed, unavailable, expired, conflicting, or malformed evidence is quarantined or withheld rather than silently treated as current.
- Business data, conversations, messages, document metadata, and tasks are owner-scoped through Supabase RLS.
- Server credentials stay on the API side. `VITE_*` values are public browser configuration and must never contain secrets.
- The application exposes privacy-safe aggregate metrics and optional Sentry/PostHog integrations without sending prompts, answers, document names, or tokens.

The safeguards are implemented in code, but they do not make the legal catalog complete. Read the [trusted release controls](docs/TRUSTED_BIZGUIDE_RELEASE.md) before treating the product as production compliance infrastructure.

## Architecture

```mermaid
flowchart LR
    U[Founder or SME] --> W[React 19 + Vite workspace]
    W -->|Supabase session + REST| A[FastAPI API]

    A --> C[Chat and trust engine]
    C --> G[Gemini 2.5 Flash]
    C --> P[Pinecone retrieval<br/>Gemini embeddings]
    C --> E[Evidence and applicability gates]

    A --> D[(Supabase Postgres<br/>RLS-protected data)]
    A --> S[(Private Supabase Storage)]
    A --> Q{Async ingestion enabled?}
    Q -->|yes| R[Redis queue + document worker]
    Q -->|no| Y[Synchronous PDF pipeline]
    R --> Y
    Y --> L[Parse → chunk → embed → index]
    L --> P
```

### Request flow

1. The browser authenticates through Supabase and sends a bearer token to the API.
2. The API validates the request, applies owner/business scope, and classifies the question.
3. Only explicitly selected context is assembled. User-uploaded text is treated as untrusted evidence and bounded before it reaches the model.
4. Gemini produces the answer; the trust layer attaches evidence status, citations, assumptions, conflicts, coverage, and escalation guidance.
5. The browser renders the answer and keeps the evidence trail visible without letting it overwhelm the response.

When `ASYNC_DOCUMENT_INGESTION_ENABLED=true`, uploads are written to a private Supabase Storage bucket and queued through Redis. A worker parses, chunks, embeds, and indexes them while the owner-scoped document inventory reports queued, processing, indexed, failed, or deleted status. Without Redis, an in-process queue is available for development; production workers should use Redis and a server-only `SUPABASE_SERVICE_ROLE_KEY`.

## Technology

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, Framer Motion, Lucide React, React Markdown, Remark GFM |
| **Backend** | FastAPI, Pydantic Settings, Uvicorn, PyPDF, multipart uploads |
| **AI** | Google Gemini Flash Latest (`gemini-flash-latest`, currently Gemini 3.8 Flash) for generation; Gemini Embedding 2 for vectors |
| **Retrieval** | Pinecone serverless index with 3,072-dimensional cosine embeddings; LangChain integration |
| **Persistence** | Supabase Auth, Postgres, Row Level Security, private Storage, REST access from the API |
| **Async work** | Redis-backed document queue with a development in-process fallback |
| **Observability** | Structured API metrics, optional Sentry browser errors, optional privacy-safe PostHog events |
| **Quality** | Pytest, Oxlint, Playwright smoke/accessibility/visual suites, migration and source-catalog validators |
| **Hosting** | Vercel for the frontend and Render for the API |

## Run it locally

### Prerequisites

- Node.js 22 LTS and npm
- Python 3.11+
- A Supabase project with the migrations applied in order
- A Google Gemini API key
- A Pinecone API key and index
- Redis only when testing the production-style asynchronous document worker

### 1. Clone and create the backend environment

```bash
git clone https://github.com/Bilal-03/businessrag.git
cd businessrag

python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r api/requirements.txt

cp .env.example .env
```

Open `.env` and fill in the backend values described in [Environment variables](#environment-variables).

### 2. Apply the database migrations

Apply every SQL migration in `supabase/migrations/` in filename order, through `20261109160233_document_action_workflow.sql`. Use a staging Supabase project first and verify authenticated RLS behavior before connecting a production client.

The migration chain is intentionally additive. The active chat and review UI is English-only even though the migration history retains bilingual review fields for compatibility.

### 3. Start the API

```bash
cd api
python -m uvicorn main:app --reload --port 8000
```

The API is available at `http://localhost:8000`. FastAPI’s interactive documentation is available at `http://localhost:8000/docs`.

### 4. Start the frontend

In a second terminal:

```bash
cd businessrag/web
cp .env.example .env
npm install
npx playwright install chromium   # needed for browser tests
npm run dev
```

For a local API, set the following in `web/.env`:

```env
VITE_API_URL=http://localhost:8000
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

The frontend runs at `http://localhost:5173`. If `VITE_API_URL` is left at the hosted default, the local UI will call the deployed API instead.

## Environment variables

There are two environment boundaries: the root `.env` is server-only, while `web/.env` is bundled into the browser. Never place Gemini, Pinecone, JWT, admin, or Supabase service-role credentials in a `VITE_*` variable.

### API — root `.env`

Start from [`.env.example`](.env.example). The important values are:

```env
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-flash-latest
PINECONE_API_KEY=...
PINECONE_INDEX_NAME=bizguide-index-v2

SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...   # server-only; needed by async workers
SUPABASE_JWT_SECRET=...         # only for HS256/legacy signing when required
SUPABASE_JWKS_URL=...           # optional; derived from SUPABASE_URL when absent

ENVIRONMENT=development
FRONTEND_URL=http://localhost:5173
METRICS_ENABLED=true
REDIS_URL=                      # optional for local synchronous development
ASYNC_DOCUMENT_INGESTION_ENABLED=false
DOCUMENT_STORAGE_BUCKET=documents
SOURCE_SNAPSHOT_STORAGE_BUCKET=compliance-sources
```

Optional controls include `LOG_LEVEL`, upload limits, rate limits, document worker polling/lease settings, and `ADMIN_SECRET` for the protected administrative clear-all path. See [`.env.example`](.env.example) for the full list.

### Frontend — `web/.env`

Start from [`web/.env.example`](web/.env.example):

```env
VITE_API_URL=https://businessrag.onrender.com
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=...

# Optional public observability configuration
VITE_SENTRY_DSN=...
VITE_POSTHOG_KEY=...
VITE_POSTHOG_HOST=https://us.i.posthog.com
```

Sentry and PostHog load only when configured. The frontend intentionally disables tracing, replay, pageview autocapture, and input capture; the integration emits only an allow-listed set of coarse workflow events.

## API surface

All `/api/*` routes except health-style probes require a Supabase bearer token. The API also supports `POST /api/chat` as a JSON fallback; the frontend prefers `POST /api/chat/stream` so it can show classification, retrieval, and verification progress before revealing the assembled response.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/chat/stream` | Stream progress events and one complete trust-aware answer. |
| `POST` | `/api/chat` | Return one complete chat response as JSON. |
| `POST` | `/api/answers/feedback` | Store answer feedback for the signed-in owner. |
| `POST` | `/api/documents/upload` | Validate and upload a PDF, synchronously or through the async queue. |
| `GET` | `/api/documents` | List owner-scoped document inventory. |
| `GET` | `/api/documents/{document_id}/status` | Read document/job progress and failure state. |
| `DELETE` | `/api/documents/{document_id}` | Delete the document, storage object, and indexed vectors. |
| `GET/POST/PATCH/DELETE` | `/api/workflow/tasks` | List (all businesses or filtered by `business_id`), create, edit, and delete action items. |
| `GET/POST/PATCH/DELETE` | `/api/workflow/reminders` | Manage reminder schedules and delivery state. |
| `GET` | `/api/workflow/summary` | Read task and active reminder counts (all businesses or filtered by `business_id`). |
| `GET` | `/health` | Liveness probe that does not contact external providers. |
| `GET` | `/ready` | Readiness probe with async-worker configuration checks. |
| `GET` | `/metrics` | Optional privacy-safe process and trust-outcome counters. |

### Chat request

```bash
curl -X POST http://localhost:8000/api/chat \
  -H "Authorization: Bearer <supabase-access-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What should I verify before opening a food business?",
    "business_id": "<business-uuid>",
    "use_business_context": true,
    "use_document_context": false,
    "history": []
  }'
```

The response contract is versioned (`schema_version: 2`) and includes the answer, answer mode, evidence status, citations, context used, assumptions, missing inputs, conflicts, coverage, effective date, and optional professional escalation guidance.

```json
{
  "schema_version": 2,
  "answer": "A concise, source-aware answer...",
  "answer_mode": "reviewed_compliance",
  "evidence_status": "partially_supported",
  "context_used": ["business"],
  "citations": [],
  "assumptions": [],
  "missing_inputs": ["Confirm whether the premises prepare food on site."],
  "conflicts": [],
  "effective_date": "2026-08-16"
}
```

### Persistence notes

Live browser data is stored in normalized Supabase tables behind RLS. On first load after the persistence cutover, the app migrates valid legacy business and conversation records once; stale checklist state and browser-only upload history are intentionally not imported.

## Database migrations

Historical migrations in `supabase/migrations/` are kept intact and additive so existing Supabase environments stay compatible. Apply migrations in filename order through `20261109160233_document_action_workflow.sql`. Validate with a staging project before any production rollout.

```bash
bash scripts/validate_migrations.sh
```

The earlier statutory Compliance Plan, Reviewer Desk, obligation catalog scripts, and `reviewed_compliance` chat mode were removed from the active app to keep BizGuide focused on the document → evidence → Action Plan loop.

## Quality checks

Backend tests, frontend lint/build, migration validation, and functional Chromium smoke tests run in [GitHub Actions](.github/workflows/quality.yml) on pushes and pull requests targeting `main`. Accessibility and visual regression suites are available locally as additional release evidence.

### Backend

```bash
cd api
PYTHONPATH=. python -m pytest -q tests
```

### Frontend and browser

```bash
cd web
npm run lint
npm run build
npm run test:e2e
npm run test:e2e:accessibility
npm run test:e2e:visual
```

The functional browser suite uses deterministic Supabase and API fixtures; it does not need production credentials or mutate production data. Install Chromium first with `npx playwright install chromium`. Use `npm run test:e2e:debug` or `npm run test:e2e:ui` when investigating a browser failure.

### Portfolio demo recording

The repository includes a roughly two-minute walkthrough of the public synthetic document-to-action demo. It records findings, evidence inspection, edited action confirmation, and the product story without calling production services.

```bash
cd web
npm run demo:portfolio
```

The final artifact is `artifacts/bizguide-ai-portfolio-demo.webm`. Run `npm run demo:record` for the raw Playwright capture and `npm run demo:convert` to export its native WebM format. The exporter works on Windows, macOS, and Linux without platform-specific video converters. Generated video is ignored by Git.

### Release evidence

Before a production promotion, also run:

```bash
bash scripts/validate_migrations.sh
git diff --check
```

## Deployment

| Service | Role | URL |
| --- | --- | --- |
| **Vercel** | React/Vite frontend with security headers and immutable asset caching | [businessrag.vercel.app](https://businessrag.vercel.app) |
| **Render** | FastAPI backend and optional document worker | [businessrag.onrender.com](https://businessrag.onrender.com) |
| **Supabase** | Auth, Postgres, RLS, private storage, and source/review data | Configure per environment |
| **Pinecone** | User-scoped vector retrieval for uploaded documents | Configure per environment |

### Production checklist

- Set `ENVIRONMENT=production` and an exact `FRONTEND_URL` on the API.
- Configure the frontend `VITE_API_URL`, Supabase URL, and anonymous key in Vercel.
- Keep Gemini, Pinecone, JWT, admin, and Supabase service-role keys on Render only.
- Apply all Supabase migrations in order and verify RLS using unrelated test users.
- If async ingestion is enabled, configure a private Storage bucket, `SUPABASE_SERVICE_ROLE_KEY`, Redis, and the worker lease/retry settings.
- Expect a cold start on the Render free tier after inactivity; `/health` is intentionally lightweight.
- Confirm Vercel’s CSP, HSTS, clickjacking, MIME-sniffing, referrer, permissions, and COOP headers remain intact through `web/vercel.json`.

## Project structure

```text
businessrag/
├── api/
│   ├── main.py                  # FastAPI app, middleware, routers, metrics
│   ├── config.py                # Server-side settings and environment loading
│   ├── requirements.txt
│   ├── src/
│   │   ├── routes/              # Chat (+ feedback), documents, workflow (tasks/reminders), health
│   │   ├── trust/               # Document-analysis and general-guidance response assembly
│   │   ├── retrieval/           # Owner/business-scoped document retrieval
│   │   ├── ingestion/           # PDF jobs, queue worker, storage lifecycle
│   │   ├── contracts/           # Pydantic request/response contracts
│   │   └── integrations/        # Supabase and provider clients
│   └── tests/                   # Backend contract, trust, workflow, and document tests
├── web/
│   ├── src/
│   │   ├── App.jsx              # Workspace routing, chat, persistence orchestration
│   │   ├── components/          # Sidebar, workspace, source, Action Plan, settings UI
│   │   ├── lib/                 # Supabase, persistence, document jobs, observability
│   │   ├── App.css              # Component and responsive styles
│   │   └── index.css            # Global tokens and accessibility defaults
│   ├── tests/e2e/               # Functional, accessibility, and visual browser suites
│   ├── public/                  # Product logo, icon, and brand assets
│   └── package.json
├── supabase/
│   └── migrations/              # Ordered additive schema and RLS migrations
├── docs/                        # Rollout, accessibility, observability, and case-study guides
├── evals/                       # Document-workflow evaluation cases
├── scripts/                     # Migration validation and workflow summary tooling
├── .github/workflows/quality.yml
├── .env.example
└── README.md
```

## Roadmap and current limits

- Complete the live-model semantic evaluation gate for the 30-case document-workflow dataset (`evals/document_workflow_cases.json`).
- Validate the document-to-action workflow directly with first-time service founders.
- Keep private document evidence clearly distinct from official legal or tax advice.

The product is intentionally not a legal database, does not infer legal obligations from a business name or uploaded file, and does not endorse a provider.

## Contributing

Contributions are welcome. For a focused change:

```bash
git checkout -b feature/your-change

# make the change
cd web && npm run lint && npm run build && npm run test:e2e
cd ../api && PYTHONPATH=. python -m pytest -q tests

git add <files>
git commit -m "Describe the change"
git push origin feature/your-change
```

Before opening a pull request:

- Keep migrations ordered and additive; document rollout requirements.
- Add or update deterministic tests for behavior changes.
- Preserve owner scoping, context disclosure, evidence gates, and destructive-action safeguards.
- Do not commit `.env` files, service-role credentials, production tokens, or real user documents.
- Update the relevant document in `docs/` when changing a release, source, accessibility, or observability contract.

## License

This repository currently does not include a `LICENSE` file. Until the project owner adds an explicit license, treat the source as all-rights-reserved and do not assume MIT or other redistribution rights.

<div align="center">
  <br />
  <p><strong>Built for clearer, more accountable business decisions.</strong></p>
  <p>
    <a href="https://businessrag.vercel.app">Live demo</a> ·
    <a href="https://businessrag.onrender.com/health">API health</a> ·
    <a href="https://github.com/Bilal-03/businessrag/issues">Report an issue</a> ·
    <a href="https://github.com/Bilal-03">Bilal on GitHub</a>
  </p>
</div>
