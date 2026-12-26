import {
  Deployment,
  Evaluation,
  Metric,
  ReleasePolicy,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import {
  aggregateMetrics,
  buildObservationWindow,
} from './metrics.service.js';
import { compareDeployments } from './baseline.service.js';
import { detectRegressions } from './regression.service.js';
import { evaluatePolicy } from './policy.service.js';
import { makeReleaseDecision } from './decision.service.js';
import env from '../config/env.js';

const resolvePolicyForEvaluation = async ({ policyId, deployment, userId }) => {
  if (policyId) {
    const policy = await ReleasePolicy.findById(policyId);
    if (!policy) {
      throw ApiError.notFound('Referenced release policy not found');
    }
    if (!policy.ownerId.equals(userId)) {
      throw ApiError.forbidden('You do not have access to the referenced release policy');
    }
    if (!policy.active) {
      throw ApiError.badRequest('Referenced release policy is inactive');
    }
    // RG-01: Enforce environment and project scope (project match or global null)
    if (policy.environment !== deployment.environment) {
      throw ApiError.badRequest(
        `Policy environment '${policy.environment}' does not match deployment environment '${deployment.environment}'`
      );
    }
    if (policy.projectId !== null && !policy.projectId.equals(deployment.projectId)) {
      throw ApiError.badRequest(
        'Referenced policy belongs to a different project and cannot be used for this deployment'
      );
    }
    return policy;
  }

  // Prefer project-specific active policy for environment, then global active policy
  const projectPolicy = await ReleasePolicy.findOne({
    ownerId: userId,
    projectId: deployment.projectId,
    environment: deployment.environment,
    active: true,
  }).sort({ updatedAt: -1, _id: -1 });

  if (projectPolicy) {
    return projectPolicy;
  }

  return ReleasePolicy.findOne({
    ownerId: userId,
    projectId: null,
    environment: deployment.environment,
    active: true,
  }).sort({ updatedAt: -1, _id: -1 });
};

const resolveBaselineDeployment = async ({
  baselineDeploymentId,
  deployment,
  userId,
}) => {
  const targetId = baselineDeploymentId ?? deployment.baselineDeploymentId;
  if (!targetId) {
    return null;
  }

  // RG-03: Prevent comparing a deployment against itself
  if (targetId.toString() === deployment._id.toString()) {
    throw ApiError.badRequest('A deployment cannot be evaluated against itself as baseline');
  }

  const baseline = await Deployment.findById(targetId);
  if (!baseline) {
    throw ApiError.badRequest('Referenced baseline deployment not found');
  }
  if (baseline._id.equals(deployment._id)) {
    throw ApiError.badRequest('A deployment cannot be evaluated against itself as baseline');
  }
  if (!baseline.ownerId.equals(userId)) {
    throw ApiError.forbidden('You do not have access to the baseline deployment');
  }
  if (!baseline.projectId.equals(deployment.projectId)) {
    throw ApiError.badRequest('Baseline deployment must belong to the same project');
  }
  if (baseline.serviceName !== deployment.serviceName) {
    throw ApiError.badRequest(
      `Baseline service '${baseline.serviceName}' does not match deployment service '${deployment.serviceName}'`
    );
  }
  if (baseline.environment !== deployment.environment) {
    throw ApiError.badRequest(
      `Baseline environment '${baseline.environment}' does not match deployment environment '${deployment.environment}'`
    );
  }

  return baseline;
};

const fetchWindowMetrics = async ({ deployment, durationMinutes }) => {
  const window = buildObservationWindow(deployment.deployedAt, durationMinutes);
  if (!window) {
    return { window: null, samples: [] };
  }

  const samples = await Metric.find({
    deploymentId: deployment._id,
    serviceName: deployment.serviceName,
    timestamp: {
      $gte: new Date(window.start),
      $lte: new Date(window.end),
    },
  })
    .sort({ timestamp: 1 })
    .lean();

  return { window, samples };
};

/**
 * Orchestrates a complete deterministic release evaluation and stores an
 * immutable Evaluation snapshot in MongoDB.
 */
export const runDeploymentEvaluation = async ({
  deploymentId,
  policyId = null,
  baselineDeploymentId = null,
  userId,
}) => {
  const deployment = await Deployment.findById(deploymentId);
  if (!deployment) {
    throw ApiError.notFound('Deployment not found');
  }
  if (!deployment.ownerId.equals(userId)) {
    throw ApiError.forbidden('You do not have access to this deployment');
  }

  const policy = await resolvePolicyForEvaluation({
    policyId,
    deployment,
    userId,
  });

  const durationMinutes =
    policy?.windowMinutes ?? env.defaultObservationWindowMinutes;
  const minSampleCount = policy?.minSampleCount ?? env.defaultMinSampleCount;

  const baselineDeployment = await resolveBaselineDeployment({
    baselineDeploymentId,
    deployment,
    userId,
  });

  const currentData = await fetchWindowMetrics({ deployment, durationMinutes });
  const currentAgg = aggregateMetrics(currentData.samples, {
    windowStart: currentData.window?.start,
    windowEnd: currentData.window?.end,
    minSampleCount,
  });

  let baselineAgg = null;
  let baselineWindow = null;
  if (baselineDeployment) {
    const baselineData = await fetchWindowMetrics({
      deployment: baselineDeployment,
      durationMinutes,
    });
    baselineWindow = baselineData.window;
    baselineAgg = aggregateMetrics(baselineData.samples, {
      windowStart: baselineData.window?.start,
      windowEnd: baselineData.window?.end,
      minSampleCount,
    });
  }

  const comparisonResult = compareDeployments(baselineAgg, currentAgg, {
    minSampleCount,
    expectedDurationMinutes: durationMinutes,
  });

  const regressionResults = detectRegressions(
    comparisonResult,
    policy?.regressionThresholds || {}
  );

  const policyEvaluation = evaluatePolicy(policy, currentAgg.metrics);

  const decisionOutcome = makeReleaseDecision({
    policy,
    comparisonResult,
    policyEvaluation,
    hasBaseline: Boolean(baselineDeployment),
    regressionResults,
  });

  // Snapshot the exact policy state so future policy edits never alter history
  const policySnapshot = policy
    ? {
        _id: policy._id,
        name: policy.name,
        environment: policy.environment,
        version: policy.version,
        warningBehavior: policy.warningBehavior,
        minSampleCount: policy.minSampleCount,
        windowMinutes: policy.windowMinutes,
        regressionThresholds: policy.regressionThresholds,
        conditions: policy.conditions.map((c) => ({
          metric: c.metric,
          operator: c.operator,
          threshold: c.threshold,
          severity: c.severity,
        })),
      }
    : null;

  const evaluation = await Evaluation.create({
    deploymentId: deployment._id,
    baselineDeploymentId: baselineDeployment?._id ?? null,
    projectId: deployment.projectId,
    ownerId: userId,
    policyId: policy?._id ?? null,
    policyVersion: policy?.version ?? null,
    policySnapshot,
    observationWindow: {
      durationMinutes,
      baselineStart: baselineWindow ? new Date(baselineWindow.start) : null,
      baselineEnd: baselineWindow ? new Date(baselineWindow.end) : null,
      currentStart: currentData.window ? new Date(currentData.window.start) : null,
      currentEnd: currentData.window ? new Date(currentData.window.end) : null,
    },
    minSampleCount,
    metricsSnapshot: {
      current: currentAgg.metrics,
      baseline: baselineAgg?.metrics ?? null,
      currentSampleCount: currentAgg.sampleCount,
      baselineSampleCount: baselineAgg?.sampleCount ?? 0,
    },
    comparison: comparisonResult.comparisons.map((c) => ({
      metric: c.metric,
      direction: c.direction,
      baselineValue: c.baselineValue,
      currentValue: c.currentValue,
      absoluteDiff: c.absoluteDiff,
      percentageChange: c.percentageChange,
      comparisonMethod: c.comparisonMethod,
      note: c.note,
    })),
    regressionResults,
    policyResults: policyEvaluation.results,
    decision: decisionOutcome.decision,
    decisionReason: decisionOutcome.decisionReason,
    warnings: decisionOutcome.warnings,
    triggeredBy: userId,
    evaluatedAt: new Date(),
    isDemo: deployment.isDemo,
  });

  return evaluation;
};
