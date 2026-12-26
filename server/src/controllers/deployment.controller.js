import { Deployment, Project, Service } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listDeployments = asyncHandler(async (req, res) => {
  const { page, limit, projectId, environment, serviceName, status } =
    req.validated.query;

  const filter = { ownerId: req.user._id };
  if (projectId) filter.projectId = projectId;
  if (environment) filter.environment = environment;
  if (serviceName) filter.serviceName = serviceName;
  if (status) filter.status = status;

  const [deployments, total] = await Promise.all([
    Deployment.find(filter)
      .populate('projectId', 'name environments')
      .sort({ deployedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Deployment.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: deployments,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

export const createDeployment = asyncHandler(async (req, res) => {
  const {
    projectId,
    serviceId,
    serviceName,
    version,
    redeploymentNumber,
    commitHash,
    environment,
    deployedAt,
    status,
    baselineDeploymentId,
    releaseNotes,
    isDemo,
  } = req.body;

  // Verify project exists and belongs to the authenticated user
  const project = await Project.findById(projectId);
  if (!project) {
    throw ApiError.notFound('Referenced project not found');
  }
  if (!project.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to the referenced project');
  }
  if (!project.environments.includes(environment)) {
    throw ApiError.badRequest(
      `Environment '${environment}' is not configured for project '${project.name}'`
    );
  }

  // Verify service exists and belongs to this project
  const serviceQuery = serviceId
    ? { _id: serviceId, projectId: project._id }
    : { projectId: project._id, name: serviceName };
  const service = await Service.findOne(serviceQuery);
  if (!service) {
    throw ApiError.badRequest(
      'Referenced service does not exist under the specified project'
    );
  }

  // Validate baseline deployment if provided
  if (baselineDeploymentId) {
    const baseline = await Deployment.findById(baselineDeploymentId);
    if (!baseline) {
      throw ApiError.badRequest('Referenced baseline deployment not found');
    }
    if (!baseline.ownerId.equals(req.user._id)) {
      throw ApiError.forbidden('You do not have access to the baseline deployment');
    }
    if (!baseline.projectId.equals(project._id)) {
      throw ApiError.badRequest(
        'Baseline deployment must belong to the same project'
      );
    }
  }

  // Determine redeployment number; prevent exact duplicate (same version + same redeploymentNumber)
  let resolvedRedeploymentNumber = redeploymentNumber;
  if (resolvedRedeploymentNumber !== undefined) {
    const duplicate = await Deployment.findOne({
      projectId: project._id,
      serviceName: service.name,
      environment,
      version,
      redeploymentNumber: resolvedRedeploymentNumber,
    });
    if (duplicate) {
      throw ApiError.conflict(
        `Deployment '${service.name}@${version}' (redeployment #${resolvedRedeploymentNumber}) already exists in '${environment}'. Increment redeploymentNumber or omit it to auto-assign.`
      );
    }
  } else {
    const latest = await Deployment.findOne({
      projectId: project._id,
      serviceName: service.name,
      environment,
      version,
    })
      .sort({ redeploymentNumber: -1 })
      .select('redeploymentNumber');
    resolvedRedeploymentNumber = latest ? latest.redeploymentNumber + 1 : 1;
  }

  const deployment = await Deployment.create({
    projectId: project._id,
    ownerId: req.user._id,
    serviceName: service.name,
    version,
    redeploymentNumber: resolvedRedeploymentNumber,
    commitHash,
    environment,
    deployedAt: deployedAt || new Date(),
    status,
    baselineDeploymentId: baselineDeploymentId || null,
    releaseNotes,
    isDemo,
  });

  res.status(201).json({
    success: true,
    data: deployment,
  });
});

export const getDeploymentById = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const deployment = await Deployment.findById(id)
    .populate('projectId', 'name environments')
    .populate('baselineDeploymentId', 'deploymentCode version redeploymentNumber environment deployedAt status');

  if (!deployment) {
    throw ApiError.notFound('Deployment not found');
  }
  if (!deployment.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this deployment');
  }

  res.status(200).json({
    success: true,
    data: deployment,
  });
});

export const updateDeployment = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const deployment = await Deployment.findById(id);

  if (!deployment) {
    throw ApiError.notFound('Deployment not found');
  }
  if (!deployment.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this deployment');
  }

  const { status, baselineDeploymentId, releaseNotes, deployedAt } = req.body;

  if (baselineDeploymentId !== undefined) {
    if (baselineDeploymentId === null) {
      deployment.baselineDeploymentId = null;
    } else {
      if (baselineDeploymentId === deployment._id.toString()) {
        throw ApiError.badRequest('A deployment cannot be its own baseline');
      }
      const baseline = await Deployment.findById(baselineDeploymentId);
      if (!baseline) {
        throw ApiError.badRequest('Referenced baseline deployment not found');
      }
      if (!baseline.ownerId.equals(req.user._id)) {
        throw ApiError.forbidden('You do not have access to the baseline deployment');
      }
      if (!baseline.projectId.equals(deployment.projectId)) {
        throw ApiError.badRequest(
          'Baseline deployment must belong to the same project'
        );
      }
      deployment.baselineDeploymentId = baseline._id;
    }
  }

  if (status !== undefined) deployment.status = status;
  if (releaseNotes !== undefined) deployment.releaseNotes = releaseNotes;
  if (deployedAt !== undefined) deployment.deployedAt = deployedAt;

  await deployment.save();

  res.status(200).json({
    success: true,
    data: deployment,
  });
});
