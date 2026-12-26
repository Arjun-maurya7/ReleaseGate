import { Approval, Evaluation } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listApprovals = asyncHandler(async (req, res) => {
  const { page, limit, projectId, deploymentId, evaluationId, action } =
    req.validated.query;
  // Owners see approvals on their projects; reviewers/admins may view approvals for review
  const filter = ['admin', 'reviewer'].includes(req.user.role)
    ? {}
    : { ownerId: req.user._id };
  if (projectId) filter.projectId = projectId;
  if (deploymentId) filter.deploymentId = deploymentId;
  if (evaluationId) filter.evaluationId = evaluationId;
  if (action) filter.action = action;

  const [approvals, total] = await Promise.all([
    Approval.find(filter)
      .populate('deploymentId', 'deploymentCode serviceName version environment')
      .populate('projectId', 'name')
      .populate('evaluationId', 'decision decisionReason evaluatedAt')
      .sort({ decidedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Approval.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: approvals,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

export const createApproval = asyncHandler(async (req, res) => {
  const { evaluationId, action, comment, overrideJustification } = req.body;

  // RG-02: Separate reviewer authorization from resource ownership.
  // Developers cannot self-approve or reject releases; only reviewer/admin roles may act.
  if (!['admin', 'reviewer'].includes(req.user.role)) {
    throw ApiError.forbidden(
      'Only admin or reviewer roles are authorized to approve, reject, or override releases.'
    );
  }

  const evaluation = await Evaluation.findById(evaluationId);
  if (!evaluation) {
    throw ApiError.notFound('Referenced evaluation not found');
  }

  const isOverride = action === 'override_approved';

  if (evaluation.decision === 'REJECT' && action === 'approved') {
    throw ApiError.badRequest(
      'Cannot normally approve a REJECT evaluation. An authorized reviewer must use override_approved with mandatory justification.'
    );
  }

  if (isOverride) {
    if (!overrideJustification || overrideJustification.trim().length < 10) {
      throw ApiError.badRequest(
        'Override approvals require an overrideJustification of at least 10 characters.'
      );
    }
  }

  const approval = await Approval.create({
    evaluationId: evaluation._id,
    deploymentId: evaluation.deploymentId,
    projectId: evaluation.projectId,
    ownerId: evaluation.ownerId,
    reviewerId: req.user._id,
    reviewerName: req.user.name,
    reviewerRole: req.user.role,
    decisionAtReview: evaluation.decision,
    action,
    comment,
    isOverride,
    overrideJustification: isOverride ? overrideJustification.trim() : null,
    auditLog: [
      {
        event: isOverride ? 'release_override_recorded' : `release_${action}`,
        actorId: req.user._id,
        actorName: req.user.name,
        actorRole: req.user.role,
        note: isOverride ? overrideJustification.trim() : comment,
        timestamp: new Date(),
      },
    ],
    decidedAt: new Date(),
    isDemo: evaluation.isDemo,
  });

  res.status(201).json({
    success: true,
    data: approval,
  });
});
