# ReleaseGate — Project Memory

> **Authority:** Actual source code in this repository is the single source of truth. Never fabricate implementation details, test results, or Code0 review findings.
> **Last Updated:** 2026-12-26 (Post-Phase 5, pushed at commit `f0ff1ea`)

---

## 1. Project Overview

**ReleaseGate** is an **Evidence-Based Software Release Verification Platform** built on the MERN stack for the Frigga Cloud Labs Software Developer Intern technical assessment.

### Problem Statement
CI/CD pipelines report whether a deployment *completed*, not whether the deployed application is *healthy*. A release can build, pass automated tests, and deploy successfully while still introducing severe regressions (high latency, elevated error rates, CPU/memory spikes, or throughput drops).

### What ReleaseGate Does
ReleaseGate acts as a deterministic verification layer between deployment completion and release promotion:
1. Registers projects, services, and environments (`development`, `staging`, `production`).
2. Registers deployments with commit hashes, versions, redeployment tracking, and optional baseline references.
3. Ingests timestamped performance metrics via REST API, CSV upload, or JSON upload.
4. Aggregates metrics (including linear-interpolated P50/P95/P99 latency and weighted error rate) over equivalent observation windows.
5. Compares current deployments against healthy baselines using direction-aware, zero-baseline-safe delta calculations.
6. *(Planned – Phase 6+)* Detects regressions, evaluates configurable policies, emits deterministic release decisions (`PROMOTE`, `HOLD`, `REJECT`), and records human approvals/overrides with audit logs.

> **Scope boundary:** ReleaseGate is a verification and simulation platform. It does not perform actual production deployments, automatic rollbacks, or infrastructure modifications.

### Technology Stack
| Layer | Implemented (Phases 1–5) | Planned (Phases 6–10) |
| :--- | :--- | :--- |
| Runtime & Language | Node.js `v24.11.0`, JavaScript (ES modules) | — |
| Backend Framework | Express `5.1.0`, Helmet, CORS, Morgan | Swagger / OpenAPI |
| Database & ODM | MongoDB `8.3.7`, Mongoose `8.14.0` | Seed script (`ShopEase` demo) |
| Auth & Security | `bcryptjs` (12 salt rounds), `jsonwebtoken` | — |
| Validation & Uploads | `zod` `3.24.3`, `multer`, `csv-parse` | — |
| Testing | `vitest` `3.1.2` (resolved `3.2.7`), `supertest` `7.1.0` | E2E `ShopEase` workflow tests |
| Frontend | Not started | React, Vite, Tailwind CSS, React Router, Axios, Recharts, Lucide React |

---

## 2. Architecture

### Design Principle
Express route handlers and controllers stay thin. Core evaluation logic lives in pure, deterministic services inside `server/src/services/` with **zero Express or Mongoose dependencies**, making algorithms easy to unit-test and explain.

### Repository Structure (Current)
```text
ReleaseGate/
├── .gitignore
├── docs/
│   ├── PROJECT_MEMORY.md              # Central project knowledge file (this file)
│   └── CODE0_FINDINGS.md              # Independent Code0 review tracker
└── server/
    ├── .env.example
    ├── package.json                   # "type": "module"
    ├── vitest.config.js               # Isolated test DB: releasegate_test
    ├── src/
    │   ├── config/
    │   │   ├── env.js                 # Environment parsing & production validation
    │   │   └── db.js                  # Mongoose connect/disconnect/status helpers
    │   ├── middleware/
    │   │   ├── auth.js                # signAccessToken, authenticate, authorizeRoles
    │   │   ├── validate.js            # Zod validator storing output on req.validated
    │   │   ├── upload.js              # Multer memory storage (2 MB, CSV/JSON only)
    │   │   └── errorHandler.js        # notFoundHandler & centralized errorHandler
    │   ├── models/
    │   │   ├── index.js               # Barrel export for all 8 models
    │   │   ├── User.js
    │   │   ├── Project.js
    │   │   ├── Service.js
    │   │   ├── Deployment.js
    │   │   ├── Metric.js
    │   │   ├── ReleasePolicy.js
    │   │   ├── Evaluation.js
    │   │   └── Approval.js
    │   ├── validators/
    │   │   ├── common.validator.js
    │   │   ├── auth.validator.js
    │   │   ├── project.validator.js
    │   │   ├── service.validator.js
    │   │   ├── deployment.validator.js
    │   │   └── metric.validator.js
    │   ├── controllers/
    │   │   ├── auth.controller.js
    │   │   ├── project.controller.js
    │   │   ├── service.controller.js
    │   │   ├── deployment.controller.js
    │   │   └── metric.controller.js
    │   ├── routes/
    │   │   ├── health.routes.js
    │   │   ├── auth.routes.js
    │   │   ├── project.routes.js
    │   │   ├── service.routes.js
    │   │   ├── deployment.routes.js
    │   │   └── metric.routes.js
    │   ├── services/                  # Pure deterministic business logic
    │   │   ├── metricsConfig.js
    │   │   ├── metrics.service.js
    │   │   └── baseline.service.js
    │   ├── utils/
    │   │   ├── ApiError.js
    │   │   ├── asyncHandler.js
    │   │   └── metricsParser.js
    │   ├── app.js                     # Exportable Express app (for Supertest)
    │   └── server.js                  # DB connect, HTTP listen, graceful shutdown
    └── tests/
        ├── helpers/testDb.js
        ├── api/phase3.test.js
        ├── api/phase4.test.js
        ├── unit/metrics.service.test.js
        └── unit/baseline.service.test.js
```

