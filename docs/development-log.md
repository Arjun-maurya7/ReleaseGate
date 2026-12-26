# ReleaseGate Development Log

Chronological milestone log for ReleaseGate (Frigga Cloud Labs Software Developer Intern assessment).

- **2026-12-25 — Phase 1:** Inspected empty workspace, confirmed Node `v24.11.0` & MongoDB `8.3.7`, designed monorepo architecture, 8-collection schema, deterministic algorithms, and 10-phase plan.
- **2026-12-25 — Phase 2:** Scaffolded ESM Express 5 backend, MongoDB config, centralized error handling, health route, and all 8 Mongoose models with indexes.
- **2026-12-25 — Phase 3:** Implemented JWT auth, bcrypt hashing, Zod validation, projects, services, and deployments APIs (`10/10` tests passing).
- **2026-12-25 — Phase 4:** Implemented REST, CSV, and JSON metric ingestion with Multer memory storage, content validation, and duplicate detection; fixed `OverwriteModelError` across Vitest suites (`16/16` passing).
- **2026-12-25 — Phase 5:** Implemented pure `metrics.service.js`, `baseline.service.js`, and `metricsConfig.js` with linear-interpolated percentiles, equivalent windows, and zero-baseline handling (`29/29` passing). Pushed to GitHub (`f0ff1ea`).
- **2026-12-26 — Knowledge Workflow:** Created `docs/PROJECT_MEMORY.md` and `docs/CODE0_FINDINGS.md`.
- **2026-12-26 — Code0 Review Session 1 Remediation (`C0-001`–`C0-007`):** Enforced baseline service/env match, added unique deployment compound index, added compensating rollback on concurrent metric duplicates, locked signup to `developer`, added auth rate limiter, production fail-fast `MONGODB_URI`, sequential child-first project delete (`36/36` passing).
- **2026-12-26 — Phase 6:** Implemented pure `regression`, `policy`, `decision` services, `evaluation.service.js`, policies/evaluations/approvals/dashboard/aggregate APIs, and Swagger OpenAPI docs (`43/43` passing).
- **2026-12-26 — Code0 Review Session 2 Remediation (`RG-01`–`RG-12`):** Enforced explicit policy scope, reviewer separation, self-baseline guard, bounded aggregate query Zod validation, partial unique active policy index, complete history snapshots, atomic optimistic concurrency (`409`), query-level Evaluation immutability, loop-based `computeMax`, and Swagger docs (`49/49` passing).
- **2026-12-26 — Phases 7–8:** Built React + Vite + Tailwind + Recharts dark-mode SaaS frontend (13 pages) connected to real backend APIs; fixed `getErrorMessage()` fallback ordering (`4/4` frontend tests, production build passing, `49/49` backend tests).
- **2026-12-26 — Code0 Session 3 Fixes + Phases 9–10:** Fixed `RG-F02`, `RG-F05` UI, `RG-F06`, `RG-F07`, `RG-F08`, `RG-F10`; added idempotent `ShopEase` seed script (`server/src/scripts/seed.js`) and `sample-data/` CSV/JSON files; completed README & docs.
