export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ReleaseGate API',
    version: '1.0.0',
    description:
      'Evidence-Based Software Release Verification Platform — REST API for projects, services, deployments, metrics ingestion, aggregation, release policies, immutable evaluations, approvals, and dashboard summaries.',
  },
  servers: [{ url: 'http://localhost:5000', description: 'Local Development Server' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  tags: [
    { name: 'Health' },
    { name: 'Auth' },
    { name: 'Projects' },
    { name: 'Services' },
    { name: 'Deployments' },
    { name: 'Metrics' },
    { name: 'Policies' },
    { name: 'Evaluations' },
    { name: 'Approvals' },
    { name: 'Dashboard' },
  ],
  paths: {
    '/api/health': {
      get: { tags: ['Health'], security: [], summary: 'API and MongoDB health status', responses: { 200: { description: 'Healthy' } } },
    },
    '/api/auth/register': {
      post: { tags: ['Auth'], security: [], summary: 'Register a new developer account', responses: { 201: { description: 'Registered' }, 409: { description: 'Duplicate email' } } },
    },
    '/api/auth/login': {
      post: { tags: ['Auth'], security: [], summary: 'Login and obtain JWT token', responses: { 200: { description: 'Authenticated' }, 401: { description: 'Invalid credentials' } } },
    },
    '/api/auth/me': {
      get: { tags: ['Auth'], summary: 'Get authenticated user profile', responses: { 200: { description: 'Current user' } } },
    },
    '/api/projects': {
      get: { tags: ['Projects'], summary: 'List owned projects', responses: { 200: { description: 'Project list' } } },
      post: { tags: ['Projects'], summary: 'Create a project', responses: { 201: { description: 'Created' } } },
    },
    '/api/projects/{id}': {
      get: { tags: ['Projects'], summary: 'Get project details and services', responses: { 200: { description: 'Project details' } } },
      put: { tags: ['Projects'], summary: 'Update a project', responses: { 200: { description: 'Updated' } } },
      delete: { tags: ['Projects'], summary: 'Delete project (sequential child-first cascade)', responses: { 200: { description: 'Deleted' } } },
    },
    '/api/projects/{projectId}/services': {
      get: { tags: ['Services'], summary: 'List services in project', responses: { 200: { description: 'Service list' } } },
      post: { tags: ['Services'], summary: 'Register a service under project', responses: { 201: { description: 'Created' } } },
    },
    '/api/deployments': {
      get: { tags: ['Deployments'], summary: 'List deployments with filters', responses: { 200: { description: 'Deployments' } } },
      post: { tags: ['Deployments'], summary: 'Register deployment', responses: { 201: { description: 'Created' }, 409: { description: 'Duplicate redeployment' } } },
    },
    '/api/metrics/ingest': {
      post: { tags: ['Metrics'], summary: 'Batch ingest metric samples via JSON', responses: { 201: { description: 'Ingested' } } },
    },
    '/api/metrics/upload': {
      post: { tags: ['Metrics'], summary: 'Upload CSV or JSON metric file (max 2 MB)', responses: { 201: { description: 'Ingested' } } },
    },
    '/api/metrics/{deploymentId}': {
      get: { tags: ['Metrics'], summary: 'List timestamped metric samples', responses: { 200: { description: 'Samples' } } },
    },
    '/api/metrics/{deploymentId}/aggregate': {
      get: {
        tags: ['Metrics'],
        summary: 'Aggregate metrics over observation window (bounded positive windowMinutes & minSampleCount)',
        description:
          'Computes linear-interpolated P50/P95/P99 over the ingested latencyMs sample values. Note: if rows represent interval summaries rather than individual requests, percentiles describe sample-level summaries, not request-level latency histograms (RG-11).',
        responses: { 200: { description: 'Aggregated metrics' }, 400: { description: 'Invalid query parameters' } },
      },
    },
    '/api/policies': {
      get: { tags: ['Policies'], summary: 'List release policies', responses: { 200: { description: 'Policies' } } },
      post: {
        tags: ['Policies'],
        summary: 'Create release policy (max one active policy per owner/project/environment scope)',
        description:
          'Condition thresholds gate PROMOTE/HOLD/REJECT. regressionThresholds are currently advisory warnings surfaced alongside decisions (RG-04).',
        responses: { 201: { description: 'Created' }, 409: { description: 'Active policy already exists for scope' } },
      },
    },
    '/api/policies/{id}': {
      get: { tags: ['Policies'], summary: 'Get policy by ID (includes full version history snapshots)', responses: { 200: { description: 'Policy' } } },
      put: {
        tags: ['Policies'],
        summary: 'Update policy atomically with optimistic concurrency (optional expectedVersion)',
        responses: { 200: { description: 'Updated' }, 409: { description: 'Version conflict or active scope conflict' } },
      },
      delete: { tags: ['Policies'], summary: 'Delete policy', responses: { 200: { description: 'Deleted' } } },
    },
    '/api/evaluations/{deploymentId}/run': {
      post: {
        tags: ['Evaluations'],
        summary: 'Run deterministic release evaluation and save immutable snapshot',
        description:
          'Explicit policyId must match deployment environment and project (or be global). Self-baseline is rejected. Percentage regression checks are advisory warnings; absolute policy conditions drive REJECT/HOLD (RG-04).',
        responses: { 201: { description: 'Evaluation created' }, 400: { description: 'Scope or self-baseline validation error' } },
      },
    },
    '/api/evaluations': {
      get: { tags: ['Evaluations'], summary: 'List evaluation history', responses: { 200: { description: 'Evaluations' } } },
    },
    '/api/evaluations/{id}': {
      get: { tags: ['Evaluations'], summary: 'Get evaluation evidence snapshot', responses: { 200: { description: 'Evaluation' } } },
    },
    '/api/approvals': {
      get: { tags: ['Approvals'], summary: 'List approval & override audit history', responses: { 200: { description: 'Approvals' } } },
      post: {
        tags: ['Approvals'],
        summary: 'Record approval, rejection, or authorized override (reviewer/admin only)',
        description:
          'Developers cannot self-approve or reject releases. Only reviewer/admin roles may submit approvals or overrides (RG-02). Overrides require overrideJustification >= 10 chars.',
        responses: { 201: { description: 'Recorded' }, 403: { description: 'Reviewer or admin role required' } },
      },
    },
    '/api/dashboard/summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'Aggregated dashboard KPIs and trends from MongoDB',
        description:
          'Note: releaseSuccessRate represents the lifetime ratio of promoted deployments over the latest decision per evaluated deployment (no fixed time window; does not represent measured post-release SLA outcomes) (RG-12).',
        responses: { 200: { description: 'Summary' } },
      },
    },
  },
};