### Database Models & Relationships (8 Collections)
All models use guarded registration (`mongoose.models.<Name> || mongoose.model(...)`) to prevent `OverwriteModelError` when Vitest loads multiple suites in a single fork.

| Model | Key Fields | Key Indexes & Invariants |
| :--- | :--- | :--- |
| **User** | `name`, `email`, `passwordHash` (`select: false`), `role` (`admin`\|`reviewer`\|`developer`), `isActive` | Unique `{ email: 1 }`; `{ role: 1 }`. `passwordHash` stripped in `toJSON`/`toObject`. |
| **Project** | `ownerId` (ref User), `name`, `description`, `environments[]`, `isDemo` | Unique `{ ownerId: 1, name: 1 }`; `{ ownerId: 1, createdAt: -1 }`. Delete cascades to child collections. |
| **Service** | `projectId` (ref Project), `ownerId` (ref User), `name`, `description`, `repositoryUrl` | Unique `{ projectId: 1, name: 1 }`. |
| **Deployment** | `deploymentCode` (`DEP-XXXXXXXX`), `projectId`, `ownerId`, `serviceName`, `version`, `redeploymentNumber`, `commitHash`, `environment`, `deployedAt`, `status`, `baselineDeploymentId`, `releaseNotes`, `isDemo` | Unique `{ deploymentCode: 1 }`; **non-unique** `{ projectId: 1, serviceName: 1, environment: 1, version: 1, deployedAt: -1 }` so legitimate redeployments of the same version are supported; `{ projectId: 1, deployedAt: -1 }`; `{ ownerId: 1, environment: 1, deployedAt: -1 }`. |
| **Metric** | `deploymentId`, `ownerId`, `serviceName`, `timestamp`, `latencyMs`, `errorRate`, `cpuUsage`, `memoryUsage`, `throughput`, `requestCount` (optional int), `endpoint` (optional), `source` (`api`\|`csv`\|`json`\|`seed`), `isDemo` | `{ deploymentId: 1, timestamp: 1 }`; **unique** `{ deploymentId: 1, serviceName: 1, timestamp: 1, endpoint: 1 }`; `{ ownerId: 1, timestamp: -1 }`. |
| **ReleasePolicy** | `ownerId`, `projectId` (nullable), `name`, `environment`, `version`, `warningBehavior` (`hold`\|`promote_with_warning`), `minSampleCount`, `windowMinutes`, `regressionThresholds`, `conditions[]`, `active`, `history[]` | `{ ownerId: 1, environment: 1, active: 1 }`; `{ projectId: 1, environment: 1, active: 1 }`. Operators strictly whitelisted (no `eval()`). |
| **Evaluation** | `deploymentId`, `baselineDeploymentId`, `projectId`, `ownerId`, `policyId`, `policyVersion`, `policySnapshot`, `observationWindow`, `minSampleCount`, `metricsSnapshot`, `comparison[]`, `regressionResults[]`, `policyResults[]`, `decision`, `decisionReason`, `warnings[]`, `triggeredBy`, `evaluatedAt`, `isImmutable` | `{ deploymentId: 1, evaluatedAt: -1 }`; `{ projectId: 1, decision: 1, evaluatedAt: -1 }`; `{ ownerId: 1, evaluatedAt: -1 }`. `pre('save')` rejects updates to existing records. |
| **Approval** | `evaluationId`, `deploymentId`, `projectId`, `ownerId`, `reviewerId`, `reviewerName`, `reviewerRole`, `decisionAtReview`, `action` (`approved`\|`rejected`\|`override_approved`), `comment`, `isOverride`, `overrideJustification`, `auditLog[]`, `decidedAt` | `{ evaluationId: 1, decidedAt: -1 }`; `{ deploymentId: 1, decidedAt: -1 }`; `{ projectId: 1, decidedAt: -1 }`; `{ reviewerId: 1, decidedAt: -1 }`. `pre('validate')` blocks normal approval on `REJECT` and requires `admin`/`reviewer` role + `overrideJustification` (≥ 10 chars) for overrides. |

