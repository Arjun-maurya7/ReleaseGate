import { z } from 'zod';
import { ENVIRONMENTS } from '../models/index.js';

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().default(''),
  environments: z
    .array(z.enum(ENVIRONMENTS))
    .min(1, 'Project must define at least one environment')
    .optional()
    .default(['development', 'staging', 'production']),
  isDemo: z.boolean().optional().default(false),
});

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(500).optional(),
    environments: z.array(z.enum(ENVIRONMENTS)).min(1).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
