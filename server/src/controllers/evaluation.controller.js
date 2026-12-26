import { Evaluation } from '../models/index.js';
import { runDeploymentEvaluation } from '../services/evaluation.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const runEvaluation = asyncHandler(async (req, res) => {
  const { deploymentId } = req.validated.params;
  const { policyId = null, baselineDeploymentId = null } = req.body || {};

  const evaluation = await runDeploymentEvaluation({
    deploymentId,
    policyId,
    baselineDeploymentId,
    userId: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: evaluation,
  });
});

export const listEvaluations = asyncHandler(async (req, res) => {
  const { page, limit, projectId, deploymentId, decision } = req.validated.query;
  // Developers see only their own evaluations; reviewers/admins can view evaluations for review
  const filter = ['admin', 'reviewer'].includes(req.user.role)
    ? {}
    : { ownerId: req.user._id };
  if (projectId) filter.projectId = projectId;
  if (deploymentId) filter.deploymentId = deploymentId;
  if (decision) filter.decision = decision;

  const [evaluations, total] = await Promise.all([
    Evaluation.find(filter)
      .populate('deploymentId', 'deploymentCode serviceName version redeploymentNumber environment deployedAt')
      .populate('baselineDeploymentId', 'deploymentCode version redeploymentNumber environment')
      .populate('projectId', 'name')
      .sort({ evaluatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Evaluation.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: evaluations,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

export const getEvaluationById = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const evaluation = await Evaluation.findById(id)
    .populate('deploymentId', 'deploymentCode serviceName version redeploymentNumber environment commitHash deployedAt status')
    .populate('baselineDeploymentId', 'deploymentCode serviceName version redeploymentNumber environment commitHash deployedAt')
    .populate('projectId', 'name environments');

  if (!evaluation) {
    throw ApiError.notFound('Evaluation not found');
  }
  if (
    !evaluation.ownerId.equals(req.user._id) &&
    !['admin', 'reviewer'].includes(req.user.role)
  ) {
    throw ApiError.forbidden('You do not have access to this evaluation');
  }

  res.status(200).json({
    success: true,
    data: evaluation,
  });
});
