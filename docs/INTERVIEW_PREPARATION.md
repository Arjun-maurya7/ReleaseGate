# ReleaseGate — Interview Preparation Guide

> Written strictly from the actual implemented codebase in this repository (Phases 1–10 + Code0 Sessions 1–3). Every class, function, route, and test number matches the real source code.

---

## 1. One-Minute Project Introduction

"I built **ReleaseGate**, a MERN-stack **evidence-based software release verification platform**. The problem it solves is the gap between *deployment success* and *release health*: CI/CD pipelines tell you whether code deployed, not whether latency spiked, error rates rose, or resources saturated right after rollout.

ReleaseGate sits between deployment completion and release promotion. Developers register projects, services, and deployments, then ingest timestamped performance metrics via REST API or CSV/JSON upload. A pure deterministic evaluation engine inside the Node.js backend aggregates those metrics over equivalent observation windows—including linear-interpolated P50, P95, and P99 latencies and weighted error rate—compares them against a healthy baseline, checks configurable release policies, and outputs **PROMOTE**, **HOLD**, or **REJECT**.

Every evaluation stores an immutable snapshot of the policy and metrics used so later policy edits can never rewrite history. Finally, reviewer authorization is separated from developer ownership with audit-logged approvals and justified overrides. The project is backed by 8 Mongoose collections, Swagger OpenAPI docs, a dark-mode React + Recharts dashboard, and **54 automated tests** (49 backend + 5 frontend)."

---

## 2. Problem Statement & Why ReleaseGate Exists

- **Example scenario (`ShopEase` `payment-service`):**
  - `v1.0.0` (baseline): Latency `~120 ms`, Error rate `~0.5%`, CPU `~35%`, Memory `~42%`.
  - `v1.1.0` (healthy): Latency `~118 ms`, Error rate `~0.4%` → **`PROMOTE`**.
  - `v1.2.0` (degraded): Latency `~480 ms`, Error rate `~8.2%`, CPU `~78%`, Memory `~81%` → **`REJECT`**.
  - `v1.3.0` (only 3 metric samples vs required 10): → **`HOLD`**.
- **Core insight:** Never treat *missing or insufficient data* as *healthy data*.

---

## 3. Architecture & End-to-End Request Flow

```text
React Frontend (Vite + Tailwind + Recharts)
        │  Axios + JWT Bearer (client/src/services/api.js)
        ▼
Express 5 API (server/src/app.js)
  Helmet → CORS → Rate Limiter (/auth) → JWT Auth → Zod Validation → Controller
        │
        ▼
evaluation.service.js (Orchestration)
  ├── metrics.service.js     (pure: window filter, P50/P95/P99, weighted errorRate)
  ├── baseline.service.js    (pure: equivalent windows, zero-baseline deltas)
  ├── regression.service.js  (pure: direction-aware advisory detection)
  ├── policy.service.js      (pure: safe operator switch — no eval())
  └── decision.service.js    (pure: deterministic PROMOTE / HOLD / REJECT)
        │
        ▼
MongoDB (8 Collections: User, Project, Service, Deployment, Metric,
         ReleasePolicy, Evaluation [immutable], Approval [immutable])
```

---

## 4. Baseline Comparison & Regression Detection

- **Equivalent Observation Windows:** Both baseline and current deployments use `[deployedAt, deployedAt + windowMinutes]`. `compareDeployments()` rejects unequal windows (`unequal_observation_windows`).
- **Percentage Change Formula:** `((current - baseline) / baseline) * 100`.
- **Zero-Baseline Safety:** When `baseline === 0` (e.g., `errorRate: 0% → 2%`), we **never** divide by zero or return `Infinity`/`NaN`. We return `comparable: true`, `absoluteDiff: 2`, `percentageChange: null`, and `comparisonMethod: 'absolute_and_policy_threshold'`, deferring pass/fail to absolute policy rules.
- **Metric Direction (`metricsConfig.js`):**
  - Lower is better: latency (`avg`, `p50`, `p95`, `p99`), `errorRate`, CPU (`avg`, `max`), memory (`avg`, `max`).
  - Higher is better: `avgThroughput`.
- **Advisory vs Gating:** In ReleaseGate today, `regressionThresholds` emit **advisory warnings**, while policy `conditions[]` gate `REJECT` and `HOLD`.

---

## 5. Deterministic Decision Logic (`decision.service.js`)

