import { z } from 'zod';
import {
  ENVIRONMENTS,
  POLICY_METRICS,
  POLICY_OPERATORS,
  POLICY_SEVERITIES,
  WARNING_BEHAVIORS,
} from '../models/index.js';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

const conditionSchema = z.object({
  metric: z.enum(POLICY_METRICS),
  operator: z.enum(POLICY_OPERATORS),
  threshold: z.number().finite('Threshold must be a finite number'),
  severity: z.enum(POLICY_SEVERITIES),
});

const regressionThresholdsSchema = z
  .object({
    avgLatency: z.number().finite().min(0).optional(),
    p95Latency: z.number().finite().min(0).optional(),
    p99Latency: z.number().finite().min(0).optional(),
    errorRate: z.number().finite().min(0).optional(),
    avgCpuUsage: z.number().finite().min(0).optional(),
    avgMemoryUsage: z.number().finite().min(0).optional(),
    avgThroughput: z.number().finite().min(0).optional(),
  })
  .optional();

export const listPoliciesQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
});

export const createPolicySchema = z.object({
  projectId: objectIdSchema.nullable().optional().default(null),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().default(''),
  environment: z.enum(ENVIRONMENTS),
  warningBehavior: z.enum(WARNING_BEHAVIORS).optional().default('hold'),
  minSampleCount: z.number().int().min(1).max(10000).optional().default(10),
  windowMinutes: z.number().int().min(1).max(1440).optional().default(15),
  regressionThresholds: regressionThresholdsSchema,
  conditions: z.array(conditionSchema).min(1, 'Policy must include at least one condition'),
  active: z.boolean().optional().default(true),
  isDemo: z.boolean().optional().default(false),
});

export const updatePolicySchema = z
  .object({
    expectedVersion: z.number().int().min(1).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    environment: z.enum(ENVIRONMENTS).optional(),
    warningBehavior: z.enum(WARNING_BEHAVIORS).optional(),
    minSampleCount: z.number().int().min(1).max(10000).optional(),
    windowMinutes: z.number().int().min(1).max(1440).optional(),
    regressionThresholds: regressionThresholdsSchema,
    conditions: z.array(conditionSchema).min(1).optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      Object.keys(data).filter((k) => k !== 'expectedVersion').length > 0,
    {
      message: 'At least one field must be provided for update',
    }
  );
