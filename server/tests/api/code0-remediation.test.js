import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { buildEnvConfig, validateRequiredEnv } from '../../src/config/env.js';
import { createAuthRateLimiter } from '../../src/middleware/rateLimiter.js';
import { Deployment, Metric, Project, Service } from '../../src/models/index.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../helpers/testDb.js';

const setupProjectWithServices = async (email = 'hardening@shopease.dev') => {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Hardening User',
    email,
    password: 'Password123!',
  });
  const token = reg.body.data.token;

  const proj = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'ShopEase',
      environments: ['staging', 'production'],
    });
  const projectId = proj.body.data._id;

  const paymentSvc = await request(app)
    .post(`/api/projects/${projectId}/services`)
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'payment-service' });

  const orderSvc = await request(app)
    .post(`/api/projects/${projectId}/services`)
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'order-service' });

  return {
    token,
    projectId,
    paymentServiceId: paymentSvc.body.data._id,
    orderServiceId: orderSvc.body.data._id,
  };
};

describe('Code0 Remediation Suite (C0-001 through C0-007)', () => {
  beforeAll(async () => {
    await connectTestDb();
    await Deployment.syncIndexes();
    await Metric.syncIndexes();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it('C0-001: enforces matching serviceName and environment for baseline on create and update', async () => {
    const { token, projectId, paymentServiceId, orderServiceId } =
      await setupProjectWithServices();

    const baseProdPayment = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '1.0.0',
        commitHash: 'aaa1111',
        environment: 'production',
      });
    expect(baseProdPayment.status).toBe(201);

    const baseStagingPayment = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '1.0.0',
        commitHash: 'bbb2222',
        environment: 'staging',
      });
    expect(baseStagingPayment.status).toBe(201);

    // Mismatched service on create -> 400
    const badSvcCreate = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: orderServiceId,
        version: '2.0.0',
        commitHash: 'ccc3333',
        environment: 'production',
        baselineDeploymentId: baseProdPayment.body.data._id,
      });
    expect(badSvcCreate.status).toBe(400);
    expect(badSvcCreate.body.error.message).toMatch(/service/i);

    // Mismatched environment on create -> 400
    const badEnvCreate = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '2.0.0',
        commitHash: 'ddd4444',
        environment: 'production',
        baselineDeploymentId: baseStagingPayment.body.data._id,
      });
    expect(badEnvCreate.status).toBe(400);
    expect(badEnvCreate.body.error.message).toMatch(/environment/i);

    // Valid deployment, then attempt mismatched baseline on update -> 400
    const validCurr = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '2.0.0',
        commitHash: 'eee5555',
        environment: 'production',
        baselineDeploymentId: baseProdPayment.body.data._id,
      });
    expect(validCurr.status).toBe(201);

    const badEnvUpdate = await request(app)
      .put(`/api/deployments/${validCurr.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ baselineDeploymentId: baseStagingPayment.body.data._id });
    expect(badEnvUpdate.status).toBe(400);
    expect(badEnvUpdate.body.error.message).toMatch(/environment/i);
  });

  it('C0-002: enforces unique compound index in MongoDB and prevents concurrent duplicates', async () => {
    const indexes = await Deployment.collection.indexes();
    const uniqueIdx = indexes.find(
      (idx) => idx.name === 'unique_deployment_version_redeployment'
    );
    expect(uniqueIdx).toBeTruthy();
    expect(uniqueIdx.unique).toBe(true);
    expect(uniqueIdx.key).toEqual({
      projectId: 1,
      serviceName: 1,
      environment: 1,
      version: 1,
      redeploymentNumber: 1,
    });

    const { token, projectId, paymentServiceId } = await setupProjectWithServices();
    const payload = {
      projectId,
      serviceId: paymentServiceId,
      version: '1.0.0',
      redeploymentNumber: 1,
      commitHash: 'abc1234',
      environment: 'production',
    };

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${token}`)
        .send(payload),
      request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${token}`)
        .send(payload),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const count = await Deployment.countDocuments({
      projectId,
      serviceName: 'payment-service',
      environment: 'production',
      version: '1.0.0',
      redeploymentNumber: 1,
    });
    expect(count).toBe(1);
  });

  it('C0-003: handles concurrent duplicate metric batches safely without partial duplicates', async () => {
    const { token, projectId, paymentServiceId } = await setupProjectWithServices();
    const dep = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '1.0.0',
        commitHash: 'abc1234',
        environment: 'production',
      });
    const deploymentId = dep.body.data._id;
    const baseTime = Date.now() - 10 * 60 * 1000;

    const samples = [0, 1].map((i) => ({
      timestamp: new Date(baseTime + i * 60 * 1000).toISOString(),
      latencyMs: 120 + i,
      errorRate: 0.5,
      cpuUsage: 35,
      memoryUsage: 42,
      throughput: 200,
    }));

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/metrics/ingest')
        .set('Authorization', `Bearer ${token}`)
        .send({ deploymentId, samples }),
      request(app)
        .post('/api/metrics/ingest')
        .set('Authorization', `Bearer ${token}`)
        .send({ deploymentId, samples }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    expect(await Metric.countDocuments({ deploymentId })).toBe(2);
  });

  it('C0-004: blocks reviewer and admin self-registration privilege escalation', async () => {
    const tryReviewer = await request(app).post('/api/auth/register').send({
      name: 'Sneaky Reviewer',
      email: 'rev@shopease.dev',
      password: 'Password123!',
      role: 'reviewer',
    });
    expect(tryReviewer.status).toBe(400);

    const tryAdmin = await request(app).post('/api/auth/register').send({
      name: 'Sneaky Admin',
      email: 'adm@shopease.dev',
      password: 'Password123!',
      role: 'admin',
    });
    expect(tryAdmin.status).toBe(400);

    const normal = await request(app).post('/api/auth/register').send({
      name: 'Normal Dev',
      email: 'dev@shopease.dev',
      password: 'Password123!',
    });
    expect(normal.status).toBe(201);
    expect(normal.body.data.user.role).toBe('developer');
  });

  it('C0-005: returns HTTP 429 when auth rate limit is exceeded', async () => {
    const limitedApp = express();
    limitedApp.post(
      '/login',
      createAuthRateLimiter({ windowMs: 60000, max: 2, skip: () => false }),
      (_req, res) => res.status(200).json({ success: true })
    );

    expect((await request(limitedApp).post('/login')).status).toBe(200);
    expect((await request(limitedApp).post('/login')).status).toBe(200);

    const third = await request(limitedApp).post('/login');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('C0-006: requires MONGODB_URI in production and preserves dev/test defaults', () => {
    const prodConfig = buildEnvConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'a'.repeat(40),
    });
    expect(prodConfig.mongoUri).toBe('');
    expect(() => validateRequiredEnv(prodConfig)).toThrow(/MONGODB_URI/i);

    const validProd = buildEnvConfig({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://mongo.prod.internal:27017/releasegate',
      JWT_SECRET: 'a'.repeat(40),
    });
    expect(() => validateRequiredEnv(validProd)).not.toThrow();

    const devConfig = buildEnvConfig({ NODE_ENV: 'development' });
    expect(devConfig.mongoUri).toBe('mongodb://127.0.0.1:27017/releasegate');
  });

  it('C0-007: retains historical records on service delete and cascades cleanly on project delete', async () => {
    const { token, projectId, paymentServiceId } = await setupProjectWithServices();

    const dep = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectId,
        serviceId: paymentServiceId,
        version: '1.0.0',
        commitHash: 'abc1234',
        environment: 'production',
      });
    const deploymentId = dep.body.data._id;

    await request(app)
      .post('/api/metrics/ingest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deploymentId,
        samples: [
          {
            timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
            latencyMs: 120,
            errorRate: 0.5,
            cpuUsage: 35,
            memoryUsage: 42,
            throughput: 200,
          },
        ],
      });

    // Deleting service retains historical deployments & metrics
    const delSvc = await request(app)
      .delete(`/api/services/${paymentServiceId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delSvc.status).toBe(200);
    expect(delSvc.body.message).toMatch(/retained/i);
    expect(await Deployment.countDocuments({ _id: deploymentId })).toBe(1);
    expect(await Metric.countDocuments({ deploymentId })).toBe(1);

    // Deleting project removes all child records and parent project
    const delProj = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delProj.status).toBe(200);
    expect(await Metric.countDocuments({ deploymentId })).toBe(0);
    expect(await Deployment.countDocuments({ projectId })).toBe(0);
    expect(await Service.countDocuments({ projectId })).toBe(0);
    expect(await Project.countDocuments({ _id: projectId })).toBe(0);
  });
});
