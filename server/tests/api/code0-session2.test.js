import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Evaluation, ReleasePolicy, User } from '../../src/models/index.js';
import { aggregateMetrics } from '../../src/services/metrics.service.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../helpers/testDb.js';

const createUser = async (email, name = 'Test User', role = 'developer') => {
  const reg = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'Password123!',
  });
  const userId = reg.body.data.user._id;
  if (role !== 'developer') {
    await User.findByIdAndUpdate(userId, { role });
  }
  return { token: reg.body.data.token, userId };
};

const createSamples = (startIso, count, overrides = {}) => {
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

describe('Code0 Review Session 2 Remediation (RG-01 through RG-10)', () => {
  beforeAll(async () => {
    await connectTestDb();
    await ReleasePolicy.syncIndexes();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it('RG-01 & RG-03: rejects mismatched explicit policy scope and self-baseline evaluations', async () => {
    const { token } = await createUser('owner-rg@shopease.dev', 'Owner Dev');

    const projA = (
      await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'ProjectA', environments: ['staging', 'production'] })
    ).body.data;
    const projB = (
      await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'ProjectB', environments: ['production'] })
    ).body.data;

    const svcA = (
      await request(app)
        .post(`/api/projects/${projA._id}/services`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'api' })
    ).body.data;

    const depProdA = (
      await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${token}`)
        .send({
          projectId: projA._id,
          serviceId: svcA._id,
          version: '1.0.0',
          commitHash: 'aaa1111',
          environment: 'production',
        })
    ).body.data;

    const baseCond = [
      { metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' },
    ];

    const wrongEnvPolicy = (
      await request(app)
        .post('/api/policies')
        .set('Authorization', `Bearer ${token}`)
        .send({ projectId: projA._id, name: 'Staging Pol', environment: 'staging', conditions: baseCond })
    ).body.data;

    const wrongProjPolicy = (
      await request(app)
        .post('/api/policies')
        .set('Authorization', `Bearer ${token}`)
        .send({ projectId: projB._id, name: 'ProjB Pol', environment: 'production', conditions: baseCond })
    ).body.data;

    const globalPolicy = (
      await request(app)
        .post('/api/policies')
        .set('Authorization', `Bearer ${token}`)
        .send({ projectId: null, name: 'Global Prod', environment: 'production', conditions: baseCond })
    ).body.data;

    // RG-01: Wrong environment -> 400
    const badEnvEval = await request(app)
      .post(`/api/evaluations/${depProdA._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({ policyId: wrongEnvPolicy._id });
    expect(badEnvEval.status).toBe(400);
    expect(badEnvEval.body.error.message).toMatch(/environment/i);

    // RG-01: Wrong project -> 400
    const badProjEval = await request(app)
      .post(`/api/evaluations/${depProdA._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({ policyId: wrongProjPolicy._id });
    expect(badProjEval.status).toBe(400);
    expect(badProjEval.body.error.message).toMatch(/project/i);

    // RG-03: Self-baseline -> 400
    const selfBaseEval = await request(app)
      .post(`/api/evaluations/${depProdA._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({ policyId: globalPolicy._id, baselineDeploymentId: depProdA._id });
    expect(selfBaseEval.status).toBe(400);
    expect(selfBaseEval.body.error.message).toMatch(/itself/i);

    // Global matching policy succeeds (HOLD due to no baseline)
    const validGlobalEval = await request(app)
      .post(`/api/evaluations/${depProdA._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({ policyId: globalPolicy._id });
    expect(validGlobalEval.status).toBe(201);
    expect(validGlobalEval.body.data.decision).toBe('HOLD');
  });

  it('RG-02: prevents developer self-approval while allowing separate reviewer role to approve', async () => {
    const dev = await createUser('dev-rg02@shopease.dev', 'Dev Owner', 'developer');
    const reviewer = await createUser('rev-rg02@shopease.dev', 'Release Reviewer', 'reviewer');

    const proj = (
      await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${dev.token}`)
        .send({ name: 'ShopEase', environments: ['production'] })
    ).body.data;
    const svc = (
      await request(app)
        .post(`/api/projects/${proj._id}/services`)
        .set('Authorization', `Bearer ${dev.token}`)
        .send({ name: 'checkout' })
    ).body.data;

    await request(app)
      .post('/api/policies')
      .set('Authorization', `Bearer ${dev.token}`)
      .send({
        projectId: proj._id,
        name: 'Prod Policy',
        environment: 'production',
        minSampleCount: 2,
        conditions: [{ metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' }],
      });

    const t0 = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const t1 = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const d0 = (
      await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${dev.token}`)
        .send({ projectId: proj._id, serviceId: svc._id, version: '1.0.0', commitHash: 'aaa1111', environment: 'production', deployedAt: t0 })
    ).body.data;
    const d1 = (
      await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${dev.token}`)
        .send({ projectId: proj._id, serviceId: svc._id, version: '1.1.0', commitHash: 'bbb2222', environment: 'production', deployedAt: t1, baselineDeploymentId: d0._id })
    ).body.data;

    await request(app).post('/api/metrics/ingest').set('Authorization', `Bearer ${dev.token}`).send({ deploymentId: d0._id, samples: createSamples(t0, 2) });
    await request(app).post('/api/metrics/ingest').set('Authorization', `Bearer ${dev.token}`).send({ deploymentId: d1._id, samples: createSamples(t1, 2) });

    const ev = (
      await request(app)
        .post(`/api/evaluations/${d1._id}/run`)
        .set('Authorization', `Bearer ${dev.token}`)
        .send({})
    ).body.data;
    expect(ev.decision).toBe('PROMOTE');

    // Developer owner cannot self-approve -> 403
    const selfApprove = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${dev.token}`)
      .send({ evaluationId: ev._id, action: 'approved', comment: 'Self approving my release' });
    expect(selfApprove.status).toBe(403);

    // Separate reviewer can list & inspect the evaluation before approving -> 200
    const reviewerList = await request(app)
      .get('/api/evaluations')
      .set('Authorization', `Bearer ${reviewer.token}`);
    expect(reviewerList.status).toBe(200);
    expect(reviewerList.body.data.some((e) => e._id === ev._id)).toBe(true);

    const reviewerGet = await request(app)
      .get(`/api/evaluations/${ev._id}`)
      .set('Authorization', `Bearer ${reviewer.token}`);
    expect(reviewerGet.status).toBe(200);

    // Separate reviewer can approve -> 201
    const reviewerApprove = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ evaluationId: ev._id, action: 'approved', comment: 'Evidence verified, approved' });
    expect(reviewerApprove.status).toBe(201);
    expect(reviewerApprove.body.data.reviewerRole).toBe('reviewer');
  });

  it('RG-05: rejects invalid windowMinutes and minSampleCount on /aggregate', async () => {
    const { token } = await createUser('agg-rg05@shopease.dev');
    const proj = (
      await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'AggProj', environments: ['production'] })
    ).body.data;
    const svc = (
      await request(app).post(`/api/projects/${proj._id}/services`).set('Authorization', `Bearer ${token}`).send({ name: 'api' })
    ).body.data;
    const dep = (
      await request(app).post('/api/deployments').set('Authorization', `Bearer ${token}`).send({ projectId: proj._id, serviceId: svc._id, version: '1.0.0', commitHash: 'aaa1111', environment: 'production' })
    ).body.data;

    for (const qs of ['windowMinutes=-1', 'windowMinutes=0', 'windowMinutes=9999', 'windowMinutes=abc', 'minSampleCount=-5', 'minSampleCount=0']) {
      const res = await request(app)
        .get(`/api/metrics/${dep._id}/aggregate?${qs}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(400);
    }
  });

  it('RG-06, RG-07, RG-08: enforces one active policy per scope, complete history snapshot, and optimistic concurrency', async () => {
    const { token } = await createUser('pol-rg@shopease.dev');
    const proj = (
      await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'PolProj', environments: ['production'] })
    ).body.data;

    const basePayload = {
      projectId: proj._id,
      name: 'Prod Policy 1',
      description: 'Initial description',
      environment: 'production',
      conditions: [{ metric: 'errorRate', operator: 'lessThan', threshold: 2, severity: 'critical' }],
    };

    const p1 = await request(app).post('/api/policies').set('Authorization', `Bearer ${token}`).send(basePayload);
    expect(p1.status).toBe(201);

    // RG-06: Second active policy in same scope rejected -> 409
    const p2 = await request(app)
      .post('/api/policies')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...basePayload, name: 'Prod Policy 2' });
    expect(p2.status).toBe(409);

    // RG-08: Concurrent updates with same expectedVersion -> one 200, one 409
    const [u1, u2] = await Promise.all([
      request(app)
        .put(`/api/policies/${p1.body.data._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ expectedVersion: 1, description: 'Edit A', active: false }),
      request(app)
        .put(`/api/policies/${p1.body.data._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ expectedVersion: 1, description: 'Edit B' }),
    ]);
    expect([u1.status, u2.status].sort((a, b) => a - b)).toEqual([200, 409]);

    // RG-07: History preserves prior description and active status
    const fetched = await request(app)
      .get(`/api/policies/${p1.body.data._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(fetched.body.data.version).toBe(2);
    expect(fetched.body.data.history).toHaveLength(1);
    expect(fetched.body.data.history[0].description).toBe('Initial description');
    expect(fetched.body.data.history[0].active).toBe(true);
  });

  it('RG-09: blocks Evaluation mutation and deletion via both document save and query ops', async () => {
    const { token } = await createUser('imm-rg09@shopease.dev');
    const proj = (
      await request(app).post('/api/projects').set('Authorization', `Bearer ${token}`).send({ name: 'ImmProj', environments: ['production'] })
    ).body.data;
    const svc = (
      await request(app).post(`/api/projects/${proj._id}/services`).set('Authorization', `Bearer ${token}`).send({ name: 'api' })
    ).body.data;
    const dep = (
      await request(app).post('/api/deployments').set('Authorization', `Bearer ${token}`).send({ projectId: proj._id, serviceId: svc._id, version: '1.0.0', commitHash: 'aaa1111', environment: 'production' })
    ).body.data;

    const evRes = await request(app).post(`/api/evaluations/${dep._id}/run`).set('Authorization', `Bearer ${token}`).send({});
    const evId = evRes.body.data._id;

    const doc = await Evaluation.findById(evId);
    doc.decision = 'PROMOTE';
    await expect(doc.save()).rejects.toThrow(/immutable/i);
    await expect(Evaluation.findByIdAndUpdate(evId, { decision: 'PROMOTE' })).rejects.toThrow(/immutable/i);
    await expect(Evaluation.updateOne({ _id: evId }, { decision: 'PROMOTE' })).rejects.toThrow(/immutable/i);
    await expect(Evaluation.updateMany({ _id: evId }, { decision: 'PROMOTE' })).rejects.toThrow(/immutable/i);
    await expect(Evaluation.deleteOne({ _id: evId })).rejects.toThrow(/immutable/i);
    await expect(Evaluation.findOneAndDelete({ _id: evId })).rejects.toThrow(/immutable/i);
  });

  it('RG-10: aggregates 150,000 samples without call-stack overflow from Math.max spread', () => {
    const start = new Date('2026-12-20T10:00:00.000Z').getTime();
    const samples = Array.from({ length: 150000 }, (_, i) => ({
      timestamp: new Date(start + (i % 600) * 1000).toISOString(),
      latencyMs: 100 + (i % 50),
      errorRate: 0.5,
      cpuUsage: i === 149999 ? 97 : 35,
      memoryUsage: i === 123456 ? 94 : 42,
      throughput: 200,
    }));

    const result = aggregateMetrics(samples, {
      anchorTime: '2026-12-20T10:00:00.000Z',
      durationMinutes: 15,
      minSampleCount: 10,
    });
    expect(result.status).toBe('ok');
    expect(result.sampleCount).toBe(150000);
    expect(result.metrics.maxCpuUsage).toBe(97);
    expect(result.metrics.maxMemoryUsage).toBe(94);
  });
});