Strict precedence order:
1. Missing or invalid policy → **`HOLD`**
2. Missing baseline deployment → **`HOLD`**
3. Non-comparable evidence (insufficient samples, unequal windows, invalid data) → **`HOLD`**
4. Missing policy-required metric → **`HOLD`**
5. Any `critical` condition fails → **`REJECT`**
6. Any `warning` condition fails → **`HOLD`** (default) or **`PROMOTE`** with warning if `warningBehavior === 'promote_with_warning'`
7. All required checks pass → **`PROMOTE`**

---

## 6. JWT Authentication & RBAC

- Passwords hashed with `bcryptjs` (12 salt rounds); `passwordHash` has `select: false` and is stripped in `toJSON`/`toObject`.
- JWT signed with `JWT_SECRET` and expiry (`JWT_EXPIRES_IN`). Middleware reloads the user from MongoDB to check `isActive`.
- Public self-registration (`POST /api/auth/register`) strictly allows `developer` only — blocks `reviewer` and `admin` privilege escalation (both in Zod schema and controller).
- Separate reviewer RBAC:
  - Developers **cannot** call `POST /api/approvals` (`403`).
  - Reviewers/admins **can** list & inspect evaluations (`GET /api/evaluations`) and record approvals/rejections/overrides.
  - Normal `approved` on a `REJECT` evaluation is blocked (`400`); overrides require `override_approved` + `overrideJustification` ≥ 10 characters.
- Auth endpoints are throttled via `express-rate-limit` (`15 req / 15 min` prod, `100 / 15 min` dev).

---

## 7. Key Database Indexes & APIs

