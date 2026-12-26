import { z } from 'zod';
import { RELEASE_DECISIONS } from '../models/index.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const runEvaluationBodySchema = z
  .object({
    policyId: objectIdSchema.nullable().optional().default(null),
    baselineDeploymentId: objectIdSchema.nullable().optional().default(null),
  })
  .optional()
  .default({});

export const listEvaluationsQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  deploymentId: objectIdSchema.optional(),
  decision: z.enum(RELEASE_DECISIONS).optional(),
});
