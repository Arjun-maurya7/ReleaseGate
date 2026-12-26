# ReleaseGate — Evidence-Based Software Release Verification Platform

> **ReleaseGate** is a MERN-based release verification platform that compares application performance across software deployments, detects regressions, evaluates configurable release policies, and provides evidence-based **PROMOTE / HOLD / REJECT** decisions.

---

## Problem Statement

CI/CD pipelines primarily report whether a deployment *completed* — not whether the deployed application is *healthy*. A release can build, pass automated tests, and deploy successfully while introducing severe latency spikes, elevated error rates, or excessive CPU/memory consumption.

ReleaseGate bridges the gap between **deployment success** and **release health** by evaluating post-deployment performance telemetry over equivalent observation windows against healthy baselines and configurable release policies.

> **Scope note:** ReleaseGate is a verification and simulation platform. It recommends release dispositions and records human approvals/overrides — it does not execute live production rollbacks or modify cloud infrastructure.

---

## Features

- **Authentication & RBAC:** JWT authentication, bcrypt (12 salt rounds) password hashing, rate-limited auth endpoints, self-registration locked to `developer`, and separate `reviewer`/`admin` approval authorization.
- **Projects, Services & Deployments:** Full CRUD with ownership isolation, environment configuration (`development`, `staging`, `production`), legitimate redeployment tracking (`redeploymentNumber` + unique compound index), and baseline compatibility checks (matching project, service, and environment).
- **Metrics Ingestion:** REST batch ingestion (`POST /api/metrics/ingest`) and in-memory CSV/JSON upload (`POST /api/metrics/upload`, 2 MB / 1,000-sample cap) with content validation, row-level Zod errors, duplicate prevention, and best-effort compensating rollback on concurrent duplicate writes.
- **Pure Deterministic Evaluation Engine:**
  - Linear-interpolated `P50` / `P95` / `P99` latency & weighted error rate aggregation
  - Equivalent observation-window baseline comparison with zero-baseline-safe delta handling (no `Infinity`/`NaN`)
  - Direction-aware regression detection (advisory warnings)
  - Safe whitelisted policy evaluator (no `eval()` / `new Function()`)
  - Immutable `Evaluation` snapshots & versioned `ReleasePolicy` history with optimistic concurrency (`expectedVersion` → `409`)
- **Approvals & Audit Trail:** Reviewer-only release dispositions, blocked normal approvals on `REJECT`, mandatory `overrideJustification` (≥ 10 chars) for overrides, immutable `auditLog[]`.
- **Dark-Mode SaaS Dashboard:** React + Vite + Tailwind + Recharts UI displaying real MongoDB-backed metrics, trends, comparisons, policies, evaluations, and approvals.
- **API Documentation:** Interactive Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs/openapi.json`.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, JavaScript (ESM), Tailwind CSS 3, React Router 6, Axios, Recharts, Lucide React |
| **Backend** | Node.js, Express 5, JavaScript (ESM), Helmet, CORS, Morgan, `express-rate-limit`, Zod, Multer, `csv-parse`, `swagger-ui-express` |
| **Database** | MongoDB, Mongoose 8 (8 collections with strict indexes & immutability hooks) |
| **Auth** | `bcryptjs` (12 rounds), `jsonwebtoken` (JWT Bearer) |
| **Testing** | Vitest, Supertest, Testing Library, `jsdom` |

---

## Architecture Overview

```text
React Frontend (Vite + Tailwind + Recharts)
        │  HTTP REST API (Axios + JWT Bearer)
        ▼
Express 5 Backend (Auth, Rate Limit, Zod Validation, Controllers)
        │
        ├── Pure Deterministic Services (zero Express/Mongoose deps)
        │     ├── metricsConfig.js
        │     ├── metrics.service.js        (windowing, P50/P95/P99, weighted error rate)
        │     ├── baseline.service.js       (equivalent windows, zero-baseline deltas)
        │     ├── regression.service.js     (direction-aware advisory detection)
        │     ├── policy.service.js         (safe operator switch)
        │     └── decision.service.js       (PROMOTE / HOLD / REJECT precedence)
        │
        └── evaluation.service.js ──► MongoDB (8 collections)
                                      users · projects · services · deployments
                                      metrics · releasepolicies · evaluations · approvals
```

See [docs/architecture.md](docs/architecture.md) and [docs/api.md](docs/api.md) for full details.

---

## Prerequisites

- **Node.js** `>= 20.0.0` (developed on `v24.11.0`)
- **npm** `>= 10`
- **MongoDB** running locally (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas URI

---

## Setup & Installation

### 1. Clone the repository
```bash
git clone https://github.com/Arjun-maurya7/ReleaseGate.git
cd ReleaseGate
```

### 2. Install dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### 3. Configure environment variables
Copy the example environment files:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Update `server/.env` with a strong `JWT_SECRET` (required ≥ 32 chars in production) and your `MONGODB_URI` (production fails fast if `MONGODB_URI` is unset).

### 4. Seed synthetic `ShopEase` demo data (idempotent)
```bash
npm --prefix server run seed
```

---

## Running the Application

Start backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000, Swagger at /api/docs)
npm --prefix server run dev

# Terminal 2 — React Frontend (http://localhost:5173)
npm --prefix client run dev
```

