import {
  Approval,
  Deployment,
  Evaluation,
  Metric,
  Project,
  ReleasePolicy,
  Service,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listProjects = asyncHandler(async (req, res) => {
  const { page, limit } = req.validated.query;
  const filter = { ownerId: req.user._id };

  const [projects, total] = await Promise.all([
    Project.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Project.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: projects,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

export const createProject = asyncHandler(async (req, res) => {
  const { name, description, environments, isDemo } = req.body;

  const project = await Project.create({
    ownerId: req.user._id,
    name,
    description,
    environments,
    isDemo,
  });

  res.status(201).json({
    success: true,
    data: project,
  });
});

export const getProjectById = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const project = await Project.findById(id);

  if (!project) {
    throw ApiError.notFound('Project not found');
  }
  if (!project.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this project');
  }

  const [services, deploymentCount] = await Promise.all([
    Service.find({ projectId: project._id }).sort({ name: 1 }),
    Deployment.countDocuments({ projectId: project._id }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      ...project.toJSON(),
      services,
      deploymentCount,
    },
  });
});

export const updateProject = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const project = await Project.findById(id);

  if (!project) {
    throw ApiError.notFound('Project not found');
  }
  if (!project.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this project');
  }

  const { name, description, environments } = req.body;
  if (name !== undefined) project.name = name;
  if (description !== undefined) project.description = description;
  if (environments !== undefined) project.environments = environments;

  await project.save();

  res.status(200).json({
    success: true,
    data: project,
  });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const project = await Project.findById(id);

  if (!project) {
    throw ApiError.notFound('Project not found');
  }
  if (!project.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this project');
  }

  // Delete child records sequentially in dependency order BEFORE removing the
  // parent Project so a mid-cleanup failure never orphans data under a missing project.
  const deployments = await Deployment.find({ projectId: project._id }).select('_id');
  const deploymentIds = deployments.map((d) => d._id);

  if (deploymentIds.length > 0) {
    await Metric.deleteMany({ deploymentId: { $in: deploymentIds } });
  }
  await Approval.deleteMany({ projectId: project._id });
  await Evaluation.deleteMany({ projectId: project._id }, { allowCascadeDelete: true });
  await Deployment.deleteMany({ projectId: project._id });
  await Service.deleteMany({ projectId: project._id });
  await ReleasePolicy.deleteMany({ projectId: project._id });
  await project.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Project and associated resources deleted successfully',
  });
});
