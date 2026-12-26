# ReleaseGate API Reference

Interactive Swagger UI is served at `http://localhost:5000/api/docs` (raw spec: `/api/docs/openapi.json`).

All responses use a consistent envelope:
- **Success:** `{ "success": true, "data": ..., "pagination": ... }`
- **Error:** `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

## Endpoints

| Group | Method | Path | Auth | Description |
| :--- | :---: | :--- | :---: | :--- |
| Health | `GET` | `/api/health` | Public | Server & MongoDB health status |
| Auth | `POST` | `/api/auth/register` | Public (rate-limited) | Register `developer` account |
| Auth | `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate and receive JWT |
| Auth | `GET` | `/api/auth/me` | Bearer | Current user profile |
| Projects | `GET` / `POST` | `/api/projects` | Bearer | List / create owned projects |
| Projects | `GET` / `PUT` / `DELETE` | `/api/projects/:id` | Bearer + owner | Detail / update / sequential child-first delete |
| Services | `GET` / `POST` | `/api/projects/:projectId/services` | Bearer + owner | List / create project services |
| Services | `GET` / `PUT` / `DELETE` | `/api/services/:id` | Bearer + owner | Manage service (delete retains history) |
| Deployments | `GET` / `POST` | `/api/deployments` | Bearer + owner | List / register deployment (unique per redeployment #) |
| Deployments | `GET` / `PUT` | `/api/deployments/:id` | Bearer + owner | Detail / update baseline, status, notes |
| Metrics | `POST` | `/api/metrics/ingest` | Bearer + owner | Batch JSON metric ingestion (max 1,000 samples) |
| Metrics | `POST` | `/api/metrics/upload` | Bearer + owner | CSV/JSON file upload (memory only, max 2 MB) |
| Metrics | `GET` | `/api/metrics/:deploymentId` | Bearer + owner | Paginated raw samples (`from`, `to`, `serviceName`) |
| Metrics | `GET` | `/api/metrics/:deploymentId/aggregate` | Bearer + owner | Aggregated metrics (bounded `windowMinutes`, `minSampleCount`) |
| Policies | `GET` / `POST` | `/api/policies` | Bearer + owner | List / create release policy (1 active per scope) |
| Policies | `GET` / `PUT` / `DELETE` | `/api/policies/:id` | Bearer + owner | Manage policy (atomic `expectedVersion` → `409`) |
| Evaluations | `POST` | `/api/evaluations/:deploymentId/run` | Bearer + owner | Execute evaluation & save immutable snapshot |
| Evaluations | `GET` | `/api/evaluations` | Bearer + owner | List evaluation history |
| Evaluations | `GET` | `/api/evaluations/:id` | Bearer + owner | Full evaluation evidence snapshot |
| Approvals | `GET` | `/api/approvals` | Bearer | Owner or reviewer/admin audit list |
| Approvals | `POST` | `/api/approvals` | Bearer + `reviewer`/`admin` | Record disposition / justified override |
| Dashboard | `GET` | `/api/dashboard/summary` | Bearer + owner | Lifetime KPIs, recent lists, trend series |