---

## Demo Walkthrough (`ShopEase` Synthetic Data)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Developer** (owns project) | `demo@shopease.dev` | `Password123!` |
| **Reviewer** (can approve/override) | `reviewer@shopease.dev` | `Password123!` |

Seeded scenarios for `payment-service` (production):
- **`v1.0.0`** — Healthy baseline (12 timestamped samples)
- **`v1.1.0`** — Healthy release → **`PROMOTE`** (with seeded reviewer approval)
- **`v1.2.0`** — Degraded latency (`~480 ms`) & error rate (`~8.2%`) → **`REJECT`**
- **`v1.3.0`** — Insufficient samples (3 of required 10) → **`HOLD`**

Standalone uploadable sample files are included in `sample-data/` (`healthy-metrics`, `degraded-metrics`, `insufficient-metrics` in both CSV and JSON).

---

## Running Tests & Production Build

```bash
# Backend unit + API + integration suite (isolated releasegate_test DB)
npm --prefix server test

# Frontend unit/component tests
npm --prefix client test

# Frontend production build
npm --prefix client run build
```

See [docs/testing.md](docs/testing.md) for full test coverage and actual recorded results.

---

## AI Development Experience (Code0)

ReleaseGate used the **Code0 VS Code Extension (`frigga.code0`)** for **independent architectural, security, and integration code reviews** across three review sessions:

1. **Session 1 — Backend Phases 2–5 Review (`C0-001`–`C0-007`):**
   - *How Code0 helped:* Flagged cross-service/environment baseline gap, race-prone deployment uniqueness check, non-ACID `insertMany` comment, `reviewer` self-registration privilege escalation, missing auth rate limiting, production localhost MongoDB fallback, and `Promise.all` project deletion order.
   - *Independent verification & outcome:* Verified all 7 findings directly in source, implemented targeted fixes, added `tests/api/code0-remediation.test.js`, verified live MongoDB unique index, and confirmed passing tests.
2. **Session 2 — Phase 6 Evaluation & Security Review (`RG-01`–`RG-12`):**
   - *How Code0 helped:* Identified explicit `policyId` scope bypass, developer self-approval gap, self-baseline override gap, unvalidated aggregate query parameters, multi-active policy ambiguity, incomplete policy history snapshots, concurrent policy update race, query-based Evaluation mutation gap, and `Math.max(...arr)` spread risk.
   - *Independent verification & outcome:* Fixed `RG-01`–`RG-03`, `RG-05`–`RG-10`, documented `RG-04`, `RG-11`, `RG-12`, added `tests/api/code0-session2.test.js` (including 150,000-sample test), and confirmed all backend tests pass.
3. **Session 3 — Phases 7–8 Frontend Integration Review (`RG-F01`–`RG-F11`):**
   - *How Code0 helped:* Surfaced stale `401` token-clearing race, baseline dropdown coupling to table filter, out-of-order service fetch race, hidden aggregate errors on Metrics page, and trend chart labelling.
   - *Independent verification & outcome:* Independently verified against live source that 3 findings (`RG-F03`, `RG-F04`, backend `RG-F05`) were **already resolved in Session 2**; fixed all valid confirmed frontend issues (`RG-F02`, `RG-F05` UI, `RG-F06`, `RG-F07`, `RG-F08`, `RG-F10`) and added regression test for `RG-F02`.

Full finding-by-finding logs are maintained in [docs/CODE0_FINDINGS.md](docs/CODE0_FINDINGS.md) and [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md).

---

## Screenshots

Genuine screenshots captured from the live running application (`http://localhost:5173`):

### Release Evaluations — Reviewer View (`PROMOTE`, `REJECT`, `HOLD`)
![Release Evaluations — Reviewer View](docs/screenshots/evaluations-reviewer.png)

### Settings & Live API / MongoDB Health
![Settings and System Health](docs/screenshots/settings-system-health.png)

> **Tip:** To capture additional screens (`Dashboard`, `Deployments`, `Compare`, `Policies`, `Approvals`) for your final PDF/presentation, sign in at `http://localhost:5173` with `demo@shopease.dev` / `Password123!` (developer) or `reviewer@shopease.dev` / `Password123!` (reviewer) and save them into `docs/screenshots/`.

---

## Known Limitations

- **Sample-level percentiles:** `P50`/`P95`/`P99` are linear-interpolated over ingested `latencyMs` samples. If rows represent interval summaries rather than individual requests, percentiles describe sample-level summaries.
- **Standalone MongoDB transactions:** Metric batch ingestion uses pre-write validation plus best-effort compensating rollback on concurrent duplicate-key errors (full multi-document ACID transactions require a MongoDB replica set).
- **JWT storage:** Frontend stores JWT in `localStorage` for SPA simplicity (`RG-F01`); production deployments should consider `HttpOnly`, `SameSite`, `Secure` cookies.
- **Lifetime decision ratio:** Dashboard Decision Ratio is computed over all stored latest decisions per deployment with no fixed time window (`RG-12`).
- **List pagination UI:** Several frontend list screens request up to 100 items without full pagination controls yet (`RG-F09`).
- **Transitive npm advisories:** `npm audit` flags advisories in transitive packages; `--force` was intentionally avoided to preserve Express 5 / Vitest 3 compatibility.
