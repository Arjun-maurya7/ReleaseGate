# ReleaseGate — Code0 Review Findings Log

> **Purpose:** Maintain an independent, verifiable record of actual **Code0 (`frigga.code0`)** VS Code extension reviews, findings, independent verifications, and resolution status.
> **Rule:** Never fabricate Code0 reviews or outputs. Only log reviews actually performed with Code0.

---

## Summary Table

| ID | Date | Scope / File(s) | Review Type | Severity | Finding Summary | Resolution Status | Verified By |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| C0-001 | 2026-12-26 | `deployment.controller.js` | Architecture / Validation | High | Baseline validation enforced project ownership only, not matching `serviceName` or `environment`. | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-002 | 2026-12-26 | `Deployment.js`, `deployment.controller.js` | Concurrency / DB | High | Duplicate `(projectId, serviceName, environment, version, redeploymentNumber)` check was race-prone without a unique compound index. | `Resolved (Verified)` | `code0-remediation.test.js` + live MongoDB index check |
| C0-003 | 2026-12-26 | `metric.controller.js` | Data Integrity / DB | Medium | `insertMany(..., { ordered: true })` did not guarantee atomic persistence on concurrent DB errors. | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-004 | 2026-12-26 | `auth.validator.js`, `auth.controller.js` | Security / RBAC | High | Self-registration allowed choosing `reviewer` role (override-authorized in `Approval.js`). | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-005 | 2026-12-26 | `rateLimiter.js`, `auth.routes.js` | Security | Medium | No rate limiting on login/register endpoints. | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-006 | 2026-12-26 | `config/env.js` | Reliability / Config | Medium | `MONGODB_URI` silently fell back to `localhost` even when `NODE_ENV=production`. | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-007 | 2026-12-26 | `project.controller.js`, `service.controller.js` | Data Integrity / DB | Medium | Project deletion used `Promise.all` (non-sequential); service deletion retention policy undocumented. | `Resolved (Verified)` | `code0-remediation.test.js` |
| C0-008 | 2026-12-26 | `Deployment.js`, `Metric.js` | Schema Design | Low | Deployments/metrics snapshot `serviceName` without storing `serviceId` reference. | `Open` | Source-verified |
| C0-009 | 2026-12-26 | `metrics.service.js` | Analytics / Accuracy | Low | Non-error-rate averages are unweighted per sample; percentiles operate on ingested `latencyMs` samples. | `Open` (documented) | Source-verified |
| C0-010 | 2026-12-26 | `routes/`, `services/` | Architecture / Scope | Info | Aggregation, baseline comparison, regression, policy, evaluation, approval, and dashboard APIs wired in Phase 6. | `Resolved (Verified)` | `phase6.test.js` |
| C0-011 | 2026-12-26 | `tests/` | Testing | Low | End-to-end API tests for complete ShopEase evaluation/policy/approval workflow added in Phase 6. | `Resolved (Verified)` | `phase6.test.js` + `phase6-engines.test.js` |

---

## Review Session 3 — Phases 7–8 Frontend & Integration Review (`RG-F01`–`RG-F11`, 2026-12-26)

- **Tool:** Code0 (`frigga.code0`)
- **Independent Verification Result:** Cross-checked directly against live source code (`server/` and `client/`). **3 backend claims were already resolved in Review Session 2**, while **6 frontend issues are confirmed valid**.

| ID | Severity | File(s) | Independent Verification | Status |
| :--- | :---: | :--- | :--- | :---: |
| RG-F01 | Medium | `client/src/services/api.js` | Confirmed — JWT stored in `localStorage` (standard assessment trade-off; document XSS/HttpOnly cookie note). | `Documented Trade-off` |
| RG-F02 | Medium | `client/src/services/api.js` | Fixed — interceptor only clears session if failed token matches current stored token. | `Resolved (Verified)` |
| RG-F03 | High | `policy.validator.js`, `policy.controller.js` | **Already fixed in Session 2** — `expectedVersion` is in Zod schema (line 55) & atomically enforced (`code0-session2.test.js` passes `[200, 409]`). | `Already Resolved (Verified)` |
| RG-F04 | Medium | `ReleasePolicy.js`, `policy.controller.js` | **Already fixed in Session 2** — `description`/`active` saved in `history[]` & `unique_active_policy_per_scope` index active (line 190). | `Already Resolved (Verified)` |
| RG-F05 | High | `ApprovalsPage.jsx`, `approval.controller.js` | Backend enforces `reviewer`/`admin` on all actions; UI disables buttons with "Reviewer Only" for developers (browser-verified). | `Resolved (Verified)` |
| RG-F06 | Medium | `client/src/pages/DeploymentsPage.jsx` | Fixed — baseline dropdown fetches unfiltered list independently of table environment filter. | `Resolved (Verified)` |
| RG-F07 | Medium | `DeploymentsPage.jsx`, `ServicesPage.jsx` | Fixed — active flag guards discard stale out-of-order service responses on project switch. | `Resolved (Verified)` |
| RG-F08 | Medium | `client/src/pages/MetricsPage.jsx` | Fixed — `Promise.allSettled` surfaces partial aggregate errors and displays first-100 sample notice. | `Resolved (Verified)` |
| RG-F09 | Medium | List pages | Documented in `README.md` Known Limitations (fixed 100-item fetch without full pagination UI). | `Documented Trade-off` |
| RG-F10 | Low | `DashboardPage.jsx` | Fixed — trend chart subtitle explicitly states "across recent evaluations (may include multiple runs per deployment)". | `Resolved (Verified)` |
| RG-F11 | Medium | `client/src/test/app.test.jsx` | Added `RG-F02` stale `401` interceptor test (`5/5` frontend tests passing). | `Resolved (Partial — E2E verified in browser)` |

