import { z } from 'zod';

export const createServiceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(''),
  repositoryUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (val) => val === '' || /^https?:\/\/.+/.test(val),
      'Repository URL must start with http:// or https://'
    )
    .optional()
    .default(''),
});

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(300).optional(),
    repositoryUrl: z
      .string()
      .trim()
      .max(300)
      .refine(
        (val) => val === '' || /^https?:\/\/.+/.test(val),
        'Repository URL must start with http:// or https://'
      )
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
