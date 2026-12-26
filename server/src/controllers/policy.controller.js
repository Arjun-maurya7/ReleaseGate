import { Project, ReleasePolicy } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listPolicies = asyncHandler(async (req, res) => {
  const { page, limit, projectId, environment, active } = req.validated.query;
  const filter = { ownerId: req.user._id };
  if (projectId) filter.projectId = projectId;
  if (environment) filter.environment = environment;
  if (active !== undefined) filter.active = active;

  const [policies, total] = await Promise.all([
    ReleasePolicy.find(filter)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ReleasePolicy.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: policies,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

export const createPolicy = asyncHandler(async (req, res) => {
  const { projectId, environment, active } = req.body;

  if (projectId) {
    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound('Referenced project not found');
    }
    if (!project.ownerId.equals(req.user._id)) {
      throw ApiError.forbidden('You do not have access to the referenced project');
    }
  }

  // RG-06: Explicit check + backed by partial unique index for concurrency safety
  if (active !== false) {
    const existingActive = await ReleasePolicy.findOne({
      ownerId: req.user._id,
      projectId: projectId ?? null,
      environment,
      active: true,
    });
    if (existingActive) {
      throw ApiError.conflict(
        `An active policy ('${existingActive.name}') already exists for environment '${environment}' in this scope. Deactivate it first or create this policy as inactive.`
      );
    }
  }

  let policy;
  try {
    policy = await ReleasePolicy.create({
      ...req.body,
      ownerId: req.user._id,
      version: 1,
      history: [],
    });
  } catch (err) {
    if (err.code === 11000) {
      throw ApiError.conflict(
        `An active policy already exists for environment '${environment}' in this scope.`
      );
    }
    throw err;
  }

  res.status(201).json({
    success: true,
    data: policy,
  });
});

export const getPolicyById = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const policy = await ReleasePolicy.findById(id);

  if (!policy) {
    throw ApiError.notFound('Release policy not found');
  }
  if (!policy.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this release policy');
  }

  res.status(200).json({
    success: true,
    data: policy,
  });
});

export const updatePolicy = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const current = await ReleasePolicy.findById(id);

  if (!current) {
    throw ApiError.notFound('Release policy not found');
  }
  if (!current.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this release policy');
  }

  // RG-08: Optimistic concurrency — require caller's expectedVersion (if given) or read version
  const targetVersion =
    req.body.expectedVersion !== undefined
      ? req.body.expectedVersion
      : current.version;

  if (req.body.expectedVersion !== undefined && req.body.expectedVersion !== current.version) {
    throw ApiError.conflict(
      `Policy version conflict: expected v${req.body.expectedVersion}, current is v${current.version}. Reload and retry.`
    );
  }

  // RG-07: Complete prior-version snapshot including description and active status
  const historyEntry = {
    version: current.version,
    name: current.name,
    description: current.description || '',
    environment: current.environment,
    warningBehavior: current.warningBehavior,
    minSampleCount: current.minSampleCount,
    windowMinutes: current.windowMinutes,
    regressionThresholds: current.regressionThresholds?.toObject
      ? current.regressionThresholds.toObject()
      : current.regressionThresholds,
    conditions: current.conditions.map((c) => ({
      metric: c.metric,
      operator: c.operator,
      threshold: c.threshold,
      severity: c.severity,
    })),
    active: current.active,
    updatedBy: req.user._id,
    savedAt: new Date(),
  };

  const setFields = {};
  const updatableFields = [
    'name',
    'description',
    'environment',
    'warningBehavior',
    'minSampleCount',
    'windowMinutes',
    'conditions',
    'active',
  ];
  for (const field of updatableFields) {
    if (req.body[field] !== undefined) {
      setFields[field] = req.body[field];
    }
  }
  if (req.body.regressionThresholds !== undefined) {
    setFields.regressionThresholds = {
      ...(current.regressionThresholds?.toObject
        ? current.regressionThresholds.toObject()
        : current.regressionThresholds),
      ...req.body.regressionThresholds,
    };
  }

  let updated;
  try {
    updated = await ReleasePolicy.findOneAndUpdate(
      { _id: id, ownerId: req.user._id, version: targetVersion },
      {
        $set: setFields,
        $inc: { version: 1 },
        $push: { history: historyEntry },
      },
      { new: true, runValidators: true }
    );
  } catch (err) {
    if (err.code === 11000) {
      throw ApiError.conflict(
        'Cannot activate policy: another active policy already exists for this scope.'
      );
    }
    throw err;
  }

  if (!updated) {
    throw ApiError.conflict(
      'Policy was modified concurrently by another request. Reload the latest version and retry.'
    );
  }

  res.status(200).json({
    success: true,
    data: updated,
  });
});

export const deletePolicy = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const policy = await ReleasePolicy.findById(id);

  if (!policy) {
    throw ApiError.notFound('Release policy not found');
  }
  if (!policy.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this release policy');
  }

  await policy.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Release policy deleted successfully',
  });
});
