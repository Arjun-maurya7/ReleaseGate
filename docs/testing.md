# ReleaseGate Testing Strategy & Results

## Strategy

- **Unit Tests (Pure Logic):** Exercise `metrics.service.js`, `baseline.service.js`, `regression.service.js`, `policy.service.js`, and `decision.service.js` with manually verifiable datasets and zero database dependencies.
- **API & Integration Tests:** Vitest + Supertest against an isolated MongoDB database (`releasegate_test`). Covers authentication, RBAC, ownership isolation, uploads, concurrency races, MongoDB indexes, immutability hooks, and the end-to-end `ShopEase` workflow.
- **Frontend Tests:** Vitest + Testing Library (`jsdom`) testing decision badges, zero-baseline formatting, HTTP error mapping, login form rendering, and stale `401` interceptor handling (`RG-F02`).

## Commands

```bash
npm --prefix server test      # Backend unit + API + integration tests
npm --prefix client test      # Frontend tests
npm --prefix client run build # Production Vite build
```

## Test Suites

| Suite | Focus |
| :--- | :--- |
| `server/tests/unit/metrics.service.test.js` | Linear interpolation P50/P95/P99, weighted error rate, window filtering, empty/single/invalid samples |
| `server/tests/unit/baseline.service.test.js` | Delta math, zero-baseline safety, throughput direction, unequal windows, missing/NaN values |
| `server/tests/unit/phase6-engines.test.js` | Regression detection, policy operator switch, `PROMOTE` / `HOLD` / `REJECT` precedence |
| `server/tests/api/phase3.test.js` | Health, auth, JWT expiry, RBAC middleware, projects/services CRUD, deployments & redeployments |
| `server/tests/api/phase4.test.js` | REST/CSV/JSON ingestion, all-or-nothing validation, duplicate rejection, 413/415 upload guards |
| `server/tests/api/code0-remediation.test.js` | `C0-001`–`C0-007` fixes, live MongoDB unique index, concurrent duplicate races |
| `server/tests/api/phase6.test.js` | Complete `ShopEase` E2E workflow (`PROMOTE`, `REJECT`, `HOLD`, snapshots, overrides, dashboard, OpenAPI) |
| `server/tests/api/code0-session2.test.js` | `RG-01`–`RG-10` regressions (policy scope, reviewer separation, self-baseline, concurrent policy updates, Evaluation immutability, 150k-sample max) |
| `client/src/test/app.test.jsx` | Badges, formatters, HTTP error mapping, LoginPage, stale `401` guard (`RG-F02`) |

*Latest actual test execution results are updated directly in [PROJECT_MEMORY.md](PROJECT_MEMORY.md) after running the suites.*
