import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common.validator.js';

export const MAX_BATCH_SAMPLES = 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const FIVE_YEARS_MS = 5 * 365 * 24 * 60 * 60 * 1000;

const parseStrictFiniteNumber = (val, ctx, fieldName) => {
  if (val === '' || val === null || val === undefined || typeof val === 'boolean') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${fieldName} is required and must be a finite number`,
    });
    return z.NEVER;
  }
  const num = Number(val);
  if (!Number.isFinite(num)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${fieldName} must be a valid finite number`,
    });
    return z.NEVER;
  }
  return num;
};

const nonNegativeNumber = (fieldName) =>
  z.any().transform((val, ctx) => {
    const num = parseStrictFiniteNumber(val, ctx, fieldName);
    if (num < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldName} must be non-negative (>= 0)`,
      });
      return z.NEVER;
    }
    return num;
  });

const percentageNumber = (fieldName) =>
  z.any().transform((val, ctx) => {
    const num = parseStrictFiniteNumber(val, ctx, fieldName);
    if (num < 0 || num > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldName} must be between 0 and 100`,
      });
      return z.NEVER;
    }
    return num;
  });

const optionalRequestCount = z
  .any()
  .optional()
  .transform((val, ctx) => {
    if (val === undefined || val === null || val === '') {
      return null;
    }
    if (typeof val === 'boolean') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'requestCount must be a non-negative integer',
      });
      return z.NEVER;
    }
    const num = Number(val);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'requestCount must be a non-negative integer',
      });
      return z.NEVER;
    }
    return num;
  });

export const metricTimestampSchema = z.any().transform((val, ctx) => {
  if (val === undefined || val === null || val === '') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'timestamp is required',
    });
    return z.NEVER;
  }
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'timestamp must be a valid date/time (ISO 8601 recommended)',
    });
    return z.NEVER;
  }
  const now = Date.now();
  if (date.getTime() > now + FIVE_MINUTES_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'timestamp cannot be more than 5 minutes in the future',
    });
    return z.NEVER;
  }
  if (date.getTime() < now - FIVE_YEARS_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'timestamp cannot be older than 5 years',
    });
    return z.NEVER;
  }
  return date;
});

export const metricSampleSchema = z.object({
  deploymentId: objectIdSchema.optional(),
  serviceName: z.string().trim().min(2).max(80).optional(),
  timestamp: metricTimestampSchema,
  latencyMs: nonNegativeNumber('latencyMs'),
  errorRate: percentageNumber('errorRate'),
  cpuUsage: percentageNumber('cpuUsage'),
  memoryUsage: percentageNumber('memoryUsage'),
  throughput: nonNegativeNumber('throughput'),
  requestCount: optionalRequestCount,
  endpoint: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((val) => (val ? val : null)),
});

export const ingestMetricsBodySchema = z.object({
  deploymentId: objectIdSchema.optional(),
  samples: z
    .array(z.record(z.any()))
    .min(1, 'At least one metric sample is required')
    .max(MAX_BATCH_SAMPLES, `Batch cannot exceed ${MAX_BATCH_SAMPLES} samples`),
});

export const listMetricsQuerySchema = paginationQuerySchema.extend({
  from: z
    .string()
    .optional()
    .transform((val, ctx) => {
      if (!val) return undefined;
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid "from" timestamp' });
        return z.NEVER;
      }
      return d;
    }),
  to: z
    .string()
    .optional()
    .transform((val, ctx) => {
      if (!val) return undefined;
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid "to" timestamp' });
        return z.NEVER;
      }
      return d;
    }),
  serviceName: z.string().trim().max(80).optional(),
});

export const deploymentIdParamSchema = z.object({
  deploymentId: objectIdSchema,
});

// RG-05: Strict bounded positive integer validation for aggregate query params
export const aggregateMetricsQuerySchema = z.object({
  windowMinutes: z.coerce
    .number()
    .int('windowMinutes must be an integer')
    .min(1, 'windowMinutes must be at least 1')
    .max(1440, 'windowMinutes cannot exceed 1440')
    .optional(),
  minSampleCount: z.coerce
    .number()
    .int('minSampleCount must be an integer')
    .min(1, 'minSampleCount must be at least 1')
    .max(10000, 'minSampleCount cannot exceed 10000')
    .optional(),
});
