import { Project, Service } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const ensureOwnedProject = async (projectId, userId) => {
  const project = await Project.findById(projectId);
  if (!project) {
    throw ApiError.notFound('Project not found');
  }
  if (!project.ownerId.equals(userId)) {
    throw ApiError.forbidden('You do not have access to this project');
  }
  return project;
};

export const listProjectServices = asyncHandler(async (req, res) => {
  const { projectId } = req.validated.params;
  await ensureOwnedProject(projectId, req.user._id);

  const services = await Service.find({ projectId }).sort({ name: 1 });

  res.status(200).json({
    success: true,
    data: services,
  });
});

export const createService = asyncHandler(async (req, res) => {
  const { projectId } = req.validated.params;
  await ensureOwnedProject(projectId, req.user._id);

  const { name, description, repositoryUrl } = req.body;
  const service = await Service.create({
    projectId,
    ownerId: req.user._id,
    name,
    description,
    repositoryUrl,
  });

  res.status(201).json({
    success: true,
    data: service,
  });
});

export const getServiceById = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const service = await Service.findById(id);

  if (!service) {
    throw ApiError.notFound('Service not found');
  }
  if (!service.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this service');
  }

  res.status(200).json({
    success: true,
    data: service,
  });
});

export const updateService = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const service = await Service.findById(id);

  if (!service) {
    throw ApiError.notFound('Service not found');
  }
  if (!service.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this service');
  }

  const { name, description, repositoryUrl } = req.body;
  if (name !== undefined) service.name = name;
  if (description !== undefined) service.description = description;
  if (repositoryUrl !== undefined) service.repositoryUrl = repositoryUrl;

  await service.save();

  res.status(200).json({
    success: true,
    data: service,
  });
});

export const deleteService = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const service = await Service.findById(id);

  if (!service) {
    throw ApiError.notFound('Service not found');
  }
  if (!service.ownerId.equals(req.user._id)) {
    throw ApiError.forbidden('You do not have access to this service');
  }

  // Lifecycle rule (C0-007): deleting a service removes it from the active service
  // registry while intentionally retaining historical deployments, metrics, and
  // evaluations (which snapshot serviceName) for auditability.
  await service.deleteOne();

  res.status(200).json({
    success: true,
    message:
      'Service deleted from registry. Historical deployments, metrics, and evaluations are intentionally retained for auditability.',
  });
});
