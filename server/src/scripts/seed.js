import { connectDatabase, disconnectDatabase } from '../config/db.js';
import env from '../config/env.js';
import {
  Approval,
  Deployment,
  Evaluation,
  Metric,
  Project,
  ReleasePolicy,
  Service,
  User,
} from '../models/index.js';
import { runDeploymentEvaluation } from '../services/evaluation.service.js';

const DEMO_OWNER_EMAIL = 'demo@shopease.dev';
const DEMO_REVIEWER_EMAIL = 'reviewer@shopease.dev';
const DEMO_PASSWORD = 'Password123!';

const buildSamples = ({ deploymentId, ownerId, serviceName, startIso, count, profile }) => {
  const start = new Date(startIso).getTime();
  return Array.from({ length: count }, (_, i) => {
    const jitter = (i % 3) - 1;
    return {
      deploymentId,
      ownerId,
      serviceName,
      timestamp: new Date(start + i * 60 * 1000),
      latencyMs: Math.max(10, profile.latencyMs + jitter * profile.latencySpread),
      errorRate: Math.max(0, Number((profile.errorRate + jitter * profile.errorSpread).toFixed(2))),
      cpuUsage: Math.min(100, Math.max(1, Number((profile.cpuUsage + jitter * 1.5).toFixed(1)))),
      memoryUsage: Math.min(100, Math.max(1, Number((profile.memoryUsage + jitter * 1.2).toFixed(1)))),
      throughput: Math.max(1, profile.throughput + jitter * 6),
      requestCount: profile.requestCount,
      endpoint: null,
      source: 'seed',
      isDemo: true,
    };
  });
};

const ensureDemoUser = async ({ name, email, role }) => {
  let user = await User.findOne({ email });
  if (!user) {
    const passwordHash = await User.hashPassword(DEMO_PASSWORD);
    user = await User.create({ name, email, passwordHash, role });
    console.log(`[Seed] Created demo ${role}: ${email}`);
  } else if (user.role !== role) {
    user.role = role;
    await user.save();
  }
  return user;
};

const ensureDeployment = async ({
  projectId,
  ownerId,
  serviceName,
  version,
  commitHash,
  deployedAt,
  baselineDeploymentId = null,
  releaseNotes,
}) => {
  let dep = await Deployment.findOne({
    projectId,
    serviceName,
    environment: 'production',
    version,
    redeploymentNumber: 1,
  });
  if (!dep) {
    dep = await Deployment.create({
      projectId,
      ownerId,
      serviceName,
      version,
      redeploymentNumber: 1,
      commitHash,
      environment: 'production',
      deployedAt: new Date(deployedAt),
      status: 'completed',
      baselineDeploymentId,
      releaseNotes,
      isDemo: true,
    });
    console.log(`[Seed] Created deployment: ${serviceName} v${version}`);
  }
  return dep;
};

const ensureMetrics = async (deployment, ownerId, startIso, count, profile) => {
  const existing = await Metric.countDocuments({ deploymentId: deployment._id });
  if (existing >= count) {
    return;
  }
  const samples = buildSamples({
    deploymentId: deployment._id,
    ownerId,
    serviceName: deployment.serviceName,
    startIso,
    count,
    profile,
  });
  for (const sample of samples) {
    await Metric.updateOne(
      {
        deploymentId: sample.deploymentId,
        serviceName: sample.serviceName,
        timestamp: sample.timestamp,
        endpoint: sample.endpoint,
      },
      { $setOnInsert: sample },
      { upsert: true }
    );
  }
  console.log(`[Seed] Ensured ${count} metric samples for v${deployment.version}`);
};

const ensureEvaluation = async (deployment, policy, ownerId) => {
  const existing = await Evaluation.findOne({ deploymentId: deployment._id });
  if (existing) {
    return existing;
  }
  const ev = await runDeploymentEvaluation({
    deploymentId: deployment._id,
    policyId: policy._id,
    baselineDeploymentId: deployment.baselineDeploymentId,
    userId: ownerId,
  });
  console.log(`[Seed] Evaluated v${deployment.version} -> ${ev.decision}`);
  return ev;
};

