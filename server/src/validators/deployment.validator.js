import { z } from 'zod';
import { DEPLOYMENT_STATUSES, ENVIRONMENTS } from '../models/index.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const listDeploymentsQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  serviceName: z.string().trim().max(80).optional(),
  status: z.enum(DEPLOYMENT_STATUSES).optional(),
});

export const createDeploymentSchema = z
  .object({
    projectId: objectIdSchema,
    serviceId: objectIdSchema.optional(),
    serviceName: z.string().trim().min(2).max(80).optional(),
    version: z.string().trim().min(1).max(50),
    redeploymentNumber: z.coerce.number().int().min(1).max(1000).optional(),
    commitHash: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{7,40}$/, 'Commit hash must be a 7-40 character hex string'),
    environment: z.enum(ENVIRONMENTS),
    deployedAt: z.coerce.date().optional(),
    status: z.enum(DEPLOYMENT_STATUSES).optional().default('completed'),
    baselineDeploymentId: objectIdSchema.nullable().optional().default(null),
    releaseNotes: z.string().trim().max(500).optional().default(''),
    isDemo: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.serviceId || data.serviceName), {
    message: 'Either serviceId or serviceName is required',
    path: ['serviceName'],
  });

export const updateDeploymentSchema = z
  .object({
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
    baselineDeploymentId: objectIdSchema.nullable().optional(),
    releaseNotes: z.string().trim().max(500).optional(),
    deployedAt: z.coerce.date().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
