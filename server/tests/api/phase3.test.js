import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { authorizeRoles } from '../../src/middleware/auth.js';
import { clearTestDb, closeTestDb, connectTestDb } from '../helpers/testDb.js';

const registerUser = async ({ name, email, password = 'Password123!', role }) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password, ...(role ? { role } : {}) });
  return res;
};

describe('Phase 2 & 3 API Suite', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  describe('Health & Error Handling', () => {
    it('returns healthy status with connected MongoDB', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.database.state).toBe('connected');
    });

    it('returns normalized 404 for unknown routes', async () => {
      const res = await request(app).get('/api/non-existent');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('Authentication & Authorization', () => {
    it('registers a user, hashes password, and returns JWT without exposing passwordHash', async () => {
      const res = await registerUser({
        name: 'Arjun Maurya',
        email: 'arjun@shopease.dev',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeTruthy();
      expect(res.body.data.user.email).toBe('arjun@shopease.dev');
      expect(res.body.data.user.role).toBe('developer');
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('rejects duplicate email registration with 409', async () => {
      await registerUser({ name: 'User One', email: 'dup@shopease.dev' });
      const res = await registerUser({ name: 'User Two', email: 'dup@shopease.dev' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });

    it('logs in with valid credentials and fetches /api/auth/me', async () => {
      await registerUser({ name: 'Arjun', email: 'login@shopease.dev' });

      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'login@shopease.dev',
        password: 'Password123!',
      });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.token).toBeTruthy();
      expect(loginRes.body.data.user.passwordHash).toBeUndefined();

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe('login@shopease.dev');
    });

    it('rejects invalid credentials with 401', async () => {
      await registerUser({ name: 'Arjun', email: 'wrong@shopease.dev' });

      const res = await request(app).post('/api/auth/login').send({
        email: 'wrong@shopease.dev',
        password: 'WrongPassword!',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('rejects missing, invalid, and expired JWT tokens', async () => {
      const noToken = await request(app).get('/api/auth/me');
      expect(noToken.status).toBe(401);

      const badToken = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not-a-valid-token');
      expect(badToken.status).toBe(401);

      const expiredToken = jwt.sign(
        { sub: '507f1f77bcf86cd799439011', role: 'developer' },
        process.env.JWT_SECRET,
        { expiresIn: -10 }
      );
      const expiredRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.message).toMatch(/expired/i);
    });

    it('blocks unauthorized roles in authorizeRoles middleware', () => {
      const middleware = authorizeRoles('admin', 'reviewer');
      let capturedError = null;
      middleware({ user: { role: 'developer' } }, {}, (err) => {
        capturedError = err;
      });
      expect(capturedError).toBeTruthy();
      expect(capturedError.statusCode).toBe(403);

      let allowedError = null;
      middleware({ user: { role: 'reviewer' } }, {}, (err) => {
        allowedError = err;
      });
      expect(allowedError).toBeUndefined();
    });
  });

  describe('Projects & Services CRUD + Ownership', () => {
    it('supports full Project and Service CRUD and blocks cross-user access', async () => {
      const alice = await registerUser({ name: 'Alice', email: 'alice@shopease.dev' });
      const bob = await registerUser({ name: 'Bob', email: 'bob@shopease.dev' });
      const aliceToken = alice.body.data.token;
      const bobToken = bob.body.data.token;

      // Create project
      const createProj = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          name: 'ShopEase',
          description: 'E-commerce platform',
          environments: ['development', 'staging', 'production'],
        });
      expect(createProj.status).toBe(201);
      const projectId = createProj.body.data._id;

      // List projects
      const listProj = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(listProj.status).toBe(200);
      expect(listProj.body.data).toHaveLength(1);

      // Update project
      const updateProj = await request(app)
        .put(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ description: 'Updated e-commerce platform' });
      expect(updateProj.status).toBe(200);
      expect(updateProj.body.data.description).toBe('Updated e-commerce platform');

      // Invalid ObjectId
      const badId = await request(app)
        .get('/api/projects/not-an-object-id')
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(badId.status).toBe(400);

      // Cross-user access denied on project
      const bobProj = await request(app)
        .get(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(bobProj.status).toBe(403);

      // Create service
      const createSvc = await request(app)
        .post(`/api/projects/${projectId}/services`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          name: 'payment-service',
          description: 'Handles checkout payments',
          repositoryUrl: 'https://github.com/shopease/payment-service',
        });
      expect(createSvc.status).toBe(201);
      const serviceId = createSvc.body.data._id;

      // Bob cannot add service to Alice's project or read Alice's service
      const bobAddSvc = await request(app)
        .post(`/api/projects/${projectId}/services`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ name: 'evil-service' });
      expect(bobAddSvc.status).toBe(403);

      const bobGetSvc = await request(app)
        .get(`/api/services/${serviceId}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(bobGetSvc.status).toBe(403);

      // Update & delete service
      const updateSvc = await request(app)
        .put(`/api/services/${serviceId}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ description: 'Updated payment service' });
      expect(updateSvc.status).toBe(200);
      expect(updateSvc.body.data.description).toBe('Updated payment service');

      const delSvc = await request(app)
        .delete(`/api/services/${serviceId}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(delSvc.status).toBe(200);

      // Delete project
      const delProj = await request(app)
        .delete(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(delProj.status).toBe(200);
    });
  });

  describe('Deployments, References, Ownership & Redeployments', () => {
    it('validates references, ownership, duplicate redeployments, and legitimate redeployments', async () => {
      const alice = await registerUser({ name: 'Alice', email: 'alice2@shopease.dev' });
      const bob = await registerUser({ name: 'Bob', email: 'bob2@shopease.dev' });
      const aliceToken = alice.body.data.token;
      const bobToken = bob.body.data.token;

      const projRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'ShopEase', environments: ['staging', 'production'] });
      const projectId = projRes.body.data._id;

      const svcRes = await request(app)
        .post(`/api/projects/${projectId}/services`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ name: 'checkout-service' });
      const serviceId = svcRes.body.data._id;

      // Valid deployment using serviceId
      const dep1 = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId,
          serviceId,
          version: '1.0.0',
          commitHash: 'a1b2c3d',
          environment: 'production',
          status: 'completed',
        });
      expect(dep1.status).toBe(201);
      expect(dep1.body.data.redeploymentNumber).toBe(1);
      expect(dep1.body.data.deploymentCode).toMatch(/^DEP-[A-F0-9]{8}$/);

      // Duplicate exact version + redeploymentNumber rejected with 409
      const dupDep = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId,
          serviceName: 'checkout-service',
          version: '1.0.0',
          redeploymentNumber: 1,
          commitHash: 'a1b2c3d',
          environment: 'production',
        });
      expect(dupDep.status).toBe(409);

      // Legitimate redeployment of same version (auto-increments to #2)
      const redep = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId,
          serviceName: 'checkout-service',
          version: '1.0.0',
          commitHash: 'e4f5a6b',
          environment: 'production',
          releaseNotes: 'Config fix redeployment',
        });
      expect(redep.status).toBe(201);
      expect(redep.body.data.redeploymentNumber).toBe(2);

      // Invalid service reference rejected with 400
      const badSvc = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId,
          serviceName: 'unknown-service',
          version: '1.0.1',
          commitHash: '1112223',
          environment: 'production',
        });
      expect(badSvc.status).toBe(400);

      // Invalid project reference rejected with 404
      const badProj = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId: '507f1f77bcf86cd799439011',
          serviceName: 'checkout-service',
          version: '1.0.1',
          commitHash: '1112223',
          environment: 'production',
        });
      expect(badProj.status).toBe(404);

      // Unconfigured environment rejected with 400
      const badEnv = await request(app)
        .post('/api/deployments')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          projectId,
          serviceName: 'checkout-service',
          version: '1.0.1',
          commitHash: '1112223',
          environment: 'development',
        });
      expect(badEnv.status).toBe(400);

      // Bob cannot read or update Alice's deployment
      const bobGet = await request(app)
        .get(`/api/deployments/${dep1.body.data._id}`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(bobGet.status).toBe(403);

      const bobUpdate = await request(app)
        .put(`/api/deployments/${dep1.body.data._id}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ releaseNotes: 'Unauthorized edit' });
      expect(bobUpdate.status).toBe(403);

      // Update deployment baseline & notes
      const updateDep = await request(app)
        .put(`/api/deployments/${redep.body.data._id}`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          baselineDeploymentId: dep1.body.data._id,
          releaseNotes: 'Comparing against initial 1.0.0 deployment',
        });
      expect(updateDep.status).toBe(200);
      expect(updateDep.body.data.baselineDeploymentId).toBe(dep1.body.data._id);
    });
  });
});