### Implemented REST APIs
| Domain | Endpoints | Auth |
| :--- | :--- | :--- |
| Health | `GET /api/health` | Public |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` | Public / Bearer JWT (`/me`) |
| Projects | `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:id`, `PUT /api/projects/:id`, `DELETE /api/projects/:id` | Bearer JWT + ownership |
| Services | `GET /api/projects/:projectId/services`, `POST /api/projects/:projectId/services`, `GET /api/services/:id`, `PUT /api/services/:id`, `DELETE /api/services/:id` | Bearer JWT + ownership |
| Deployments | `GET /api/deployments`, `POST /api/deployments`, `GET /api/deployments/:id`, `PUT /api/deployments/:id` | Bearer JWT + ownership |
| Metrics | `POST /api/metrics/ingest`, `POST /api/metrics/upload`, `GET /api/metrics/:deploymentId` | Bearer JWT + ownership |

---

## 3. Development History

### Phase 1 — Workspace Inspection & Architectural Plan
- Confirmed empty workspace, Node `v24.11.0`, npm `11.6.1`, Git `2.53.0`, MongoDB `v8.3.7` (running), `mongosh 2.9.2`.
- Designed monorepo structure (`server/` + `client/`), 8-collection schema, percentile/comparison/decision algorithms, and 10-phase plan.
- Incorporated 6 review corrections before Phase 2:
  1. Equivalent observation window durations for baseline and current deployments.
  2. Zero-baseline handling via absolute differences and policy thresholds (not automatically incomparable).
  3. Non-unique Deployment version index to allow legitimate redeployments.
  4. Reviewer authorization, mandatory override justification comments, and audit logging.
  5. Modular backend keeping business logic out of controllers/DB.
  6. Indexes, schema validation, ownership checks, and secure password handling.

### Phase 2 — Backend Foundation & Mongoose Models
- Created `.gitignore`, `server/package.json`, `server/.env.example` (plus gitignored `server/.env`), `src/config/env.js`, `src/config/db.js`, `src/utils/ApiError.js`, `src/utils/asyncHandler.js`, `src/middleware/errorHandler.js`, `src/routes/health.routes.js`, `src/app.js`, `src/server.js`, and all 8 models + `src/models/index.js`.
- Verified MongoDB connection (`readyState: 1`, db `releasegate`), zero duplicate-index warnings, `GET /api/health` → `200`, unknown route → normalized `404`.

### Phase 3 — Auth, Projects, Services & Deployments APIs
- Created `auth.js`, `validate.js`, 5 Zod validator files, 4 controllers (`auth`, `project`, `service`, `deployment`), 4 routers, `vitest.config.js`, `tests/helpers/testDb.js`, and `tests/api/phase3.test.js`.
- Key security choice: self-registration allows only `developer` or `reviewer` (never `admin`).
- **Actual test result:** `10 passed (10)` in `tests/api/phase3.test.js` (`7.28s`).

### Phase 4 — Metrics Ingestion (REST, CSV & JSON)
- Installed `multer` and `csv-parse`.
- Created `src/middleware/upload.js`, `src/utils/metricsParser.js`, `src/validators/metric.validator.js`, `src/controllers/metric.controller.js`, `src/routes/metric.routes.js`, and `tests/api/phase4.test.js`.
- Updated `Metric.js` with integer validator on `requestCount` and unique duplicate-prevention index `{ deploymentId: 1, serviceName: 1, timestamp: 1, endpoint: 1 }`.
- Limits: **2 MB** file size, **1,000 samples** per batch, timestamp not `> 5 min` future and not `> 5 yr` past, memory-only uploads, all-or-nothing validation (`400` with row-level errors) and duplicate detection (`400` in-batch / `409` DB).
- **Bug fixed during Phase 4 testing:** `OverwriteModelError: Cannot overwrite User model once compiled` when Vitest loaded multiple suites in `singleFork: true`. Fixed by changing all 8 model exports to `mongoose.models.<Name> || mongoose.model(...)`.
- **Actual test result:** `2 passed (2)` files, **`16 passed (16)`** tests (`14.78s`).

### Phase 5 — Pure Metrics Aggregation & Baseline Comparison Services
- Created `src/services/metricsConfig.js`, `src/services/metrics.service.js`, `src/services/baseline.service.js`, `tests/unit/metrics.service.test.js`, and `tests/unit/baseline.service.test.js`.
- Zero Express/Mongoose imports inside services.
- **Actual test result (`npm --prefix server test`):**
  - `tests/unit/metrics.service.test.js`: `7 passed` (`15ms`)
  - `tests/unit/baseline.service.test.js`: `6 passed` (`16ms`)
  - `tests/api/phase4.test.js`: `6 passed` (`5.17s`)
  - `tests/api/phase3.test.js`: `10 passed` (`7.47s`)
  - **Total:** `4 passed (4)` files, **`29 passed (29)`** tests (`18.66s`).

### Phase 6 — Regression, Policy, Decision, Evaluation, Approvals, Dashboard & Swagger
- Installed `swagger-ui-express`.
- Pure services: `regression.service.js`, `policy.service.js` (strict operator switch, no `eval()`), `decision.service.js` (deterministic precedence: missing policy/baseline/evidence → `HOLD`, critical failure → `REJECT`, warning failure → `HOLD` or `PROMOTE` via `warningBehavior`, else `PROMOTE`).
- Orchestration service: `evaluation.service.js` (equivalent observation windows, immutable `policySnapshot` & `metricsSnapshot`).
- Added APIs: `/api/metrics/:deploymentId/aggregate`, `/api/policies` (versioned with `history[]`), `/api/evaluations` (`/:deploymentId/run`, list, detail), `/api/approvals` (override guard + audit log), `/api/dashboard/summary`, and Swagger UI at `/api/docs` (`/api/docs/openapi.json`).
- **Actual test result (`npm --prefix server test`):** `7 passed (7)` files, **`43 passed (43)`** tests (`27.20s`, zero deprecation warnings).

### Phases 7–8 — React Frontend Development & Full Backend Integration
- Scaffolded `client/` with React 18, Vite 6, Tailwind CSS 3, React Router 6, Axios, Recharts, Lucide React, and Vitest + Testing Library.
- Built centralized Axios client (`client/src/services/api.js`) with JWT Bearer injection, `401` logout event handling, and consistent `401`/`403`/`404`/`409`/`429` error messages.
- Built `AuthContext`, `ToastContext`, `ProtectedRoute`, `AppLayout` (collapsible desktop sidebar + responsive mobile drawer), and reusable dark-mode SaaS UI components (`DecisionBadge`, `EnvBadge`, `StatCard`, `LoadingState`, `ErrorState`, `EmptyState`, `Modal`, `ConfirmDialog`, `PageHeader`).
- Implemented all **13 pages** wired to real MongoDB-backed endpoints: `LoginPage`, `RegisterPage`, `DashboardPage`, `ProjectsPage`, `ProjectDetailPage`, `ServicesPage`, `DeploymentsPage`, `DeploymentDetailPage`, `MetricsPage`, `ComparePage`, `PoliciesPage`, `EvaluationsPage`, `EvaluationDetailPage`, `ApprovalsPage`, `SettingsPage`.
- **Bug fixed during frontend testing:** `getErrorMessage()` defaulted `baseMessage` to the generic fallback before checking HTTP status codes (`401`/`403`/`404`/`409`/`429`). Fixed ordering and re-verified.
- **Actual test & build results:**
  - `npm --prefix client test`: `1 passed (1)` file, **`4 passed (4)`** tests (`14.03s`).
  - `npm --prefix client run build`: built cleanly (`dist/index.html`, CSS 23.59 kB, JS 755.33 kB).
  - `npm --prefix server test`: `8 passed (8)` files, **`49 passed (49)`** tests (`29.46s`).

### GitHub Push
- Initialized Git repository on `main`, pushed 50 tracked files (no `.env`, no `node_modules/`) to `https://github.com/Arjun-maurya7/ReleaseGate` at commit `f0ff1ea`.