---

## Review Session 2 — Phases 2–6 Backend Review (`RG-01` through `RG-12`, 2026-12-26)

- **Tool:** Code0 (`frigga.code0`)
- **Scope:** Full `server/` backend including uncommitted Phase 6 files (source review only).
- **Status:** Logged & triaged — **no code changes applied yet**.

| ID | Severity | Affected File / Function | Finding Summary | Status |
| :--- | :---: | :--- | :--- | :---: |
| RG-01 | High | `evaluation.service.js` → `resolvePolicyForEvaluation()` | Enforces matching `environment` and `projectId` (or global `null`) on explicit `policyId`. | `Resolved (Verified)` |
| RG-02 | High | `approval.controller.js` → `createApproval()` | Restricts approval/rejection/override to `reviewer`/`admin` roles; prevents developer self-approval. | `Resolved (Verified)` |
| RG-03 | High | `evaluation.service.js` → `resolveBaselineDeployment()` | Rejects self-referencing baseline (`baseline._id === deployment._id`). | `Resolved (Verified)` |
| RG-04 | Medium | `swagger.js`, `PROJECT_MEMORY.md` | Explicitly documented that `regressionThresholds` emit advisory warnings while policy conditions gate decisions. | `Resolved (Documented)` |
| RG-05 | High | `metric.validator.js`, `metric.routes.js`, `metric.controller.js` | Added bounded positive integer Zod validation for `windowMinutes` (1–1440) and `minSampleCount` (1–10000). | `Resolved (Verified)` |
| RG-06 | Medium | `ReleasePolicy.js`, `policy.controller.js` | Enforced max one active policy per `(ownerId, projectId, environment)` scope via check + partial unique index. | `Resolved (Verified)` |
| RG-07 | Medium | `ReleasePolicy.js`, `policy.controller.js` | Included `description` and `active` status in prior-version `history[]` snapshots. | `Resolved (Verified)` |
| RG-08 | Medium | `policy.validator.js`, `policy.controller.js` | Atomic version-checked `findOneAndUpdate` with optional `expectedVersion` returning `409 Conflict` on race. | `Resolved (Verified)` |
| RG-09 | Medium | `Evaluation.js`, `project.controller.js` | Blocked query updates (`updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `findOneAndReplace`) and deletes (except internal `allowCascadeDelete: true`). | `Resolved (Verified)` |
| RG-10 | Medium | `metrics.service.js` | Replaced `Math.max(...arr)` spread with loop-based `computeMax(arr)` (verified with 150,000 samples). | `Resolved (Verified)` |
| RG-11 | Medium | `swagger.js`, `PROJECT_MEMORY.md` | Clearly documented sample-level percentile semantics when rows are interval summaries. | `Resolved (Documented)` |
| RG-12 | Low | `swagger.js`, `PROJECT_MEMORY.md` | Clarified `releaseSuccessRate` is a lifetime latest-decision ratio with no fixed time window. | `Resolved (Documented)` |

- **Latest Test Run (`npm --prefix server test`):** **`8 passed (8)` files, `49 passed (49)` tests** in `32.91s` (`code0-session2.test.js`: 6/6, `phase6.test.js`: 2/2).

---

## Remediation Log — C0-001 through C0-007 (2026-12-26)

### C0-001: Baseline validation (High) — `Resolved (Verified)`
- **Root cause:** `deployment.controller.js` checked baseline ownership and `projectId`, allowing cross-service or cross-environment baselines.
- **Implementation:** Extracted reusable `validateBaselineDeployment()` helper checking existence, owner, non-self-reference, `projectId`, `serviceName`, and `environment`; applied in both `createDeployment` and `updateDeployment`.
- **Verification:** Passed in [code0-remediation.test.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/tests/api/code0-remediation.test.js) (mismatched service/env rejected with `400` on create and update).

### C0-002: Deployment uniqueness (High) — `Resolved (Verified)`
- **Root cause:** Duplicate check ran as a query-then-insert without a backing unique index in MongoDB, leaving a race window under concurrent requests.
- **Implementation:** Added unique compound index `unique_deployment_version_redeployment` on `{ projectId, serviceName, environment, version, redeploymentNumber }` in [Deployment.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/models/Deployment.js) and caught `err.code === 11000` in `createDeployment` to return `409 Conflict`.
- **Verification:** Verified live index metadata via `Deployment.collection.indexes()` (`unique: true`) and concurrent `Promise.all` creates produced `[201, 409]` with exactly 1 persisted document.

### C0-003: Metric batch persistence (Medium) — `Resolved (Verified)`
- **Root cause:** Standalone MongoDB does not support multi-document ACID transactions without a replica set; comments implied `insertMany(..., { ordered: true })` was atomic.
- **Implementation:** Updated [metric.controller.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/controllers/metric.controller.js) to pre-assign `_id`s and perform compensating rollback (`Metric.deleteMany`) if a concurrent `11000` duplicate-key error occurs during `insertMany`, returning `409 Conflict` with accurate `rolledBackCount` and explicit `persistenceGuarantee: 'compensating_rollback'` metadata. Pre-write validation remains strictly 0-write on failure.
- **Verification:** Concurrent duplicate `Promise.all` submissions returned `[201, 409]` and left exactly `2` documents in MongoDB.

### C0-004: Registration security (High) — `Resolved (Verified)`
- **Root cause:** `registerSchema` permitted `role: 'reviewer'`, which carries override privileges in `Approval.js`.
- **Implementation:** Restricted `registerSchema` in [auth.validator.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/validators/auth.validator.js) to `z.enum(['developer']).optional().default('developer')` and hardcoded `role: 'developer'` in `auth.controller.js` as defense-in-depth. Elevated roles (`reviewer`, `admin`) are reserved for trusted admin/seed paths.
- **Verification:** Requests attempting `role: 'reviewer'` or `role: 'admin'` returned `400`; default signup assigned `developer`.

### C0-005: Authentication rate limiting (Medium) — `Resolved (Verified)`
- **Root cause:** No request throttling on `/api/auth/login` or `/api/auth/register`.
- **Implementation:** Installed `express-rate-limit`, created [rateLimiter.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/middleware/rateLimiter.js) (`createAuthRateLimiter`, default `15 req / 15 min` in production, `100 req / 15 min` in development, configurable via `AUTH_RATE_LIMIT_WINDOW_MS` and `AUTH_RATE_LIMIT_MAX`), returning normalized `429` JSON. Mounted on `/register` and `/login` in [auth.routes.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/routes/auth.routes.js).
- **Verification:** Exceeding max limit returned `429` with `error.code === 'TOO_MANY_REQUESTS'`. *(Updated to named import `{ rateLimit }` after test run noted default-export deprecation warning.)*

### C0-006: Production configuration (Medium) — `Resolved (Verified)`
- **Root cause:** `env.js` defaulted `MONGODB_URI` to `mongodb://127.0.0.1:27017/releasegate` in all non-test environments including production.
- **Implementation:** Extracted pure `buildEnvConfig(rawEnv)` in [env.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/config/env.js); production leaves `mongoUri` empty when unset and `validateRequiredEnv` fails startup immediately. Dev/test defaults preserved.
- **Verification:** Passed unit assertions for missing production `MONGODB_URI` (throws), valid production `MONGODB_URI` (passes), and development default.

### C0-007: Project deletion & service retention (Medium) — `Resolved (Verified)`
- **Root cause:** `deleteProject` executed child deletions and parent deletion concurrently via `Promise.all`; `deleteService` did not document historical data retention.
- **Implementation:** Updated [project.controller.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/controllers/project.controller.js) to delete children sequentially in dependency order (`Metric` → `Approval` → `Evaluation` → `Deployment` → `Service` → `ReleasePolicy`) before `project.deleteOne()`. Updated [service.controller.js](file:///c:/Users/arjun/OneDrive/Desktop/SW/server/src/controllers/service.controller.js) to explicitly document and return that deleting a service retains historical deployments/metrics/evaluations for auditability.
- **Verification:** Passed in `code0-remediation.test.js` — service delete retained deployment & metric; project delete removed all child records and parent project (0 orphans).

---

## Latest Test Run (`npm --prefix server test`)
- **Command exited with code `0`**
- **Test Files:** `5 passed (5)`
- **Tests:** **`36 passed (36)`** in `31.23s`
  - `tests/api/phase3.test.js` — `10 passed`
  - `tests/api/phase4.test.js` — `6 passed`
  - `tests/api/code0-remediation.test.js` — `7 passed`
  - `tests/unit/baseline.service.test.js` — `6 passed`
  - `tests/unit/metrics.service.test.js` — `7 passed`
