import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { User } from '../../src/models/index.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../helpers/testDb.js';

const buildSamples = (startIso, count, overrides = {}) => {
  const start = new Date(startIso).getTime();
  return Array.from({ length: count }, (_, i) => ({
    timestamp: new Date(start + i * 60 * 1000).toISOString(),
    latencyMs: 120,
    errorRate: 0.5,
    cpuUsage: 35,
    memoryUsage: 42,
    throughput: 220,
    requestCount: 1000,
    ...overrides,
  }));
};

describe('Phase 6 End-to-End API Suite (ShopEase workflow)', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it('exposes OpenAPI spec at /api/docs/openapi.json', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/api/evaluations/{deploymentId}/run']).toBeTruthy();
  });

  it('runs the complete ShopEase workflow: PROMOTE, REJECT, HOLD, policy versioning, approvals & dashboard summary', async () => {
    // Register developer (self-registration always grants developer)
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Arjun Maurya',
      email: 'arjun@shopease.dev',
      password: 'Password123!',
    });
    const token = reg.body.data.token;
    const userId = reg.body.data.user._id;

    // Create project & service
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'ShopEase', environments: ['production'] });
    const projectId = projRes.body.data._id;

    const svcRes = await request(app)
      .post(`/api/projects/${projectId}/services`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'payment-service' });
    const serviceId = svcRes.body.data._id;

    // Create production release policy
    const policyRes = await request(app)
      .post('/api/policies')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        name: 'Production Release Policy',
        environment: 'production',
        minSampleCount: 10,
        windowMinutes: 15,
        conditions: [
          { metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' },
          { metric: 'errorRate', operator: 'lessThan', threshold: 2, severity: 'critical' },
          { metric: 'memoryUsage', operator: 'lessThan', threshold: 85, severity: 'warning' },
        ],
      });
    expect(policyRes.status).toBe(201);
    const policyId = policyRes.body.data._id;

    const t0 = new Date(Date.now() - 120 * 60 * 1000).toISOString();
    const t1 = new Date(Date.now() - 90 * 60 * 1000).toISOString();
    const t2 = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const t3 = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    // v1.0.0 baseline
    const d1 = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId, serviceId, version: '1.0.0', commitHash: 'aaa1111',
        environment: 'production', deployedAt: t0,
      });
    await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ deploymentId: d1.body.data._id, samples: buildSamples(t0, 10) });

    // Check aggregate endpoint (closes C0-010)
    const aggRes = await request(app)
      .get(`/api/metrics/${d1.body.data._id}/aggregate?windowMinutes=15&minSampleCount=10`)
      .set('Authorization', `Bearer ${token}`);
    expect(aggRes.status).toBe(200);
    expect(aggRes.body.data.status).toBe('ok');
    expect(aggRes.body.data.metrics.avgLatency).toBe(120);

    // v1.1.0 healthy -> PROMOTE
    const d2 = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId, serviceId, version: '1.1.0', commitHash: 'bbb2222',
        environment: 'production', deployedAt: t1,
        baselineDeploymentId: d1.body.data._id,
      });
    await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId: d2.body.data._id,
        samples: buildSamples(t1, 10, { latencyMs: 118, errorRate: 0.4, cpuUsage: 34, memoryUsage: 40, throughput: 240 }),
      });
    const evalPromote = await request(app)
      .post(`/api/evaluations/${d2.body.data._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(evalPromote.status).toBe(201);
    expect(evalPromote.body.data.decision).toBe('PROMOTE');

    // v1.2.0 degraded -> REJECT
    const d3 = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId, serviceId, version: '1.2.0', commitHash: 'ccc3333',
        environment: 'production', deployedAt: t2,
        baselineDeploymentId: d1.body.data._id,
      });
    await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId: d3.body.data._id,
        samples: buildSamples(t2, 10, { latencyMs: 480, errorRate: 8.2, cpuUsage: 78, memoryUsage: 81, throughput: 120 }),
      });
    const evalReject = await request(app)
      .post(`/api/evaluations/${d3.body.data._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(evalReject.status).toBe(201);
    expect(evalReject.body.data.decision).toBe('REJECT');
    expect(evalReject.body.data.policyVersion).toBe(1);

    // v1.3.0 insufficient samples -> HOLD
    const d4 = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId, serviceId, version: '1.3.0', commitHash: 'ddd4444',
        environment: 'production', deployedAt: t3,
        baselineDeploymentId: d1.body.data._id,
      });
    await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId: d4.body.data._id,
        samples: buildSamples(t3, 3),
      });
    const evalHold = await request(app)
      .post(`/api/evaluations/${d4.body.data._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(evalHold.status).toBe(201);
    expect(evalHold.body.data.decision).toBe('HOLD');

    // Editing policy increments version & appends history; old evaluation snapshot stays immutable
    const updatedPolicy = await request(app)
      .put(`/api/policies/${policyId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Production Release Policy v2' });
    expect(updatedPolicy.status).toBe(200);
    expect(updatedPolicy.body.data.version).toBe(2);
    expect(updatedPolicy.body.data.history).toHaveLength(1);

    const refetchedReject = await request(app)
      .get(`/api/evaluations/${evalReject.body.data._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(refetchedReject.body.data.policySnapshot.version).toBe(1);
    expect(refetchedReject.body.data.policySnapshot.name).toBe('Production Release Policy');

    // Developer cannot normally approve or override a release (RG-02: 403)
    const devApprove = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        evaluationId: evalReject.body.data._id,
        action: 'approved',
        comment: 'Trying to approve a rejected release',
      });
    expect(devApprove.status).toBe(403);

    const devOverride = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        evaluationId: evalReject.body.data._id,
        action: 'override_approved',
        comment: 'Emergency patch',
        overrideJustification: 'Approved by incident commander during hotfix window',
      });
    expect(devOverride.status).toBe(403);

    // Promote user via trusted DB/admin path to reviewer
    await User.findByIdAndUpdate(userId, { role: 'reviewer' });

    // Even a reviewer cannot normally approve a REJECT evaluation without override (400)
    const badApprove = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        evaluationId: evalReject.body.data._id,
        action: 'approved',
        comment: 'Trying normal approve on rejected release',
      });
    expect(badApprove.status).toBe(400);

    // Reviewer override succeeds with justification (201)
    const reviewerOverride = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        evaluationId: evalReject.body.data._id,
        action: 'override_approved',
        comment: 'Emergency override recorded',
        overrideJustification: 'Incident INC-42 approved for temporary canary rollout',
      });
    expect(reviewerOverride.status).toBe(201);
    expect(reviewerOverride.body.data.isOverride).toBe(true);
    expect(reviewerOverride.body.data.auditLog).toHaveLength(1);

    // Dashboard summary reflects real MongoDB records
    const summaryRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalProjects).toBe(1);
    expect(summaryRes.body.data.totalDeployments).toBe(4);
    expect(summaryRes.body.data.promotedCount).toBe(1);
    expect(summaryRes.body.data.rejectedCount).toBe(1);
    expect(summaryRes.body.data.holdCount).toBe(1);
    expect(summaryRes.body.data.trendSeries).toHaveLength(3);
  });
});
