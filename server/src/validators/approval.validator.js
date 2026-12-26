import { z } from 'zod';
import { APPROVAL_ACTIONS } from '../models/index.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const listApprovalsQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  deploymentId: objectIdSchema.optional(),
  evaluationId: objectIdSchema.optional(),
  action: z.enum(APPROVAL_ACTIONS).optional(),
});

export const createApprovalSchema = z.object({
  evaluationId: objectIdSchema,
  action: z.enum(APPROVAL_ACTIONS),
  comment: z.string().trim().min(3, 'Comment must be at least 3 characters').max(1000),
  overrideJustification: z.string().trim().max(1500).nullable().optional().default(null),
});