const runSeed = async () => {
  await connectDatabase(env.mongoUri);
  console.log(`[Seed] Connected to ${env.mongoUri}`);

  // Seed both a developer owner and a reviewer account (so reviewer RBAC can be demonstrated)
  const devUser = await ensureDemoUser({
    name: 'ShopEase Demo Engineer',
    email: DEMO_OWNER_EMAIL,
    role: 'developer',
  });
  const reviewerUser = await ensureDemoUser({
    name: 'ShopEase Release Reviewer',
    email: DEMO_REVIEWER_EMAIL,
    role: 'reviewer',
  });

  // Project
  let project = await Project.findOne({ ownerId: devUser._id, name: 'ShopEase' });
  if (!project) {
    project = await Project.create({
      ownerId: devUser._id,
      name: 'ShopEase',
      description: 'Synthetic demo e-commerce application used to demonstrate ReleaseGate PROMOTE, REJECT, and HOLD verification scenarios.',
      environments: ['development', 'staging', 'production'],
      isDemo: true,
    });
    console.log('[Seed] Created demo project: ShopEase');
  }

  // Services
  for (const svc of [
    { name: 'payment-service', description: 'Checkout payment processing API (demo service)' },
    { name: 'user-service', description: 'Authentication and user profile API (demo service)' },
    { name: 'product-service', description: 'Catalog and inventory API (demo service)' },
  ]) {
    await Service.updateOne(
      { projectId: project._id, name: svc.name },
      { $setOnInsert: { ...svc, projectId: project._id, ownerId: devUser._id } },
      { upsert: true }
    );
  }

  // Active Production Release Policy
  let policy = await ReleasePolicy.findOne({
    ownerId: devUser._id,
    projectId: project._id,
    environment: 'production',
    active: true,
  });
  if (!policy) {
    policy = await ReleasePolicy.create({
      ownerId: devUser._id,
      projectId: project._id,
      name: 'ShopEase Production Release Policy',
      description: 'Deterministic synthetic demo policy enforcing P95 latency, error rate, and memory thresholds.',
      environment: 'production',
      warningBehavior: 'hold',
      minSampleCount: 10,
      windowMinutes: 15,
      conditions: [
        { metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' },
        { metric: 'errorRate', operator: 'lessThan', threshold: 2, severity: 'critical' },
        { metric: 'memoryUsage', operator: 'lessThan', threshold: 85, severity: 'warning' },
      ],
      active: true,
      isDemo: true,
    });
    console.log('[Seed] Created demo policy: ShopEase Production Release Policy');
  }

  // Fixed recent timestamps within valid 5-year ingestion window
  const now = Date.now();
  const baseAnchor = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const t1 = new Date(now - 18 * 60 * 60 * 1000).toISOString();
  const t2 = new Date(now - 12 * 60 * 60 * 1000).toISOString();
  const t3 = new Date(now - 6 * 60 * 60 * 1000).toISOString();

  // Baseline v1.0.0
  const depBase = await ensureDeployment({
    projectId: project._id,
    ownerId: devUser._id,
    serviceName: 'payment-service',
    version: '1.0.0',
    commitHash: 'a1b2c3d',
    deployedAt: baseAnchor,
    releaseNotes: 'Synthetic demo healthy baseline release',
  });
  await ensureMetrics(depBase, devUser._id, baseAnchor, 12, {
    latencyMs: 120, latencySpread: 8, errorRate: 0.5, errorSpread: 0.1,
    cpuUsage: 35, memoryUsage: 42, throughput: 240, requestCount: 1000,
  });

  // Scenario 1: Healthy v1.1.0 -> PROMOTE
  const depPromote = await ensureDeployment({
    projectId: project._id,
    ownerId: devUser._id,
    serviceName: 'payment-service',
    version: '1.1.0',
    commitHash: 'b2c3d4e',
    deployedAt: t1,
    baselineDeploymentId: depBase._id,
    releaseNotes: 'Synthetic demo healthy release (expected: PROMOTE)',
  });
  await ensureMetrics(depPromote, devUser._id, t1, 12, {
    latencyMs: 118, latencySpread: 6, errorRate: 0.4, errorSpread: 0.1,
    cpuUsage: 34, memoryUsage: 40, throughput: 255, requestCount: 1050,
  });
  const evalPromote = await ensureEvaluation(depPromote, policy, devUser._id);

  // Scenario 2: Degraded v1.2.0 -> REJECT
  const depReject = await ensureDeployment({
    projectId: project._id,
    ownerId: devUser._id,
    serviceName: 'payment-service',
    version: '1.2.0',
    commitHash: 'c3d4e5f',
    deployedAt: t2,
    baselineDeploymentId: depBase._id,
    releaseNotes: 'Synthetic demo regressed release (expected: REJECT)',
  });
  await ensureMetrics(depReject, devUser._id, t2, 12, {
    latencyMs: 480, latencySpread: 25, errorRate: 8.2, errorSpread: 0.4,
    cpuUsage: 78, memoryUsage: 81, throughput: 125, requestCount: 980,
  });
  await ensureEvaluation(depReject, policy, devUser._id);

  // Scenario 3: Insufficient evidence v1.3.0 -> HOLD
  const depHold = await ensureDeployment({
    projectId: project._id,
    ownerId: devUser._id,
    serviceName: 'payment-service',
    version: '1.3.0',
    commitHash: 'd4e5f6a',
    deployedAt: t3,
    baselineDeploymentId: depBase._id,
    releaseNotes: 'Synthetic demo insufficient telemetry release (expected: HOLD)',
  });
  await ensureMetrics(depHold, devUser._id, t3, 3, {
    latencyMs: 128, latencySpread: 5, errorRate: 0.6, errorSpread: 0.1,
    cpuUsage: 37, memoryUsage: 44, throughput: 230, requestCount: 400,
  });
  await ensureEvaluation(depHold, policy, devUser._id);

  // Seed one reviewer approval for v1.1.0 if not yet present
  const existingApproval = await Approval.findOne({ evaluationId: evalPromote._id });
  if (!existingApproval) {
    await Approval.create({
      evaluationId: evalPromote._id,
      deploymentId: depPromote._id,
      projectId: project._id,
      ownerId: devUser._id,
      reviewerId: reviewerUser._id,
      reviewerName: reviewerUser.name,
      reviewerRole: reviewerUser.role,
      decisionAtReview: evalPromote.decision,
      action: 'approved',
      comment: 'All ShopEase production checks passed with healthy baseline comparison (demo seed).',
      isOverride: false,
      auditLog: [
        {
          event: 'release_approved',
          actorId: reviewerUser._id,
          actorName: reviewerUser.name,
          actorRole: reviewerUser.role,
          note: 'All ShopEase production checks passed (demo seed).',
          timestamp: new Date(),
        },
      ],
      decidedAt: new Date(),
      isDemo: true,
    });
    console.log('[Seed] Created demo reviewer approval for v1.1.0');
  }

  console.log('\n[Seed] Complete! Demo credentials (synthetic data):');
  console.log(`  Developer: ${DEMO_OWNER_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`  Reviewer:  ${DEMO_REVIEWER_EMAIL} / ${DEMO_PASSWORD}`);
  await disconnectDatabase();
};

runSeed().catch(async (err) => {
  console.error('[Seed] Failed:', err.message);
  await disconnectDatabase();
  process.exit(1);
});
