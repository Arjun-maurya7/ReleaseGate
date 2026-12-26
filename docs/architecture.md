# ReleaseGate Architecture

## System Overview

ReleaseGate is a monorepo MERN application designed around a strict separation between HTTP transport, pure deterministic evaluation logic, and MongoDB persistence.

```text
┌───────────────────────────┐
│   client/ (React + Vite)  │
│   Tailwind · Recharts     │
│   Axios + JWT Interceptor │
└────────────┬──────────────┘
             │  REST / JSON (http://localhost:5000/api)
             ▼
┌───────────────────────────┐
│   server/ (Express 5)     │
│   Helmet · CORS · Morgan  │
│   Rate Limit · Auth · Zod │
├───────────────────────────┤
│   Controllers (thin)      │
├───────────────────────────┤
│   Orchestration Service   │
│   evaluation.service.js   │
├───────────────────────────┤
│   Pure Domain Services    │  (Zero Express / Mongoose imports)
│   - metricsConfig.js      │
│   - metrics.service.js    │
│   - baseline.service.js   │
│   - regression.service.js │
│   - policy.service.js     │
│   - decision.service.js   │
└────────────┬──────────────┘
             │  Mongoose 8 ODM
             ▼
┌───────────────────────────┐
│   MongoDB (8 Collections) │
└───────────────────────────┘
```

## Evaluation Workflow

1. Resolve target deployment and verify caller ownership.
2. Resolve release policy (explicit `policyId` verified for matching environment + project/global scope, or active scoped policy).
3. Resolve baseline deployment (verified for matching owner, project, service, environment, and non-self-reference).
4. Fetch timestamped `Metric` samples for **equivalent observation windows** `[deployedAt, deployedAt + windowMinutes]`.
5. Aggregate current and baseline metrics (`avg`, `P50`, `P95`, `P99`, weighted error rate, CPU/memory avg & max via loop-based reduction, avg throughput).
6. Compute baseline deltas (absolute diff + percentage change; zero-baseline defers safely to absolute policy checks).
7. Detect direction-aware regressions (surfaced as advisory warnings).
8. Evaluate policy conditions using a strict operator switch (never `eval()`).
9. Compute deterministic decision (`PROMOTE` / `HOLD` / `REJECT`).
10. Persist immutable `Evaluation` document containing embedded `policySnapshot` and `metricsSnapshot`.

## Database Relationships

- `User` 1─N `Project` 1─N `Service`
- `Project` 1─N `Deployment` (self-referencing optional `baselineDeploymentId`)
- `Deployment` 1─N `Metric` (unique `{ deploymentId, serviceName, timestamp, endpoint }`)
- `Project` / `User` 1─N `ReleasePolicy` (partial unique active index per `{ ownerId, projectId, environment }`)
- `Deployment` 1─N `Evaluation` (immutable via document-save AND query pre-hooks)
- `Evaluation` 1─N `Approval` (immutable audit entries, reviewer/admin RBAC)