---

## 4. Technical Knowledge

### Algorithms & Core Logic

#### A. Linear-Interpolated Percentile (`calculatePercentile` in `metrics.service.js`)
1. Copy and sort numeric array ascending (never mutates caller array).
2. Return `sorted[0]` if length is 1, or `null` if empty / contains non-finite values.
3. Compute continuous rank: `r = (percentile / 100) * (n - 1)`.
4. Split into `lowerIndex = Math.floor(r)`, `upperIndex = Math.ceil(r)`, `fraction = r - lowerIndex`.
5. Interpolate: `sorted[lowerIndex] + fraction * (sorted[upperIndex] - sorted[lowerIndex])`.

*Example:* For `[100, 120, 140, 160, 200]` (`n = 5`):
- `P50`: `r = 2.0` → `140`
- `P95`: `r = 3.8` → `160 + 0.8 * 40 = 192`
- `P99`: `r = 3.96` → `160 + 0.96 * 40 = 198.4`

#### B. Weighted Error Rate (`aggregateMetrics` in `metrics.service.js`)
- If **every** valid sample has a finite non-negative `requestCount` and `totalRequests > 0`:
  `errorRate = sum(sample.errorRate * sample.requestCount) / totalRequests` (`weighted_by_request_count`).
- Otherwise falls back to arithmetic mean (`arithmetic_mean`).
- Why this matters: a 10% error rate during 100 requests and 1% during 900 requests is **1.9%**, not the unweighted average **5.5%**.