- `Deployment`: unique `deploymentCode`, **unique compound** `{ projectId, serviceName, environment, version, redeploymentNumber }` (supports legitimate redeployments when `redeploymentNumber` increments, blocks concurrent duplicate races).
- `Metric`: `{ deploymentId, timestamp }` for fast window queries; **unique** `{ deploymentId, serviceName, timestamp, endpoint }` to prevent duplicate samples.
- `ReleasePolicy`: **partial unique** `{ ownerId, projectId, environment }` where `{ active: true }` + atomic `expectedVersion` optimistic concurrency (`409`).
- `Evaluation`: `pre('save')` + query pre-hooks block `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `findOneAndReplace`, and deletes (except internal `allowCascadeDelete: true` during project deletion).
- `Approval`: `pre('validate')` enforces override justification and reviewer role; `pre('save')` prevents modification.

---

## 8. Testing Strategy & Actual Results

- **Backend (`npm --prefix server test`):** `8 passed (8)` files, **`49 passed (49)`** tests (isolated `releasegate_test` DB).
  - Unit tests: `metrics.service.test.js` (7), `baseline.service.test.js` (6), `phase6-engines.test.js` (5).
  - API & integration tests: `phase3.test.js` (10), `phase4.test.js` (6), `code0-remediation.test.js` (7), `code0-session2.test.js` (6), `phase6.test.js` (2).
- **Frontend (`npm --prefix client test`):** `1 passed (1)` file, **`5 passed (5)`** tests (badges, zero-baseline formatter, HTTP error mapping, LoginPage, stale `401` guard).
- **Production build (`npm --prefix client run build`):** `vite v6.4.6` succeeds cleanly.
- **Seed idempotency (`npm --prefix server run seed`):** Verified run twice — zero duplicates on second run.

---

## 9. Code0 Review Workflow (3 Real Sessions)

1. **Session 1 (`C0-001`–`C0-007`, Backend Phases 2–5):** Caught baseline service/env gap, deployment uniqueness race, non-ACID `insertMany` comment, `reviewer` self-signup escalation, missing rate limiter, prod `MONGODB_URI` localhost fallback, and `Promise.all` project delete order. All 7 fixed and verified.
2. **Session 2 (`RG-01`–`RG-12`, Phase 6):** Caught explicit `policyId` scope bypass, developer self-approval, self-baseline override, unvalidated aggregate query params, multi-active policy ambiguity, incomplete history snapshots, policy update race, query-level Evaluation immutability, and `Math.max(...arr)` stack overflow. Fixed `RG-01`–`RG-03`, `RG-05`–`RG-10` and documented `RG-04`, `RG-11`, `RG-12`.
3. **Session 3 (`RG-F01`–`RG-F11`, Frontend Phases 7–8):** Independently verified 3 claims (`RG-F03`, `RG-F04`, backend `RG-F05`) were already fixed in Session 2. Fixed real frontend bugs: stale `401` interceptor (`RG-F02`), disabled reviewer buttons (`RG-F05` UI), decoupled baseline dropdown (`RG-F06`), service fetch race guards (`RG-F07`), visible aggregate errors (`RG-F08`), and trend chart labelling (`RG-F10`).
4. **Final Reviewer Verification Fix:** Discovered and fixed `evaluation.controller.js` so `reviewer`/`admin` accounts can list and inspect evaluations pending review (previously filtered solely by `ownerId`).

---

## 10. Known Limitations & Trade-offs

- Percentiles are computed over ingested `latencyMs` sample values (sample-level summaries if rows are interval aggregates, not raw per-request histograms).
- Standalone MongoDB uses pre-write validation + compensating rollback on concurrent metric duplicates (true multi-doc transactions require a replica set).
- JWT stored in `localStorage` for SPA simplicity (`HttpOnly`/`SameSite`/`Secure` cookies recommended for hardened production).
- Dashboard Decision Ratio is lifetime latest decisions per deployment (no fixed time window).
- List screens fetch up to 100 items without full pagination controls.

---

## 11. 15 Likely Technical Interview Questions & Answers

1. **Why separate `services/` from Express controllers?**
   To keep core math and decision logic pure, deterministic, reusable across API routes and seed scripts, and unit-testable without mocking HTTP or MongoDB.
2. **How do you calculate P95 and P99 latency?**
   Copy and sort `latencyMs` ascending, compute `rank = (percentile / 100) * (n - 1)`, and linearly interpolate between `Math.floor(rank)` and `Math.ceil(rank)`.
3. **Why use weighted error rate?**
   Averaging percentages blindly distorts results when intervals have different traffic volumes. Weighting by `requestCount` computes `sum(errorRate * requestCount) / totalRequests`.
4. **What happens if the baseline error rate is `0%`?**
   `calculateMetricDelta()` avoids division by zero, sets `percentageChange: null`, returns `absoluteDiff`, and marks `comparisonMethod: 'absolute_and_policy_threshold'` so policy thresholds evaluate it cleanly.
5. **Why not use a unique index on `{ projectId, serviceName, environment, version }`?**
   Legitimate redeployments of the same version happen in real ops. We include `redeploymentNumber` in the unique compound index so retries increment cleanly while concurrent duplicates hit `409 Conflict`.
6. **How do you prevent policy edits from rewriting past evaluations?**
   Every `Evaluation` embeds an immutable `policySnapshot` and `metricsSnapshot`, and Mongoose `pre('save')` + query pre-hooks reject updates and deletes.
7. **How do you prevent concurrent policy edits from overwriting each other?**
   `updatePolicy()` uses atomic `findOneAndUpdate({ _id, ownerId, version: targetVersion }, { $inc: { version: 1 }, $push: { history } })`. Stale callers receive `409 Conflict`.
8. **Why doesn't the policy engine use `eval()`?**
   `eval()` or `new Function()` introduces remote code execution risk. `policy.service.js` uses a strict `switch` over four whitelisted operators.
9. **How do you stop privilege escalation on signup?**
   `registerSchema` restricts `role` to `developer` only, and `auth.controller.js` hardcodes `role: 'developer'` as defense-in-depth.
10. **What if a developer calls `POST /api/approvals` directly with curl?**
    Backend RBAC checks `['admin', 'reviewer'].includes(req.user.role)` and returns `403 Forbidden`. The UI also disables the button, but security is enforced server-side.
11. **What if a reviewer approves a `REJECT` evaluation normally?**
    Rejected with `400 Bad Request`. Only `override_approved` with a mandatory `overrideJustification` (≥ 10 characters) is accepted, and an immutable `auditLog[]` entry is recorded.
12. **Why did you replace `Math.max(...cpus)`?**
    JavaScript spread passes every element as a function argument, which throws `RangeError: Maximum call stack size exceeded` on huge arrays. A simple `for` loop handles 150,000+ samples safely.
13. **How do you handle a late `401` on the frontend?**
    The Axios response interceptor compares the token in the failed request's `Authorization` header against the current `localStorage` token and only logs out if they match.
14. **Why did Express 5 need `req.validated` in `validate.js`?**
    In Express 5, `req.query` is a getter-only property; assigning to it directly throws. Storing parsed query/params on `req.validated` avoids mutating it.
15. **What is one thing Code0 missed that you caught yourself?**
    During Session 3, Code0 reported `expectedVersion`, history fields, and reviewer RBAC as missing, which we had already fixed in Session 2. And during final live reviewer testing, we caught that `evaluation.controller.js` still filtered `GET /api/evaluations` by `ownerId`, blocking reviewers from seeing evaluations to approve — which we fixed cleanly with tests.
