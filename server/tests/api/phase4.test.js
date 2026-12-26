import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Metric } from '../../src/models/index.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../helpers/testDb.js';

const setupUserProjectDeployment = async (email = 'metrics@shopease.dev') => {
  const userRes = await request(app).post('/api/auth/register').send({
    name: 'Metrics User',
    email,
    password: 'Password123!',
  });
  const token = userRes.body.data.token;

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

  const depRes = await request(app)
    .post('/api/deployments')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectId,
      serviceId,
      version: '1.0.0',
      commitHash: 'abc1234',
      environment: 'production',
    });

  return { token, projectId, serviceId, deploymentId: depRes.body.data._id };
};

describe('Phase 4 Metrics Ingestion API Suite', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it('ingests a valid batch via REST and retrieves with pagination & timestamp filters', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment();
    const baseTime = new Date(Date.now() - 20 * 60 * 1000);

    const samples = [0, 1, 2].map((i) => ({
      timestamp: new Date(baseTime.getTime() + i * 60 * 1000).toISOString(),
      serviceName: 'payment-service',
      latencyMs: 110 + i * 5,
      errorRate: 0.4,
      cpuUsage: 35,
      memoryUsage: 42,
      throughput: 250,
      requestCount: 1000,
    }));

    const ingestRes = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ deploymentId, samples });

    expect(ingestRes.status).toBe(201);
    expect(ingestRes.body.data.insertedCount).toBe(3);

    // Paginated retrieval
    const listRes = await request(app)
      .get(`/api/metrics/${deploymentId}?page=1&limit=2`)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.pagination.total).toBe(3);

    // Timestamp filter
    const fromIso = new Date(baseTime.getTime() + 60 * 1000).toISOString();
    const filteredRes = await request(app)
      .get(`/api/metrics/${deploymentId}?from=${encodeURIComponent(fromIso)}`)
      .set('Authorization', `Bearer ${token}`);
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data).toHaveLength(2);
  });

  it('uploads valid CSV and JSON metric files and persists them', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment();
    const t1 = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const t2 = new Date(Date.now() - 9 * 60 * 1000).toISOString();
    const t3 = new Date(Date.now() - 8 * 60 * 1000).toISOString();

    const csvContent = [
      'timestamp,latencyMs,errorRate,cpuUsage,memoryUsage,throughput,requestCount',
      `${t1},120,0.5,35,42,240,500`,
      `${t2},125,0.4,36,43,245,510`,
    ].join('\n');

    const csvRes = await request(app)
      .post('/api/metrics/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('deploymentId', deploymentId)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'metrics.csv',
        contentType: 'text/csv',
      });

    expect(csvRes.status).toBe(201);
    expect(csvRes.body.data.source).toBe('csv');
    expect(csvRes.body.data.insertedCount).toBe(2);

    const jsonPayload = JSON.stringify([
      {
        timestamp: t3,
        latencyMs: 118,
        errorRate: 0.3,
        cpuUsage: 34,
        memoryUsage: 41,
        throughput: 255,
      },
    ]);

    const jsonRes = await request(app)
      .post('/api/metrics/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('deploymentId', deploymentId)
      .attach('file', Buffer.from(jsonPayload, 'utf8'), {
        filename: 'metrics.json',
        contentType: 'application/json',
      });

    expect(jsonRes.status).toBe(201);
    expect(jsonRes.body.data.source).toBe('json');
    expect(jsonRes.body.data.insertedCount).toBe(1);

    const count = await Metric.countDocuments({ deploymentId });
    expect(count).toBe(3);
  });

  it('rejects invalid fields, out-of-range percentages, bad timestamps, negative values, and bad requestCount with all-or-nothing semantics', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment();
    const validTs = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const futureTs = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const res = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId,
        samples: [
          // Row 1 is valid — must NOT be saved because later rows fail
          {
            timestamp: validTs,
            latencyMs: 120,
            errorRate: 0.5,
            cpuUsage: 30,
            memoryUsage: 40,
            throughput: 200,
          },
          // Row 2: negative latency, errorRate > 100, negative throughput, float requestCount
          {
            timestamp: futureTs,
            latencyMs: -10,
            errorRate: 150,
            cpuUsage: -5,
            memoryUsage: 45,
            throughput: -1,
            requestCount: 12.5,
          },
          // Row 3: missing required fields & invalid timestamp
          {
            timestamp: 'not-a-date',
            latencyMs: 100,
          },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(5);

    const persisted = await Metric.countDocuments({ deploymentId });
    expect(persisted).toBe(0);
  });

  it('rejects mismatched serviceName and cross-user access', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment('owner@shopease.dev');
    const otherRes = await request(app).post('/api/auth/register').send({
      name: 'Other User',
      email: 'other@shopease.dev',
      password: 'Password123!',
    });
    const otherToken = otherRes.body.data.token;
    const ts = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const mismatchRes = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId,
        samples: [
          {
            timestamp: ts,
            serviceName: 'wrong-service',
            latencyMs: 100,
            errorRate: 1,
            cpuUsage: 30,
            memoryUsage: 40,
            throughput: 100,
          },
        ],
      });
    expect(mismatchRes.status).toBe(400);

    const crossIngest = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        deploymentId,
        samples: [
          {
            timestamp: ts,
            latencyMs: 100,
            errorRate: 1,
            cpuUsage: 30,
            memoryUsage: 40,
            throughput: 100,
          },
        ],
      });
    expect(crossIngest.status).toBe(403);

    const crossGet = await request(app)
      .get(`/api/metrics/${deploymentId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(crossGet.status).toBe(403);
  });

  it('rejects in-batch duplicates (400) and existing DB duplicates (409)', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment();
    const ts = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const sample = {
      timestamp: ts,
      latencyMs: 120,
      errorRate: 0.5,
      cpuUsage: 30,
      memoryUsage: 40,
      throughput: 200,
    };

    const inBatchDup = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ deploymentId, samples: [sample, sample] });
    expect(inBatchDup.status).toBe(400);
    expect(await Metric.countDocuments({ deploymentId })).toBe(0);

    const first = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ deploymentId, samples: [sample] });
    expect(first.status).toBe(201);

    const dbDup = await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({ deploymentId, samples: [sample] });
    expect(dbDup.status).toBe(409);
    expect(await Metric.countDocuments({ deploymentId })).toBe(1);
  });

  it('rejects unsupported file types, spoofed binary content, and oversized uploads', async () => {
    const { token, deploymentId } = await setupUserProjectDeployment();

    const unsupported = await request(app)
      .post('/api/metrics/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('deploymentId', deploymentId)
      .attach('file', Buffer.from('hello world'), {
        filename: 'metrics.txt',
        contentType: 'text/plain',
      });
    expect(unsupported.status).toBe(415);

    const binarySpoof = await request(app)
      .post('/api/metrics/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('deploymentId', deploymentId)
      .attach('file', Buffer.from([0x00, 0x01, 0x02, 0x03]), {
        filename: 'metrics.csv',
        contentType: 'text/csv',
      });
    expect(binarySpoof.status).toBe(415);

    const oversized = Buffer.alloc(2 * 1024 * 1024 + 100, 'a');
    const oversizedRes = await request(app)
      .post('/api/metrics/upload')
      .set('Authorization', `Bearer ${token}`)
      .field('deploymentId', deploymentId)
      .attach('file', oversized, {
        filename: 'big.csv',
        contentType: 'text/csv',
      });
    expect(oversizedRes.status).toBe(413);
  });
});