#### C. Zero-Baseline Safe Comparison (`calculateMetricDelta` in `baseline.service.js`)
- Standard case (`baseline !== 0`): `percentageChange = ((current - baseline) / baseline) * 100`.
- Zero-baseline case (`baseline === 0`):
  - Never divides by zero (no `Infinity` / `NaN`).
  - Returns `comparable: true`, `absoluteDiff = current - 0`, `percentageChange: null`, `comparisonMethod: 'absolute_and_policy_threshold'`.
  - Lets absolute policy thresholds in Phase 6 decide acceptability.

#### D. Metric Directions (`metricsConfig.js`)
- **Lower is better:** `avgLatency`, `p50Latency`, `p95Latency`, `p99Latency`, `errorRate`, `avgCpuUsage`, `maxCpuUsage`, `avgMemoryUsage`, `maxMemoryUsage`.
- **Higher is better:** `avgThroughput`.

#### E. Key Implementation Decisions
- **JavaScript (ESM) over TypeScript:** Prioritizes delivering a clean, fully tested MERN app within the 72-hour assessment window.
- **Express 5 compatibility (`validate.js`):** In Express 5, `req.query` is a getter-only property; Zod-parsed params/query are stored on `req.validated` to avoid runtime errors.
- **All-or-nothing batch ingestion:** Rejecting the entire batch on validation errors or duplicates prevents silent data loss and half-ingested deployments.
- **Immutable `Evaluation` & `Approval` models:** Historical evidence and audit logs cannot be rewritten when a policy is edited later.
- **No `eval()` / `new Function()` for policies:** Only strictly whitelisted operators (`lessThan`, `lessThanOrEqual`, `greaterThan`, `greaterThanOrEqual`).
- **Isolated test database (`releasegate_test`):** Tests never touch dev/demo records in `releasegate`.

---

## 5. Questions and Answers

*(Record important technical questions asked during development here with explanation, answer, and code references.)*

### Q1: Why shouldn't a Deployment have a unique index on `{ projectId, serviceName, environment, version }`?
- **Explanation:** In real engineering workflows, the same version (e.g., `1.0.0`) may legitimately be redeployed after a config change, infrastructure restart, or failed rollout.
- **Answer:** ReleaseGate uses a **non-unique** compound index `{ projectId: 1, serviceName: 1, environment: 1, version: 1, deployedAt: -1 }`, tracks `redeploymentNumber` (auto-incremented when omitted), and uniquely identifies each deployment via `deploymentCode` (`DEP-XXXXXXXX`). Exact duplicates (same version **and** same `redeploymentNumber`) are still rejected with `409 Conflict`.
- **Code reference:** [Deployment.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/models/Deployment.js), [deployment.controller.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/controllers/deployment.controller.js).

### Q2: Why does ReleaseGate require equivalent observation windows when comparing baseline and current deployments?
- **Explanation:** Comparing 5 minutes of `v2.0` traffic against 2 hours of `v1.0` traffic skews averages, tail latencies (P95/P99), and sample counts.
- **Answer:** `compareDeployments` verifies that both baseline and current aggregations have matching `window.durationMinutes` (and match `expectedDurationMinutes` when specified). If they differ, it returns `comparable: false` with `reason: 'unequal_observation_windows'`.
- **Code reference:** [metrics.service.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/services/metrics.service.js), [baseline.service.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/services/baseline.service.js).

### Q3: How did we fix `OverwriteModelError` when running multiple Vitest API suites?
- **Problem:** With `poolOptions.forks.singleFork: true` in Vitest, Mongoose's global model cache retained `User` when the second test file re-imported models.
- **Root Cause:** Calling `mongoose.model('User', schema)` unconditionally throws if `'User'` is already registered in that process.
- **Solution & Verification:** Guarded all 8 model exports with `mongoose.models.<Name> || mongoose.model('<Name>', schema)`. Re-running `npm --prefix server test` passed `29/29` tests across 4 files.
- **Code reference:** [server/src/models/](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/models/).

---

## 6. Code0 Reviews

### Review Session 3 — Phases 7–8 Frontend Code0 Review (2026-12-26)
- **Independent Verification:** Logged `RG-F01`–`RG-F11` in [CODE0_FINDINGS.md](file:///c:/Users/arjun/OneDrive/Desktop/SW/docs/CODE0_FINDINGS.md). Verified directly against source: `RG-F03`, `RG-F04`, and backend `RG-F05` were **already resolved in Review Session 2** (`expectedVersion`, `history[]` fields, `unique_active_policy_per_scope`, and reviewer-only RBAC in `approval.controller.js`). Valid frontend improvements confirmed: `RG-F02` (stale 401 token check), `RG-F05` (hide/disable button for developers), `RG-F06` (decouple baseline list from table filter), `RG-F07` (stale service fetch race guard), `RG-F08` (surface aggregate errors & partial sample notice), `RG-F10` (label trend chart as recent evaluations).

### Review Session 2 — Phases 2–6 Independent Code0 Review (2026-12-26)
- **Tool:** Code0 (`frigga.code0`) covering Phase 6 implementation.
- **Remediation Status:** All **12 findings (`RG-01`–`RG-12`) are `Resolved (Verified)` / `Resolved (Documented)`** in [CODE0_FINDINGS.md](file:///c:/Users/arjun/OneDrive/Desktop/SW/docs/CODE0_FINDINGS.md):
  - Fixed: `RG-01` (policy scope), `RG-02` (reviewer separation, no dev self-approval), `RG-03` (self-baseline guard), `RG-05` (Zod aggregate query bounds), `RG-06` (one active policy per scope via partial unique index), `RG-07` (`description` & `active` in policy history), `RG-08` (optimistic concurrency `409`), `RG-09` (Evaluation query-level immutability), `RG-10` (loop-based `computeMax` tested with 150k samples).
  - Documented (in Swagger + docs): `RG-04` (advisory regression warnings), `RG-11` (sample-level percentile semantics), `RG-12` (lifetime decision ratio).
- **Test Baseline:** `8 passed (8)` files · **`49 passed (49)`** tests (`npm --prefix server test`, `32.91s`).

### Review Session 1 — Phases 2–5 Backend Source Review (2026-12-26)
- **Tool:** Code0 (`frigga.code0`) against commit `f0ff1ea` (source review only).
- **Remediation Status:** All **7 High & Medium findings (`C0-001`–`C0-007`) are now `Resolved (Verified)`** with passing tests in [code0-remediation.test.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/tests/api/code0-remediation.test.js). Full details in [CODE0_FINDINGS.md](file:///c:/Users/arjun/OneDrive/Desktop/SW/docs/CODE0_FINDINGS.md).
  - `C0-001`: Baseline deployment validated for matching `projectId`, `serviceName`, and `environment` on create & update.
  - `C0-002`: Unique compound index `unique_deployment_version_redeployment` enforced in MongoDB; concurrent races return `409`.
  - `C0-003`: Explicit compensating rollback on concurrent metric duplicate-key errors (honestly documented as non-ACID on standalone MongoDB).
  - `C0-004`: Public self-registration restricted strictly to `developer` (defense-in-depth in both Zod validator and controller).
  - `C0-005`: Auth rate limiter added on `/api/auth/login` and `/api/auth/register` (`429 TOO_MANY_REQUESTS`).
  - `C0-006`: Production fails fast if `MONGODB_URI` is unset (no localhost fallback).
  - `C0-007`: Project deletion executes sequentially in child-first order; service deletion explicitly documents historical retention.
- **Remaining Low/Info/Planned items:** `C0-008`, `C0-009` (low/doc), `C0-010`–`C0-011` (Phase 6 scope).

---

## 7. Known Issues

| ID | Category | Description | Status |
| :--- | :--- | :--- | :--- |
| KI-001 | Dependencies | `npm install` in `server/` reported 6 audit advisories in transitive dependencies. Did not run `npm audit fix --force` to avoid breaking Express 5 / Vitest 3 compatibility. | Open (low risk for local dev/assessment) |
| KI-002 | Scope | Phases 6–10 (regression/policy/decision engine, approvals/dashboard APIs, Swagger, React frontend, ShopEase seed script, final docs & browser verification) are not yet implemented. | Planned |
| KI-003 | Code0 Review | High & Medium findings (`C0-001`–`C0-007`) resolved & verified (`36/36` tests passing). Low/planned items (`C0-008`–`C0-011`) tracked in [CODE0_FINDINGS.md](file:///c:/Users/arjun/OneDrive/Desktop/SW/docs/CODE0_FINDINGS.md). | Open (Low only) |

---

## 8. Current Project Status

- **Completed Phases:** **All Phases 1–10 Complete** + Code0 Sessions 1–3 Remediated
- **Current State:** Complete, tested, seeded, browser-verified MERN application ready for review & GitHub submission
- **Latest Verification Results:**
  - `npm --prefix server run seed` (run twice): Idempotent — Run 1 created demo users, `ShopEase`, 3 services, policy, `v1.0.0`–`v1.3.0` (`PROMOTE`, `REJECT`, `HOLD`), and 1 reviewer approval; Run 2 created 0 duplicates.
  - `npm --prefix server test`: **`8 passed (8)` files, `49 passed (49)` tests** (`78.59s`).
  - `npm --prefix client test`: **`1 passed (1)` file, `5 passed (5)` tests** (`19.01s`).
  - `npm --prefix client run build`: **Succeeded** (`vite v6.4.6`, CSS 23.63 kB, JS 756.52 kB).
  - **Live Browser Verification (`http://localhost:5173`):** Login redirect, Dashboard KPIs (`1` project, `4` deployments, `1` promoted, `1` on hold, `1` rejected, `33.3%` decision ratio), 3 Recharts charts, `/deployments`, `/evaluations` (`PROMOTE`/`REJECT`/`HOLD`), `/compare`, `/policies`, `/approvals` (disabled `"Reviewer Only"` buttons for developer + 1 reviewer approval audit log), `/settings` (`API Health: healthy`, `MongoDB: Connected`). **0 console errors, 0 failed HTTP requests.**
- **Final Submission Prep (2026-12-26):**
  - Caught & fixed reviewer visibility bug in `server/src/controllers/evaluation.controller.js`: `reviewer`/`admin` accounts can now list & inspect evaluations pending review while developers remain strictly isolated to `ownerId`. Re-verified with `npm --prefix server test` (`49/49` passing) and live browser check as `reviewer@shopease.dev` (all 3 ShopEase evaluations `HOLD`/`REJECT`/`PROMOTE` visible with enabled `"Record Decision"` buttons).
  - Created [INTERVIEW_PREPARATION.md](file:///c:/Users/arjun/OneDrive/Desktop/SW/docs/INTERVIEW_PREPARATION.md) with 1-minute intro, architecture walkthrough, algorithms, RBAC, Code0 summary, and 15 technical Q&As.
  - Saved genuine live browser screenshots to `docs/screenshots/` and linked them in `README.md`.
- **Pending Tasks:** Final GitHub push (not deployed/hosted per request).

---

## Maintenance Rules

1. Update `PROJECT_MEMORY.md` alongside meaningful code changes, technical decisions, bug fixes, or important Q&As — do not defer to the end of a phase.
2. When a technical question is asked and answered, preserve the question, explanation, answer, and code references under Section 5.
3. When a bug is fixed, record original problem, root cause, solution, and verification.
4. Keep the actual source code as authority; never invent details or fabricate Code0 reviews.
5. Avoid duplicate entries — keep sections organized and concise.
